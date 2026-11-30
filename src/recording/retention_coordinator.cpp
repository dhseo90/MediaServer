#include "recording/recording_latency_trace.h"
#include "recording/recording_operation_trace.h"
#include "recording/recording_state_trace.h"
// 파일 요약: 등급별 녹화 순환 삭제와 disk reserve writer admission을 구현한다.
// 동작 요약: oldest-first 계획 뒤 journal→pending→unlink→tombstone 순서로 공간을 회수한다.
#include "recording/retention_coordinator.h"
#include "recording/recording_catalog.h"

#include <algorithm>
#include <atomic>
#include <cerrno>
#include <cstring>
#include <limits>
#include <unordered_set>

#if defined(__APPLE__) || defined(__linux__)
#include <fcntl.h>
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <unistd.h>
#endif

namespace recording {
namespace {

std::uint64_t SaturatingAdd(std::uint64_t lhs, std::uint64_t rhs) {
    if (rhs > std::numeric_limits<std::uint64_t>::max() - lhs) {
        return std::numeric_limits<std::uint64_t>::max();
    }
    return lhs + rhs;
}
std::uint64_t DurableOutstanding(const RetentionSnapshot& snapshot) {
    std::uint64_t bytes=0;
    for(const auto& reservation:snapshot.durable_reservations)bytes=SaturatingAdd(bytes,reservation.bytes);
    return bytes;
}

// 녹화 여유분은 녹화 경로에서 보호한다. 두 경로가 물리 공간을 공유해도
// 안전하도록 recording_claims에는 아직 디스크에 반영되지 않은 본문 예약도 들어간다.
constexpr bool HasTemporaryBodyCapacity(std::uint64_t recording_free,
                                        std::uint64_t recording_claims,
                                        std::uint64_t recording_floor,
                                        std::uint64_t scratch_free,
                                        std::uint64_t pending_bodies,
                                        std::uint64_t requested) {
    if (!requested || recording_claims > recording_free || pending_bodies > scratch_free)
        return false;
    const auto recording_unclaimed = recording_free - recording_claims;
    return recording_floor <= recording_unclaimed &&
           requested <= recording_unclaimed - recording_floor &&
           requested <= scratch_free - pending_bodies;
}

bool IsEligible(const RetentionCandidate& candidate) {
    return candidate.Lifecycle() == RecordingLifecycle::Finalized &&
           !candidate.Pinned() && candidate.hold_count == 0 &&
           !candidate.media_path.empty();
}

bool IsClass(const RetentionCandidate& candidate, RecordingRetentionClass retention_class) {
    return candidate.Class() == retention_class;
}

bool OldestFirst(const RetentionCandidate* lhs, const RetentionCandidate* rhs) {
    // Legacy 그룹 뒤 V2 store/발급 순서. 그룹 사이 실제 시간 순서를 주장하지 않는다.
    if(bool(lhs->segment_v2)!=bool(rhs->segment_v2))return !lhs->segment_v2;
    if(lhs->segment_v2) {
        const auto& a=*lhs->segment_v2;const auto& b=*rhs->segment_v2;
        if(a.store_id!=b.store_id)return a.store_id<b.store_id;
        if(a.order_sequence!=b.order_sequence)return a.order_sequence<b.order_sequence;
        return a.segment_id<b.segment_id;
    }
    if (lhs->segment.end.utc_ms != rhs->segment.end.utc_ms) {
        return lhs->segment.end.utc_ms < rhs->segment.end.utc_ms;
    }
    return lhs->Id() < rhs->Id();
}

std::optional<std::int64_t> ConservativeAgeEnd(const RetentionCandidate& candidate) {
    if(!candidate.segment_v2)return candidate.segment.end.utc_ms;
    const auto& segment=*candidate.segment_v2;
    if(!segment.media_end_pts||segment.mappings.empty())return std::nullopt;
    __int128 maximum=std::numeric_limits<std::int64_t>::min();
    for(const auto& mapping:segment.mappings) {
        if(!mapping.utc_start_ns||!mapping.utc_end_ns||!mapping.uncertainty_ns||!mapping.end_pts||
           mapping.provenance=="unknown")return std::nullopt;
        const __int128 end=static_cast<__int128>(*mapping.utc_end_ns)+*mapping.uncertainty_ns;
        if(end>std::numeric_limits<std::int64_t>::max())return std::nullopt;
        maximum=std::max(maximum,end);
    }
    // 음수에서도 수학적 ceil을 유지한다.
    const __int128 millis=maximum/1000000+(maximum%1000000>0?1:0);
    if(millis<std::numeric_limits<std::int64_t>::min()||millis>std::numeric_limits<std::int64_t>::max())return std::nullopt;
    return static_cast<std::int64_t>(millis);
}

bool IsContainedMediaPath(const std::filesystem::path& media_root,
                          const std::filesystem::path& media_path) {
    if (media_root.empty() || media_path.empty()) return false;
    std::error_code error;
    const auto canonical_root = std::filesystem::weakly_canonical(media_root, error);
    if (error) return false;
    const auto canonical_path = std::filesystem::weakly_canonical(media_path, error);
    if (error || canonical_path == canonical_root) return false;
    const auto relative = canonical_path.lexically_relative(canonical_root);
    if (relative.empty() || relative.is_absolute()) return false;
    for (const auto& component : relative) {
        if (component == "..") return false;
    }
    return true;
}

bool StrictV2Path(const std::filesystem::path& root,const std::filesystem::path& path,bool* absent=nullptr) {
    if(absent)*absent=false;
#if defined(__APPLE__) || defined(__linux__)
    if(!root.is_absolute()||!path.is_absolute()||root!=root.lexically_normal()||path!=path.lexically_normal())return false;
    const auto relative=path.lexically_relative(root);
    if(relative.empty()||relative.is_absolute())return false;
    for(const auto& part:relative)if(part==".."||part=="."||part.string().find('\0')!=std::string::npos)return false;
    int parent=::open("/",O_RDONLY|O_DIRECTORY|O_CLOEXEC);
    for(const auto& part:root.relative_path()) {
        if(parent<0)return false;
        const int next=::openat(parent,part.c_str(),O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
        ::close(parent);parent=next;
    }
    if(parent<0)return false;
    for(const auto& part:relative.parent_path()) {
        if(part.empty()||part==".")continue;
        const int next=::openat(parent,part.c_str(),O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
        const int saved=errno;::close(parent);parent=next;
        if(parent<0){if(saved==ENOENT&&absent){*absent=true;return true;}return false;}
    }
    struct stat info{};const int rc=::fstatat(parent,path.filename().c_str(),&info,AT_SYMLINK_NOFOLLOW);
    const int saved_errno=errno;::close(parent);
    if(rc<0&&saved_errno==ENOENT&&absent)*absent=true;
    return rc==0?(S_ISREG(info.st_mode)&&info.st_nlink==1):saved_errno==ENOENT;
#else
    (void)root;(void)path;return false;
#endif
}

#if defined(__APPLE__) || defined(__linux__)
class ScopedFd {
public:
    explicit ScopedFd(int fd = -1) : fd_(fd) {}
    ~ScopedFd() {
        if (fd_ >= 0) ::close(fd_);
    }
    ScopedFd(const ScopedFd&) = delete;
    ScopedFd& operator=(const ScopedFd&) = delete;
    ScopedFd(ScopedFd&& other) noexcept : fd_(other.fd_) { other.fd_ = -1; }
    ScopedFd& operator=(ScopedFd&& other) noexcept {
        if (this == &other) return *this;
        if (fd_ >= 0) ::close(fd_);
        fd_ = other.fd_;
        other.fd_ = -1;
        return *this;
    }
    int get() const { return fd_; }

private:
    int fd_{-1};
};

bool SetErrnoError(std::string* error, const std::string& prefix) {
    if (error != nullptr) *error = prefix + ": " + std::strerror(errno);
    return false;
}

bool OpenContainedParentDirectory(const std::filesystem::path& media_root,
                                  const std::filesystem::path& media_path,
                                  ScopedFd* directory,
                                  std::string* leaf,
                                  bool* missing,
                                  std::string* error) {
    if (missing != nullptr) *missing = false;
    if (media_root.empty() || media_path.empty()) {
        if (error != nullptr) *error = "녹화 storage root 또는 media 경로가 비어 있음";
        return false;
    }
    std::error_code path_error;
    const auto absolute_root =
        std::filesystem::weakly_canonical(media_root, path_error).lexically_normal();
    if (path_error) {
        if (error != nullptr) *error = "녹화 storage root 절대 경로 변환 실패";
        return false;
    }
    const auto absolute_media =
        std::filesystem::weakly_canonical(media_path, path_error).lexically_normal();
    if (path_error || absolute_media == absolute_root) {
        if (error != nullptr) *error = "녹화 media 절대 경로가 유효하지 않음";
        return false;
    }
    const auto relative = absolute_media.lexically_relative(absolute_root);
    if (relative.empty() || relative.is_absolute()) {
        if (error != nullptr) *error = "녹화 media 경로가 storage root 밖임";
        return false;
    }
    std::vector<std::string> components;
    for (const auto& component_path : relative) {
        const std::string component = component_path.string();
        if (component.empty() || component == "." || component == "..") {
            if (error != nullptr) *error = "녹화 media 상대 경로에 허용되지 않은 요소가 있음";
            return false;
        }
        components.push_back(component);
    }
    if (components.empty()) {
        if (error != nullptr) *error = "녹화 media 파일명이 비어 있음";
        return false;
    }

    ScopedFd current(::open(absolute_root.c_str(),
                            O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW));
    if (current.get() < 0) {
        if (errno == ENOENT && missing != nullptr) {
            *missing = true;
            if (error != nullptr) error->clear();
            return false;
        }
        return SetErrnoError(error, "녹화 storage root 열기 실패");
    }
    for (std::size_t i = 0; i + 1 < components.size(); ++i) {
        const int child = ::openat(current.get(), components[i].c_str(),
                                   O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW);
        if (child < 0) {
            if (errno == ENOENT && missing != nullptr) {
                *missing = true;
                if (error != nullptr) error->clear();
                return false;
            }
            return SetErrnoError(error, "녹화 media 상위 디렉터리 열기 실패");
        }
        current = ScopedFd(child);
    }
    *directory = std::move(current);
    *leaf = components.back();
    return true;
}
#endif

std::string NextTombstoneId(std::int64_t deleted_at_ms) {
    static std::atomic<std::uint64_t> sequence{0};
    return "tomb-" + std::to_string(deleted_at_ms) + "-" + std::to_string(++sequence);
}

}  // namespace

bool WriteContainedFileDurably(const std::filesystem::path& media_root,
                               const std::filesystem::path& media_path,
                               std::string_view contents,
                               std::string* error) {
#if defined(__APPLE__) || defined(__linux__)
    ScopedFd directory;
    std::string leaf;
    if (!OpenContainedParentDirectory(
            media_root, media_path, &directory, &leaf, nullptr, error)) {
        return false;
    }
    ScopedFd file(::openat(directory.get(), leaf.c_str(),
                           O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW,
                           0600));
    if (file.get() < 0) return SetErrnoError(error, "녹화 내구 파일 생성 실패");
    std::size_t written = 0;
    while (written < contents.size()) {
        const ssize_t count = ::write(file.get(), contents.data() + written,
                                      contents.size() - written);
        if (count < 0 && errno == EINTR) continue;
        if (count <= 0) {
            const int write_errno = errno;
            ::unlinkat(directory.get(), leaf.c_str(), 0);
            ::fsync(directory.get());
            errno = write_errno;
            return SetErrnoError(error, "녹화 내구 파일 쓰기 실패");
        }
        written += static_cast<std::size_t>(count);
    }
    if (::fsync(file.get()) != 0) {
        const int sync_errno = errno;
        ::unlinkat(directory.get(), leaf.c_str(), 0);
        ::fsync(directory.get());
        errno = sync_errno;
        return SetErrnoError(error, "녹화 내구 파일 fsync 실패");
    }
    if (::fsync(directory.get()) != 0) {
        const int sync_errno = errno;
        ::unlinkat(directory.get(), leaf.c_str(), 0);
        ::fsync(directory.get());
        errno = sync_errno;
        return SetErrnoError(error, "녹화 내구 파일 상위 디렉터리 fsync 실패");
    }
    if (error != nullptr) error->clear();
    return true;
#else
    (void)media_root;
    (void)media_path;
    (void)contents;
    if (error != nullptr) *error = "지원하지 않는 플랫폼의 내구 파일 생성";
    return false;
#endif
}

bool RemoveContainedMediaFile(const std::filesystem::path& media_root,
                              const std::filesystem::path& media_path,
                              std::string* error,
                              BeforeContainedUnlinkHook before_unlink,
                              bool require_single_link, int expected_fd) {
    if (media_root.empty() || media_path.empty()) {
        if (error != nullptr) *error = "녹화 storage root 또는 media 경로가 비어 있음";
        return false;
    }
#if defined(__APPLE__) || defined(__linux__)
    ScopedFd directory;
    std::string leaf;
    bool missing = false;
    if (!OpenContainedParentDirectory(
            media_root, media_path, &directory, &leaf, &missing, error)) {
        if (missing) {
            if (error != nullptr) error->clear();
            return true;
        }
        return false;
    }

    struct stat media_stat {};
    if (::fstatat(directory.get(), leaf.c_str(), &media_stat,
                  AT_SYMLINK_NOFOLLOW) != 0) {
        if (errno == ENOENT) {
            if (error != nullptr) error->clear();
            return true;
        }
        return SetErrnoError(error, "녹화 media 상태 확인 실패");
    }
    if (!S_ISREG(media_stat.st_mode)) {
        if (error != nullptr) *error = "녹화 media 삭제 대상이 일반 파일이 아님";
        return false;
    }
    if (require_single_link && media_stat.st_nlink != 1) {
        if (error != nullptr) *error = "녹화 media 삭제 대상이 단일 link 파일이 아님";
        return false;
    }
    if (before_unlink) {
        try {
            before_unlink();
        } catch (...) {
            if (error != nullptr) *error = "녹화 media 삭제 직전 검증 hook 실패";
            return false;
        }
    }
    if(expected_fd>=0){
        struct stat owned{},current{};
        if(::fstat(expected_fd,&owned)!=0 || ::fstatat(directory.get(),leaf.c_str(),&current,AT_SYMLINK_NOFOLLOW)!=0 ||
           !S_ISREG(owned.st_mode)||!S_ISREG(current.st_mode)||current.st_nlink!=1||
           current.st_dev!=owned.st_dev||current.st_ino!=owned.st_ino){
            if(error)*error="writer partial binding changed";
            return false;
        }
    }
    if (::unlinkat(directory.get(), leaf.c_str(), 0) != 0) {
        if (errno != ENOENT) return SetErrnoError(error, "녹화 media unlink 실패");
    } else if (::fsync(directory.get()) != 0) {
        return SetErrnoError(error, "녹화 media 상위 디렉터리 fsync 실패");
    }
    if (error != nullptr) error->clear();
    return true;
#else
    (void)before_unlink;
    (void)require_single_link;
    (void)expected_fd;
    if (error != nullptr) *error = "지원하지 않는 플랫폼의 안전 unlink";
    return false;
#endif
}

bool TruncateContainedMediaFile(const std::filesystem::path& media_root,
                                const std::filesystem::path& media_path,
                                std::string* error) {
#if defined(__APPLE__) || defined(__linux__)
    ScopedFd directory;
    std::string leaf;
    if (!OpenContainedParentDirectory(
            media_root, media_path, &directory, &leaf, nullptr, error)) {
        return false;
    }
    ScopedFd file(::openat(directory.get(), leaf.c_str(),
                           O_WRONLY | O_CLOEXEC | O_NOFOLLOW));
    if (file.get() < 0) return SetErrnoError(error, "녹화 media truncate 대상 열기 실패");
    struct stat media_stat {};
    if (::fstat(file.get(), &media_stat) != 0) {
        return SetErrnoError(error, "녹화 media truncate 대상 상태 확인 실패");
    }
    if (!S_ISREG(media_stat.st_mode) || media_stat.st_nlink != 1) {
        if (error != nullptr) *error = "녹화 media truncate 대상이 단일 link 일반 파일이 아님";
        return false;
    }
    if (::ftruncate(file.get(), 0) != 0 || ::fsync(file.get()) != 0) {
        return SetErrnoError(error, "녹화 media 안전 truncate 실패");
    }
    if (error != nullptr) error->clear();
    return true;
#else
    (void)media_root;
    (void)media_path;
    if (error != nullptr) *error = "지원하지 않는 플랫폼의 안전 truncate";
    return false;
#endif
}

std::string RetentionCleanupReasonName(RetentionCleanupReason reason) {
    switch (reason) {
        case RetentionCleanupReason::ContinuousCapacity: return "continuous-capacity";
        case RetentionCleanupReason::ContinuousAge: return "continuous-age";
        case RetentionCleanupReason::EventCapacity: return "event-capacity";
        case RetentionCleanupReason::EventAge: return "event-age";
        case RetentionCleanupReason::ReservedFreeSpace: return "reserved-free-space";
        case RetentionCleanupReason::ManualCorruptCleanup: return "manual-corrupt-cleanup";
    }
    return "manual-corrupt-cleanup";
}

RetentionCoordinator::RetentionCoordinator(RecordingStorePort& store,
                                           SnapshotProvider snapshot_provider,
                                           FreeSpaceProvider free_space_provider,
                                           MediaUnlinker media_unlinker,
                                           Options options)
    : store_(store),
      snapshot_provider_(std::move(snapshot_provider)),
      free_space_provider_(std::move(free_space_provider)),
      media_unlinker_(std::move(media_unlinker)),
      options_(options) {
    if (auto* catalog = dynamic_cast<RecordingCatalog*>(&store_)) {
        catalog->BindRetentionOwner(this);
    }
}

RetentionCoordinator::~RetentionCoordinator() {
    if (auto* catalog = dynamic_cast<RecordingCatalog*>(&store_)) {
        catalog->UnbindRetentionOwner(this);
    }
}

RetentionCoordinator::RetentionCoordinator(RecordingCatalog& catalog,
    FreeSpaceProvider free_space_provider,MediaUnlinker media_unlinker,Options options)
    :RetentionCoordinator(catalog,[&catalog]{return catalog.RetentionSnapshot();},
        std::move(free_space_provider),std::move(media_unlinker),std::move(options)) {
    native_catalog_=&catalog;
}

RetentionSnapshot RetentionCoordinator::ReadSnapshot(RetentionSnapshotSelection selection,const std::string& id,
    const std::function<bool(std::string*)>& before_current,bool periodic) const {
    recording::latency::WorkScope holder_work_scope(recording::latency::Work::Retention);
    RetentionSnapshot snapshot;
    try {
        if (const auto* catalog = dynamic_cast<const RecordingCatalog*>(&store_);
            catalog && !catalog->IsRetentionOwner(this)) {
            throw std::runtime_error("catalog retention coordinator 소유권 거부");
        }
        if(!snapshot_provider_)throw std::runtime_error("snapshot provider 없음");
        if(before_current){
            if(native_catalog_)snapshot=native_catalog_->RetentionSnapshotPrepared(selection,id,before_current,nullptr,periodic);
            else {if(!before_current(&snapshot.error)){snapshot.authoritative=false;return snapshot;}snapshot=snapshot_provider_();}
        }else snapshot=native_catalog_?native_catalog_->RetentionSnapshot(selection,id):snapshot_provider_();
        if(!snapshot.authoritative)return snapshot;
        // catalog의 내구 예약은 임시 provider map이나 누락된 복사본으로 대체하지 않는다.
        if(const auto* catalog=dynamic_cast<const RecordingCatalog*>(&store_);catalog&&!native_catalog_) {
            const auto durable=catalog->RetentionReservations();
            if(!durable.authoritative)return durable;
            snapshot.durable_reservations=durable.durable_reservations;
        }
        std::unordered_set<std::string> ids;
        for(const auto& reservation:snapshot.durable_reservations) {
            if(reservation.job_id.empty()||reservation.channel_id.empty()||reservation.bytes==0||
               !ids.insert(reservation.job_id).second)throw std::runtime_error("durable 예약 snapshot 불완전");
        }
    } catch(const std::exception& e) {
        snapshot.authoritative=false;snapshot.error=e.what();
    } catch(...) {
        snapshot.authoritative=false;snapshot.error="snapshot provider 실패";
    }
    return snapshot;
}

bool RetentionCoordinator::ReadSpaceAndReservations(const std::string& channel,
    SpaceAndReservations* out,std::string* error) {
    // 호출자가 admission_mu_를 보유하는 동안 신규 예약은 증가할 수 없다.
    // 진행·완료는 capture한 이 상한을 줄이기만 한다. 이전 여유 공간 측정값을
    // 이후의 더 작은 미완료 예약량과 조합하지 않는다.
    std::lock_guard lock(reservation_mu_);
    if(!free_space_provider_||!free_space_provider_(&out->free_bytes,error))return false;
    out->outstanding=OutstandingReservationsLocked();
    out->event_bytes=EventReservationsLocked(channel);
    return true;
}

DerivedJobAdmissionResult RetentionCoordinator::AdmitDerivedJob(
    RecordingCatalog& catalog,const DerivedJobIntentV1& intent,std::int64_t now_ms) {
    std::lock_guard admission_lock(admission_mu_);
    const auto reject=[](const std::string& reason){return DerivedJobAdmissionResult{false,false,std::nullopt,reason};};
    std::string error;
    if(&store_!=static_cast<RecordingStorePort*>(&catalog)||!ValidateDerivedJobIntent(intent,&error))
        return reject(error.empty()?"job catalog binding 불일치":error);
    if(!catalog.IsRetentionOwner(this))return reject("catalog retention coordinator 소유권 거부");
    std::optional<DerivedJobRecordV1> existing;
    if(!catalog.FindDerivedJob(intent.job_id,&existing,&error))return reject(error);
    if(existing) {
        auto same=intent;same.created_at_ms=existing->intent.created_at_ms;
        if(SerializeDerivedJobIntent(same)!=SerializeDerivedJobIntent(existing->intent))return reject("derived job immutable 충돌");
        return {true,false,existing,"existing-job-no-new-attempt"};
    }
    RetentionPolicy policy;
    {std::lock_guard lock(mu_);const auto found=policies_.find(intent.reference.channel_id);
        if(found==policies_.end())return reject("channel retention policy가 없음");
        policy=found->second;
        }
    const auto recovered=RecoverPendingForChannel(now_ms,intent.reference.channel_id);
    if(!recovered.ok)return reject(recovered.last_error);
    std::uint64_t event_quota=0;
    {std::lock_guard lock(reservation_mu_);event_quota=EventReservationsLocked(intent.reference.channel_id);}
    auto snapshot=ReadSnapshot();if(!snapshot.authoritative)return reject(snapshot.error);
    for(const auto& source:intent.sources) {
        const auto found=std::find_if(snapshot.candidates.begin(),snapshot.candidates.end(),[&](const auto& candidate){
            return candidate.segment_v2&&SerializeRecordingSegmentV2(*candidate.segment_v2)==SerializeRecordingSegmentV2(source.segment)&&
                   candidate.Lifecycle()==RecordingLifecycle::Finalized;});
        if(found==snapshot.candidates.end())return reject("derived job live source snapshot 없음");
        // admission의 자체 삭제 계획에서 입력을 제외한다. 실제 원자 보호는 Intent append에만 생긴다.
        if(found->hold_count<std::numeric_limits<std::uint64_t>::max())++found->hold_count;
    }
    // 영속 job은 admission_mu_ 없이 완료될 수 있으므로 물리 여유 공간 측정 전에 해당
    // snapshot을 보존한다. event quota는 snapshot 이전 상한을 유지한다.
    SpaceAndReservations space;
    if(!ReadSpaceAndReservations(intent.reference.channel_id,&space,&error))return reject(error.empty()?"free-space 조회 실패":error);
    auto free_bytes=space.free_bytes;
    const auto outstanding=SaturatingAdd(space.outstanding,DurableOutstanding(snapshot));
    RetentionPlanRequest request;request.channel_id=intent.reference.channel_id;request.policy=policy;request.now_ms=now_ms;
    request.free_bytes=free_bytes>outstanding?free_bytes-outstanding:0;request.reserved_free_bytes=options_.reserved_free_bytes;
    request.required_write_bytes=intent.reserved_bytes;request.required_write_class=RecordingRetentionClass::Event;
    request.event_reserved_bytes=event_quota;
    snapshot.candidates.erase(std::remove_if(snapshot.candidates.begin(),snapshot.candidates.end(),[](const auto& c){return c.Class()!=RecordingRetentionClass::Event;}),snapshot.candidates.end());
    const auto plan=Plan(snapshot,request);const auto applied=Apply(plan,now_ms);
    if(!applied.ok)return reject(applied.last_error);
    if(applied.deleted_count&&(!free_space_provider_||!free_space_provider_(&free_bytes,&error)))return reject(error.empty()?"free-space 재조회 실패":error);
    const auto available=free_bytes>outstanding?free_bytes-outstanding:0;
    if(!plan.event_quota_satisfied||available<SaturatingAdd(options_.reserved_free_bytes,intent.reserved_bytes))return reject("derived job event quota/disk reserve 부족");
    bool inserted=false;
    if(!catalog.BeginDerivedJobIntent(intent,&inserted,&error))return reject(error);
    if(!catalog.FindDerivedJob(intent.job_id,&existing,&error)||!existing)return reject("derived job append 후 조회 미확인");
    return {true,inserted,existing,inserted?"created":"existing-job-no-new-attempt"};
}

RetentionPlan RetentionCoordinator::Plan(const RetentionSnapshot& snapshot,
                                         const RetentionPlanRequest& request) {
    RetentionPlan plan;
    if(!snapshot.authoritative){plan.snapshot_authoritative=false;plan.continuous_quota_satisfied=false;
        plan.event_quota_satisfied=false;plan.quota_satisfied=false;plan.reserve_satisfied=false;return plan;}
    std::vector<const RetentionCandidate*> continuous;
    std::vector<const RetentionCandidate*> events;
    std::uint64_t continuous_bytes = 0;
    std::uint64_t event_bytes = 0;
    event_bytes=request.event_reserved_bytes;
    for(const auto& reservation:snapshot.durable_reservations)if(reservation.channel_id==request.channel_id)
        event_bytes=SaturatingAdd(event_bytes,reservation.bytes);

    for (const auto& candidate : snapshot.candidates) {
        if (candidate.Channel() != request.channel_id ||
            (candidate.Lifecycle() != RecordingLifecycle::Finalized &&
             !(candidate.segment_v2&&(candidate.Lifecycle()==RecordingLifecycle::DeletionPending||
                                     candidate.Lifecycle()==RecordingLifecycle::Corrupt)))) {
            continue;
        }
        if (IsClass(candidate, RecordingRetentionClass::Continuous)) {
            continuous_bytes = SaturatingAdd(continuous_bytes, candidate.Size());
            if (IsEligible(candidate)) continuous.push_back(&candidate);
        } else if (IsClass(candidate, RecordingRetentionClass::Event)) {
            event_bytes = SaturatingAdd(event_bytes, candidate.Size());
            if (IsEligible(candidate)) events.push_back(&candidate);
        }
    }
    if (request.required_write_class == RecordingRetentionClass::Event) {
        event_bytes = SaturatingAdd(event_bytes, request.required_write_bytes);
    } else {
        continuous_bytes = SaturatingAdd(continuous_bytes, request.required_write_bytes);
    }
    std::sort(continuous.begin(), continuous.end(), OldestFirst);
    std::sort(events.begin(), events.end(), OldestFirst);
    plan.eligible_count = continuous.size();

    std::unordered_set<std::string> selected;
    const auto select = [&](const RetentionCandidate* candidate,
                            RetentionCleanupReason reason,
                            RetentionPlan* output) {
        if (!selected.insert(candidate->Id()).second) return;
        output->deletions.push_back({*candidate, reason});
        output->projected_reclaimed_bytes = SaturatingAdd(
            output->projected_reclaimed_bytes, candidate->Size());
    };

    const auto select_aged = [&](const std::vector<const RetentionCandidate*>& candidates,
                                 std::int64_t max_age_ms,
                                 RetentionCleanupReason reason,
                                 std::uint64_t* bytes) {
        if (max_age_ms <= 0) return;
        const std::int64_t cutoff =
            request.now_ms < std::numeric_limits<std::int64_t>::min() + max_age_ms
                ? std::numeric_limits<std::int64_t>::min()
                : request.now_ms - max_age_ms;
        for (const auto* candidate : candidates) {
            const auto end=ConservativeAgeEnd(*candidate);
            if(!end||*end>cutoff)continue;
            select(candidate, reason, &plan);
            *bytes = candidate->Size() > *bytes
                         ? 0
                         : *bytes - candidate->Size();
        }
    };
    select_aged(continuous, request.policy.continuous_max_age_ms,
                RetentionCleanupReason::ContinuousAge, &continuous_bytes);
    select_aged(events, request.policy.event_max_age_ms,
                RetentionCleanupReason::EventAge, &event_bytes);

    const auto select_capacity = [&](const std::vector<const RetentionCandidate*>& candidates,
                                     std::uint64_t max_bytes,
                                     RetentionCleanupReason reason,
                                     std::uint64_t* bytes) {
        for (const auto* candidate : candidates) {
            if (*bytes <= max_bytes) break;
            if (selected.find(candidate->Id()) != selected.end()) continue;
            select(candidate, reason, &plan);
            *bytes = candidate->Size() > *bytes
                         ? 0
                         : *bytes - candidate->Size();
        }
    };
    select_capacity(continuous, request.policy.continuous_max_bytes,
                    RetentionCleanupReason::ContinuousCapacity, &continuous_bytes);
    select_capacity(events, request.policy.event_max_bytes,
                    RetentionCleanupReason::EventCapacity, &event_bytes);
    plan.continuous_quota_satisfied =
        continuous_bytes <= request.policy.continuous_max_bytes;
    plan.event_quota_satisfied = event_bytes <= request.policy.event_max_bytes;
    plan.quota_satisfied =
        plan.continuous_quota_satisfied && plan.event_quota_satisfied;

    const std::uint64_t required_free = SaturatingAdd(
        request.reserved_free_bytes, request.required_write_bytes);
    std::uint64_t projected_free = SaturatingAdd(
        request.free_bytes, plan.projected_reclaimed_bytes);
    for (const auto* candidate : continuous) {
        if (projected_free >= required_free) break;
        if (selected.find(candidate->Id()) != selected.end()) continue;
        select(candidate, RetentionCleanupReason::ReservedFreeSpace, &plan);
        projected_free = SaturatingAdd(projected_free, candidate->Size());
    }
    plan.reserve_satisfied = projected_free >= required_free;
    return plan;
}

RetentionApplyResult RetentionCoordinator::Apply(const RetentionPlan& plan,
                                                 std::int64_t deleted_at_ms) {
    return ApplyPlan(plan,deleted_at_ms,false);
}
RetentionApplyResult RetentionCoordinator::ApplyPlan(const RetentionPlan& plan,
    std::int64_t deleted_at_ms,bool defer_protection) {
    std::lock_guard apply_lock(apply_mu_);
    RetentionApplyResult result;
    if(!plan.snapshot_authoritative){result.ok=false;result.last_error="snapshot 미확인 삭제계획 거부";return result;}
    const auto initial=ReadSnapshot(RetentionSnapshotSelection::Authority);
    if(!initial.authoritative){result.ok=false;result.last_error=initial.error;return result;}
    for (const auto& deletion : plan.deletions) {
        std::string error;
        const std::string reason = RetentionCleanupReasonName(deletion.reason);
        if(deletion.candidate.segment_v2) {
            const auto snapshot=ReadSnapshot(RetentionSnapshotSelection::Candidate,deletion.candidate.Id());
            if(!snapshot.authoritative){result.ok=false;result.last_error=snapshot.error;return result;}
            const auto found=std::find_if(snapshot.candidates.begin(),snapshot.candidates.end(),[&](const auto& candidate){
                return candidate.Id()==deletion.candidate.Id() && candidate.segment_v2 &&
                    candidate.media_path==deletion.candidate.media_path &&
                    SerializeRecordingSegmentV2(*candidate.segment_v2)==SerializeRecordingSegmentV2(*deletion.candidate.segment_v2);
            });
            if(found==snapshot.candidates.end()||!StrictV2Path(options_.media_root,deletion.candidate.media_path)) {
                result.ok=false;result.last_error="V2 등록 경로/파일 결박 거부";return result;
            }
        }
        const auto outcome=defer_protection
            ?store_.RequestDeletionForAdmission(deletion.candidate.Id(),reason,&error)
            :(store_.RequestDeletion(deletion.candidate.Id(),reason,&error)
                ?RecordingDeletionAdmission::Accepted:RecordingDeletionAdmission::Failed);
        if(outcome==RecordingDeletionAdmission::Protected) {
            ++result.protected_count; // no pending, unlink, tombstone or reclaimed bytes
            continue;
        }
        if (outcome!=RecordingDeletionAdmission::Accepted) {
            result.ok = false;
            result.last_error = error.empty() ? "삭제 요청 journal 기록 실패" : error;
            return result;
        }
        if (!IsContainedMediaPath(options_.media_root, deletion.candidate.media_path)) {
            result.ok = false;
            result.last_error = "녹화 media 경로가 storage root 밖으로 변경됨";
            return result;
        }
        if (!media_unlinker_ ||
            !media_unlinker_(deletion.candidate.media_path, &error)) {
            result.ok = false;
            result.last_error = error.empty() ? "녹화 media unlink 실패" : error;
            return result;
        }
        if(deletion.candidate.segment_v2) {
            RecordingTombstoneV2 tombstone;tombstone.tombstone_id=NextTombstoneId(deleted_at_ms);
            tombstone.segment=*deletion.candidate.segment_v2;tombstone.deletion_reason=reason;tombstone.deleted_at_ms=deleted_at_ms;
            if(!store_.CompleteDeletionV2(tombstone,&error)){result.ok=false;result.last_error=error;return result;}
            result.reclaimed_bytes=SaturatingAdd(result.reclaimed_bytes,deletion.candidate.Size());++result.deleted_count;
            continue;
        }
        RecordingTombstoneV1 tombstone;
        tombstone.tombstone_id = NextTombstoneId(deleted_at_ms);
        tombstone.segment_id = deletion.candidate.Id();
        tombstone.source_id = deletion.candidate.segment.source_id;
        tombstone.channel_id = deletion.candidate.Channel();
        tombstone.recorded_range = {deletion.candidate.segment.start.utc_ms,
                                    deletion.candidate.segment.end.utc_ms};
        tombstone.checksum_sha256 = deletion.candidate.segment.checksum_sha256;
        tombstone.retention_class = deletion.candidate.Class();
        tombstone.deletion_reason = reason;
        tombstone.deleted_at_ms = deleted_at_ms;
        if (!store_.CompleteDeletion(tombstone, &error)) {
            result.ok = false;
            result.last_error = error.empty() ? "삭제 tombstone journal 기록 실패" : error;
            return result;
        }
        result.reclaimed_bytes = SaturatingAdd(
            result.reclaimed_bytes, deletion.candidate.Size());
        ++result.deleted_count;
    }
    return result;
}

RetentionApplyResult RetentionCoordinator::RecoverPending(std::int64_t deleted_at_ms) {
    std::unordered_set<std::string> channels;
    const auto snapshot=ReadSnapshot(RetentionSnapshotSelection::Pending);
    if(!snapshot.authoritative){RetentionApplyResult result;result.ok=false;result.last_error=snapshot.error;return result;}
    for (const auto& candidate : snapshot.candidates) {
        if (candidate.Lifecycle() == RecordingLifecycle::DeletionPending) {
            channels.insert(candidate.Channel());
        }
    }
    RetentionApplyResult aggregate;
    for (const auto& channel_id : channels) {
        const auto channel_result = RecoverPendingForChannel(deleted_at_ms, channel_id);
        aggregate.deleted_count += channel_result.deleted_count;
        if (!channel_result.ok) {
            aggregate.ok = false;
            if (aggregate.last_error.empty()) aggregate.last_error = channel_result.last_error;
        }
    }
    return aggregate;
}

RetentionApplyResult RetentionCoordinator::RecoverPendingForChannel(
    std::int64_t deleted_at_ms,
    const std::string& channel_id) {
    std::lock_guard apply_lock(apply_mu_);
    RetentionApplyResult result;
    const auto snapshot=ReadSnapshot(RetentionSnapshotSelection::Pending);
    if(!snapshot.authoritative){result.ok=false;result.last_error=snapshot.error;return result;}
    for (const auto& candidate : snapshot.candidates) {
        if (candidate.Lifecycle() != RecordingLifecycle::DeletionPending ||
            candidate.Channel() != channel_id) {
            continue;
        }
        std::string error;
        bool v2_absent=false;
        if(candidate.segment_v2&&!StrictV2Path(options_.media_root,candidate.media_path,&v2_absent)) {
            result.ok=false;result.last_error="V2 pending 등록 경로 거부";return result;
        }
        if (!IsContainedMediaPath(options_.media_root, candidate.media_path)) {
            result.ok = false;
            result.last_error = "pending 녹화 media 경로가 storage root 밖으로 변경됨";
            return result;
        }
        if (!v2_absent&&(!media_unlinker_ || !media_unlinker_(candidate.media_path, &error))) {
            result.ok = false;
            result.last_error = error.empty() ? "pending media unlink 재개 실패" : error;
            return result;
        }
        if(candidate.segment_v2) {
            RecordingTombstoneV2 tombstone;tombstone.tombstone_id=NextTombstoneId(deleted_at_ms);
            tombstone.segment=*candidate.segment_v2;tombstone.deletion_reason=candidate.deletion_reason;tombstone.deleted_at_ms=deleted_at_ms;
            if(!store_.CompleteDeletionV2(tombstone,&error)){result.ok=false;result.last_error=error;return result;}
            ++result.deleted_count;continue;
        }
        RecordingTombstoneV1 tombstone;
        tombstone.tombstone_id = NextTombstoneId(deleted_at_ms);
        tombstone.segment_id = candidate.Id();
        tombstone.source_id = candidate.segment.source_id;
        tombstone.channel_id = candidate.Channel();
        tombstone.recorded_range = {candidate.segment.start.utc_ms,
                                    candidate.segment.end.utc_ms};
        tombstone.checksum_sha256 = candidate.segment.checksum_sha256;
        tombstone.retention_class = candidate.Class();
        tombstone.deletion_reason = candidate.deletion_reason.empty()
                                        ? "manual-corrupt-cleanup"
                                        : candidate.deletion_reason;
        tombstone.deleted_at_ms = deleted_at_ms;
        if (!store_.CompleteDeletion(tombstone, &error)) {
            result.ok = false;
            result.last_error = error.empty() ? "pending tombstone journal 재개 실패" : error;
            return result;
        }
        ++result.deleted_count;
    }
    return result;
}

bool RetentionCoordinator::UpdateChannelPolicy(const std::string& channel_id,
                                               const RetentionPolicy& policy,
                                               std::string* error) {
    if (channel_id.empty() || policy.continuous_max_bytes == 0 ||
        policy.event_max_bytes == 0 || policy.continuous_max_age_ms < 0 ||
        policy.event_max_age_ms < 0) {
        if (error != nullptr) *error = "channel retention policy 값이 유효하지 않음";
        return false;
    }
    std::lock_guard admission_lock(admission_mu_);
    std::lock_guard lock(mu_);
    policies_[channel_id] = policy;
    statuses_.try_emplace(channel_id);
    if (error != nullptr) error->clear();
    return true;
}

void RetentionCoordinator::RemoveChannelPolicy(const std::string& channel_id) {
    std::lock_guard admission_lock(admission_mu_);
    std::lock_guard lock(mu_);
    policies_.erase(channel_id);
    statuses_.erase(channel_id);
    // 진행 중인 writer/event reservation은 policy lifecycle과 독립된 물리 공간 보호다.
    // verified finalize 또는 cleanup이 Complete*Write를 호출할 때까지 유지한다.
}

namespace {
// 호출별 고정 진단이며 admission 잠금이 소멸한 뒤에만 출력한다.
struct AdmissionCosts {
 const bool active=recording::latency::SubcostEnabled();
 std::uint64_t begin=active?recording::latency::Now():0;std::array<std::uint64_t,7> ns{};
 template<class F> auto Measure(unsigned slot,F&& f){const auto b=active?recording::latency::Now():0;auto result=f();if(active)ns[slot]+=recording::latency::Now()-b;return result;}
 ~AdmissionCosts(){if(!active)return;static std::atomic<unsigned> count{0};const auto id=count.fetch_add(1);if(id>=128)return;
 std::fprintf(stderr,"[R119-admission] {\"id\":%u,\"beginNs\":%llu,\"endNs\":%llu,\"costNs\":[%llu,%llu,%llu,%llu,%llu,%llu,%llu]}\n",id,(unsigned long long)begin,(unsigned long long)recording::latency::Now(),(unsigned long long)ns[0],(unsigned long long)ns[1],(unsigned long long)ns[2],(unsigned long long)ns[3],(unsigned long long)ns[4],(unsigned long long)ns[5],(unsigned long long)ns[6]);}
};
}
namespace {
// 호출별 고정 진단이며 admission 잠금이 소멸한 뒤에만 출력한다.
struct PeriodicCosts {
 const bool active=recording::latency::SubcostEnabled();
 std::uint64_t begin=active?recording::latency::Now():0;std::array<std::uint64_t,7> ns{};
 template<class F> auto Measure(unsigned slot,F&& f){const auto b=active?recording::latency::Now():0;auto result=f();if(active)ns[slot]+=recording::latency::Now()-b;return result;}
 ~PeriodicCosts(){if(!active)return;static std::atomic<unsigned> count{0};const auto id=count.fetch_add(1);if(id>=128)return;
 std::fprintf(stderr,"[R131-periodic] {\"id\":%u,\"beginNs\":%llu,\"endNs\":%llu,\"costNs\":[%llu,%llu,%llu,%llu,%llu,%llu,%llu]}\n",id,(unsigned long long)begin,(unsigned long long)recording::latency::Now(),(unsigned long long)ns[0],(unsigned long long)ns[1],(unsigned long long)ns[2],(unsigned long long)ns[3],(unsigned long long)ns[4],(unsigned long long)ns[5],(unsigned long long)ns[6]);}
};
}
void RetentionCoordinator::RunPeriodic(std::int64_t now_ms) {
    recording::latency::WorkScope holder_work_scope(recording::latency::Work::Retention);
    PeriodicCosts costs;
    // 주기적 준비는 한 번에 하나로 제한한다. 과금된 비공개 scan 중에는 admission·policy
    // 변경을 허용하며 재기준화 전에 다시 직렬화한다.
    std::lock_guard periodic_lock(periodic_mu_);
    std::unique_lock admission_lock(admission_mu_,std::defer_lock);
    std::vector<std::pair<std::string, RetentionPolicy>> policies;
    std::vector<std::uint64_t> event_bounds;
    const auto decision=[&](std::string* failure){
    costs.Measure(0,[&]{admission_lock.lock();return true;});
    std::unordered_set<std::string> pending_channels;
    const auto initial=costs.Measure(1,[&]{return ReadSnapshot(RetentionSnapshotSelection::Pending);});
    if(!initial.authoritative){if(failure)*failure=initial.error;return false;}
    for (const auto& candidate : initial.candidates) {
        if (candidate.Lifecycle() == RecordingLifecycle::DeletionPending) {
            pending_channels.insert(candidate.Channel());
        }
    }
    for (const auto& channel_id : pending_channels) {
        const auto recovered = costs.Measure(2,[&]{return RecoverPendingForChannel(now_ms, channel_id);});
        if (!recovered.ok) {
            std::lock_guard lock(mu_);
            const auto status = statuses_.find(channel_id);
            if (status != statuses_.end()) status->second.last_error = recovered.last_error;
        }
    }
    {
        std::lock_guard lock(mu_);
        policies.assign(policies_.begin(), policies_.end());
    }
    // 인증된 cut 하나가 직렬화된 이 주기 순회를 포괄한다. plan이 channel별 후보를
    // 필터링하므로 같은 namespace를 channel마다 복제·scan하지 않는다.
    event_bounds.reserve(policies.size());
    {std::lock_guard lock(reservation_mu_);
     for(const auto& item:policies)event_bounds.push_back(EventReservationsLocked(item.first));}
    return true;
    };
    // admission과 같은 인증 All cut 및 changed-ID·hold·reservation 재기준화를 사용한다.
    // policy는 decision 안에서만 읽으며 잠금 없는 scan 전에 읽지 않는다.
    const auto snapshot=costs.Measure(3,[&]{return ReadSnapshot(RetentionSnapshotSelection::All,{},decision,true);});
    // 유한 내부 연기는 성공 삭제나 오류 해소로 기록하지 않는다. 연속 세 번째
    // 포화는 명시적 starvation 오류로 전달하고 다음 기존 주기에만 재평가한다.
    if(!snapshot.authoritative&&snapshot.error=="retention-preparation-deferred")return;
    if(!snapshot.authoritative||!admission_lock.owns_lock()){
        std::lock_guard lock(mu_);
        for(auto& item:statuses_)item.second.last_error=snapshot.error;
        return;
    }
    std::size_t channel_index=0;
    for (const auto& item : policies) {
        const auto& channel_id=item.first;
        const auto& policy=item.second;
        const auto event_bound=event_bounds[channel_index++];
        SpaceAndReservations space;
        std::string error;
        if (!costs.Measure(4,[&]{return ReadSpaceAndReservations(channel_id,&space,&error);})) {
            std::lock_guard lock(mu_);
            statuses_[channel_id].last_error =
                error.empty() ? "recording root 여유 공간 조회 실패" : error;
            continue;
        }
        const auto free_bytes=space.free_bytes;
        RetentionPlanRequest request;
        request.channel_id = channel_id;
        request.policy = policy;
        request.now_ms = now_ms;
        const std::uint64_t inflight_bytes = SaturatingAdd(space.outstanding,DurableOutstanding(snapshot));
        request.free_bytes = free_bytes > inflight_bytes ? free_bytes - inflight_bytes : 0;
        request.reserved_free_bytes = options_.reserved_free_bytes;
        request.event_reserved_bytes=event_bound;
        const auto plan = costs.Measure(5,[&]{return Plan(snapshot, request);});
        const auto applied = costs.Measure(6,[&]{return Apply(plan, now_ms);});
        if (!applied.ok) {
            std::lock_guard lock(mu_);
            statuses_[channel_id].last_error = applied.last_error;
        }
    }
}

RetentionAdmissionResult RetentionCoordinator::AdmitContinuousWrite(
    const std::string& channel_id,
    std::uint64_t expected_segment_bytes,
    std::int64_t now_ms, bool (*stopping)()) {
    recorder_probe::Span p1_admission("admission");
    AdmissionCosts costs;
    std::unique_lock admission_lock(admission_mu_,std::defer_lock);
    bool stop_contended=false;
    RetentionPolicy policy;
    std::uint64_t event_bound=0;
    const auto decision=[&](std::string* failure){
        const auto wait=costs.active?recording::latency::Now():0;
        if(stopping && stopping()){
            if(!admission_lock.try_lock()){
                stop_contended=true;
                if(failure)*failure="recording-stop-admission-busy";
                return false;
            }
        }else admission_lock.lock();
        if(costs.active)costs.ns[0]+=recording::latency::Now()-wait;
        const auto reject=[&](const std::string& reason){if(failure)*failure=reason;return false;};
        {
            std::lock_guard lock(mu_);
            const auto it = policies_.find(channel_id);
            if (it == policies_.end()) return reject("channel retention policy가 없음");
            policy = it->second;
        }
        bool active=false;std::uint64_t observed_bytes=0;
        {std::lock_guard lock(reservation_mu_);active=inflight_reservations_.count(channel_id)!=0;
         const auto it=observed_segment_bytes_.find(channel_id);if(it!=observed_segment_bytes_.end())observed_bytes=it->second;}
        if (active) {
            std::lock_guard lock(mu_);
            auto& status = statuses_[channel_id];
            status.storage_blocked = true;
            status.last_error = "이전 segment 정리 실패로 예약이 유지됨";
            TraceRecordingState(channel_id,"admission-rejected",status.last_error);
            return reject(status.last_error);
        }
        const auto recovered = costs.Measure(1,[&]{return RecoverPendingForChannel(now_ms, channel_id);});
        if (!recovered.ok) {
            std::lock_guard lock(mu_);
            auto& status = statuses_[channel_id];
            status.storage_blocked = true;
            status.last_error = recovered.last_error;
            TraceRecordingState(channel_id,"pending-recovery-rejected",recovered.last_error);
            return reject(recovered.last_error);
        }
        expected_segment_bytes = std::max(
            expected_segment_bytes,
            std::max(options_.default_expected_segment_bytes, observed_bytes));
        if (expected_segment_bytes > policy.continuous_max_bytes) {
            std::lock_guard lock(mu_);
            auto& status = statuses_[channel_id];
            status.storage_blocked = true;
            status.required_bytes = SaturatingAdd(options_.reserved_free_bytes,
                                                  expected_segment_bytes);
            status.last_error = "예상 segment 용량이 continuous quota를 초과함";
            TraceRecordingState(channel_id,"admission-rejected",status.last_error);
            return reject(status.last_error);
        }
        {std::lock_guard lock(reservation_mu_);event_bound=EventReservationsLocked(channel_id);}
        return true;
    };
    auto admission_snapshot=costs.Measure(3,[&]{return ReadSnapshot(RetentionSnapshotSelection::Channel,channel_id,decision);});
    // decision 잠금 획득 전에 snapshot 준비가 실패할 수 있다.
    // 어느 쪽이든 실패하면 plan을 만들거나 예약을 추가하지 않는다.
    if(!admission_snapshot.authoritative||!admission_lock.owns_lock()){
        if(stop_contended && admission_snapshot.error=="recording-stop-admission-busy")
            return {false,false,0,admission_snapshot.error,true};
        TraceRecordingState(channel_id,"admission-snapshot-rejected",admission_snapshot.error);
        return {false,false,0,admission_snapshot.error};
    }
    SpaceAndReservations space;
    std::string error;
    if (!costs.Measure(2,[&]{return ReadSpaceAndReservations(channel_id,&space,&error);})) {
        std::lock_guard lock(mu_);
        auto& status = statuses_[channel_id];
        status.storage_blocked = true;
        status.required_bytes = SaturatingAdd(options_.reserved_free_bytes,
                                              expected_segment_bytes);
        status.free_bytes = 0;
        status.last_error = error.empty() ? "recording root 여유 공간 조회 실패" : error;
        TraceRecordingState(channel_id,"admission-rejected",status.last_error);
        return {false, false, 0, status.last_error};
    }

    const auto free_bytes=space.free_bytes;
    // 영속 snapshot을 먼저 얻은 뒤 일관된 물리 여유 공간·미완료 예약량을 capture한다.
    space.event_bytes=std::max(space.event_bytes,event_bound);
    const std::uint64_t inflight_bytes = SaturatingAdd(space.outstanding,DurableOutstanding(admission_snapshot));
    const std::uint64_t effective_free =
        free_bytes > inflight_bytes ? free_bytes - inflight_bytes : 0;
    RetentionPlanRequest request;
    request.channel_id = channel_id;
    request.policy = policy;
    request.now_ms = now_ms;
    request.free_bytes = effective_free;
    request.reserved_free_bytes = options_.reserved_free_bytes;
    request.required_write_bytes = expected_segment_bytes;
    request.event_reserved_bytes=space.event_bytes;
    admission_snapshot.candidates.erase(
        std::remove_if(
            admission_snapshot.candidates.begin(), admission_snapshot.candidates.end(),
            [](const RetentionCandidate& candidate) {
                return candidate.Class() !=
                       RecordingRetentionClass::Continuous;
            }),
        admission_snapshot.candidates.end());
    const auto plan = costs.Measure(4,[&]{return Plan(admission_snapshot, request);});
    auto applied = costs.Measure(5,[&]{return ApplyPlan(plan, now_ms, true);});
    std::uint64_t refreshed_physical_free = free_bytes;
    std::string refresh_error;
    bool refreshed = true;
    if (applied.ok && applied.deleted_count > 0) {
        refreshed = free_space_provider_ &&
                    free_space_provider_(&refreshed_physical_free, &refresh_error);
    }
    bool quota_satisfied=plan.continuous_quota_satisfied;
    std::uint64_t current_inflight=inflight_bytes;
    if(applied.ok&&applied.protected_count) {
        // 실제 바이트를 다시 검증하며 보호되거나 계획만 된 삭제분을 확보 공간으로 인정하지 않는다.
        // 이번 admission에서 처음 새로 고친 후보 범위만 대체 후보를 제공할 수 있다.
        const auto refresh = [&]() {
            auto current=ReadSnapshot(RetentionSnapshotSelection::Channel,channel_id);
            refreshed=refreshed&&current.authoritative;
            if(!current.authoritative)refresh_error=current.error;
            std::uint64_t charged=expected_segment_bytes;
            for(const auto& candidate:current.candidates) {
                if(candidate.Channel()==channel_id&&candidate.Class()==RecordingRetentionClass::Continuous&&
                   (candidate.Lifecycle()==RecordingLifecycle::Finalized||
                    candidate.Lifecycle()==RecordingLifecycle::DeletionPending||candidate.Lifecycle()==RecordingLifecycle::Corrupt))
                    charged=SaturatingAdd(charged,candidate.Size());
            }
            quota_satisfied=charged<=policy.continuous_max_bytes;
            SpaceAndReservations updated;
            if(refreshed)refreshed=ReadSpaceAndReservations(channel_id,&updated,&refresh_error);
            if(refreshed){current_inflight=SaturatingAdd(updated.outstanding,DurableOutstanding(current));refreshed_physical_free=updated.free_bytes;}
            TraceRecordingState(channel_id,"admission-protection-deferred",
                "protected="+std::to_string(applied.protected_count)+
                " deleted="+std::to_string(applied.deleted_count)+
                " actualPlusWrite="+std::to_string(charged)+
                " quota="+std::to_string(policy.continuous_max_bytes)+
                " reservations="+std::to_string(current_inflight));
            return current;
        };
        auto replacements=refresh();
        const auto enough = [&]() {
            const auto available=refreshed_physical_free>current_inflight?refreshed_physical_free-current_inflight:0;
            return quota_satisfied&&available>=SaturatingAdd(options_.reserved_free_bytes,expected_segment_bytes);
        };
        // retry·제외 이력을 계속 늘리지 않으며 고정된 이 범위의 후보마다 최대 한 번 방문한다.
        // 원래 plan의 항목은 그 사이 hold가 해제됐어도 재시도하지 않는다.
        // ApplyPlan은 최신 상태와 원자적 삭제 허용 검사를 계속 수행하며
        // hard error가 발생하면 즉시 순회를 중단한다.
        if(refreshed&&!enough()) {
            auto& candidates=replacements.candidates;
            candidates.erase(std::remove_if(candidates.begin(),candidates.end(),[&](const auto& candidate) {
                return candidate.Channel()!=channel_id||candidate.Class()!=RecordingRetentionClass::Continuous||
                    !IsEligible(candidate)||std::any_of(plan.deletions.begin(),plan.deletions.end(),[&](const auto& deletion) {
                        return deletion.candidate.Id()==candidate.Id();
                    });
            }),candidates.end());
            std::sort(candidates.begin(),candidates.end(),[](const auto& lhs,const auto& rhs){return OldestFirst(&lhs,&rhs);});
            std::size_t visited=0;
            for(const auto& candidate:candidates) {
                if(!refreshed||enough())break;
                RetentionPlan next;
                next.deletions.push_back({candidate,quota_satisfied?RetentionCleanupReason::ReservedFreeSpace:
                                                                  RetentionCleanupReason::ContinuousCapacity});
                const auto result=ApplyPlan(next,now_ms,true);++visited;
                applied.deleted_count+=result.deleted_count;applied.protected_count+=result.protected_count;
                applied.reclaimed_bytes=SaturatingAdd(applied.reclaimed_bytes,result.reclaimed_bytes);
                if(!result.ok){applied.ok=false;applied.last_error=result.last_error;break;}
                (void)refresh();
            }
            TraceRecordingState(channel_id,"admission-replacements",
                "range="+std::to_string(candidates.size())+" visited="+std::to_string(visited)+
                " deleted="+std::to_string(applied.deleted_count)+" protected="+std::to_string(applied.protected_count));
        }
    }
    const std::uint64_t refreshed_free = refreshed_physical_free > current_inflight
                                             ? refreshed_physical_free - current_inflight
                                             : 0;
    const std::uint64_t required_bytes = SaturatingAdd(
        options_.reserved_free_bytes, expected_segment_bytes);
    const bool allowed = applied.ok && refreshed && quota_satisfied &&
                         refreshed_free >= required_bytes;
    if (allowed) {std::lock_guard lock(reservation_mu_);inflight_reservations_[channel_id] = {expected_segment_bytes, 0, channel_id};}
    bool was_blocked = false;
    {
        std::lock_guard lock(mu_);
        auto& status = statuses_[channel_id];
        was_blocked = status.storage_blocked;
        status.storage_blocked = !allowed;
        status.required_bytes = required_bytes;
        status.free_bytes = refreshed_free;
        status.eligible_count = plan.eligible_count;
        status.last_error = allowed ? std::string()
                                    : (!applied.last_error.empty()
                                           ? applied.last_error
                                           : (!refresh_error.empty()
                                                  ? refresh_error
                                                  : "삭제 가능한 segment로 disk reserve를 복구할 수 없음"));
    }
    if(!allowed||was_blocked)TraceRecordingState(channel_id,allowed?"admission-recovered":"admission-plan-rejected",allowed?"ok":ChannelStatus(channel_id).last_error);
    if(!allowed)TraceRecordingState(channel_id,"admission-capacity",
        "physicalFree="+std::to_string(refreshed_physical_free)+
        " reservations="+std::to_string(current_inflight)+
        " required="+std::to_string(required_bytes)+
        " protected="+std::to_string(applied.protected_count)+
        " deleted="+std::to_string(applied.deleted_count)+
        " quotaOk="+std::to_string(quota_satisfied)+
        " refreshOk="+std::to_string(refreshed));
    return {allowed, allowed && was_blocked, allowed ? expected_segment_bytes : 0,
            allowed ? std::string("ok") : ChannelStatus(channel_id).last_error};
}

void RetentionCoordinator::UpdateContinuousWriteProgress(
    const std::string& channel_id,
    std::uint64_t written_bytes) {
    std::lock_guard reservation_lock(reservation_mu_);
    const auto it = inflight_reservations_.find(channel_id);
    if (it == inflight_reservations_.end()) return;
    it->second.written_bytes = std::max(
        it->second.written_bytes,
        std::min(written_bytes, it->second.reserved_bytes));
}

RetentionAdmissionResult RetentionCoordinator::AdmitEventWrite(
    const std::string& channel_id,
    const std::string& reservation_id,
    std::uint64_t expected_segment_bytes,
    std::int64_t now_ms) {
    std::lock_guard admission_lock(admission_mu_);
    if (channel_id.empty() || reservation_id.empty() || expected_segment_bytes == 0) {
        return {false, false, 0, "event write 예약 인자가 유효하지 않음"};
    }
    RetentionPolicy policy;
    {
        std::lock_guard lock(mu_);
        const auto it = policies_.find(channel_id);
        if (it == policies_.end()) return {false, false, 0, "channel retention policy가 없음"};
        policy = it->second;
    }
    {std::lock_guard lock(reservation_mu_);if (event_inflight_reservations_.count(reservation_id)) {
        return {false, false, 0, "같은 event write 예약이 이미 존재함"};
    }}
    const auto recovered = RecoverPendingForChannel(now_ms, channel_id);
    if (!recovered.ok) return {false, false, 0, recovered.last_error};

    {std::lock_guard lock(reservation_mu_);const auto observed = observed_event_bytes_.find(channel_id);
    if (observed != observed_event_bytes_.end()) {
        expected_segment_bytes = std::max(expected_segment_bytes, observed->second);
    }}
    if (expected_segment_bytes > policy.event_max_bytes) {
        return {false, false, 0, "예상 event clip 용량이 event quota를 초과함"};
    }

    SpaceAndReservations space;
    std::string error;
    if (!ReadSpaceAndReservations(channel_id,&space,&error)) {
        return {false, false, 0,
                error.empty() ? "recording root 여유 공간 조회 실패" : error};
    }
    const auto free_bytes=space.free_bytes;
    auto admission_snapshot=ReadSnapshot(RetentionSnapshotSelection::Channel,channel_id);
    if(!admission_snapshot.authoritative)return {false,false,0,admission_snapshot.error};
    const std::uint64_t inflight_bytes = SaturatingAdd(space.outstanding,DurableOutstanding(admission_snapshot));
    const std::uint64_t effective_free =
        free_bytes > inflight_bytes ? free_bytes - inflight_bytes : 0;
    RetentionPlanRequest request;
    request.channel_id = channel_id;
    request.policy = policy;
    request.now_ms = now_ms;
    request.free_bytes = effective_free;
    request.reserved_free_bytes = options_.reserved_free_bytes;
    request.required_write_bytes = expected_segment_bytes;
    request.required_write_class = RecordingRetentionClass::Event;
    request.event_reserved_bytes=space.event_bytes;
    admission_snapshot.candidates.erase(
        std::remove_if(admission_snapshot.candidates.begin(),
                       admission_snapshot.candidates.end(),
                       [](const RetentionCandidate& candidate) {
                           return candidate.Class() !=
                                  RecordingRetentionClass::Event;
                       }),
        admission_snapshot.candidates.end());
    const auto plan = Plan(admission_snapshot, request);
    const auto applied = Apply(plan, now_ms);
    std::uint64_t refreshed_physical_free = free_bytes;
    std::string refresh_error;
    bool refreshed = true;
    if (applied.ok && applied.deleted_count > 0) {
        refreshed = free_space_provider_ &&
                    free_space_provider_(&refreshed_physical_free, &refresh_error);
    }
    const std::uint64_t refreshed_free =
        refreshed_physical_free > inflight_bytes
            ? refreshed_physical_free - inflight_bytes
            : 0;
    const std::uint64_t required_bytes =
        SaturatingAdd(options_.reserved_free_bytes, expected_segment_bytes);
    const bool allowed = applied.ok && refreshed && plan.event_quota_satisfied &&
                         refreshed_free >= required_bytes;
    if (!allowed) {
        return {false, false, 0,
                !applied.last_error.empty()
                    ? applied.last_error
                    : (!refresh_error.empty()
                           ? refresh_error
                           : "삭제 가능한 event segment로 quota 또는 disk reserve를 복구할 수 없음")};
    }
    {std::lock_guard lock(reservation_mu_);event_inflight_reservations_[reservation_id] =
        {expected_segment_bytes, 0, channel_id};}
    return {true, false, expected_segment_bytes, "ok"};
}

void RetentionCoordinator::UpdateEventWriteProgress(
    const std::string& reservation_id,
    std::uint64_t written_bytes) {
    std::lock_guard reservation_lock(reservation_mu_);
    const auto it = event_inflight_reservations_.find(reservation_id);
    if (it == event_inflight_reservations_.end()) return;
    it->second.written_bytes = std::max(
        it->second.written_bytes,
        std::min(written_bytes, it->second.reserved_bytes));
}

bool RetentionCoordinator::AllocateTemporaryBody(int directory, std::uint64_t bytes,
                                                 const std::function<bool()>& cancelled,
                                                 const std::function<bool()>& allocate) {
    if (!bytes || !cancelled || !allocate || !native_catalog_) return false;
    {
        std::unique_lock admission(admission_mu_, std::defer_lock);
        while (!cancelled() && !admission.try_lock_for(std::chrono::milliseconds(5))) {}
        if (!admission.owns_lock() || cancelled()) return false;
        const auto durable = native_catalog_->RetentionReservations();
        if (!durable.authoritative) return false;
        std::lock_guard reservations(reservation_mu_);
        struct statvfs space{};
        if (fstatvfs(directory, &space) || !space.f_frsize ||
            space.f_bavail > UINT64_MAX / space.f_frsize) return false;
        const std::uint64_t scratch_free = space.f_bavail * space.f_frsize;
        std::uint64_t recording_free = 0;
        std::string error;
        if (!free_space_provider_ || !free_space_provider_(&recording_free, &error)) return false;
        const auto claims = SaturatingAdd(OutstandingReservationsLocked(), DurableOutstanding(durable));
        if (!HasTemporaryBodyCapacity(recording_free, claims, options_.reserved_free_bytes,
                                      scratch_free, pending_body_bytes_, bytes)) return false;
        pending_body_bytes_ += bytes;
    }
    // 실제 디스크 할당은 Catalog/Retention lock 밖에서 완료한다. 다른 admission은
    // 그동안 pending을 본다. 반환 후에는 파일시스템 가용 블록 수가 이를 반영한다.
    bool allocated = false;
    try { allocated = !cancelled() && allocate(); } catch (...) {}
    std::lock_guard reservations(reservation_mu_);
    pending_body_bytes_ -= bytes;
    return allocated;
}

std::uint64_t RetentionCoordinator::OutstandingReservationsLocked() const {
    std::uint64_t outstanding = pending_body_bytes_;
    for (const auto& [_, reservation] : inflight_reservations_) {
        const std::uint64_t written =
            std::min(reservation.written_bytes, reservation.reserved_bytes);
        outstanding = SaturatingAdd(
            outstanding, reservation.reserved_bytes - written);
    }
    for (const auto& [_, reservation] : event_inflight_reservations_) {
        const std::uint64_t written =
            std::min(reservation.written_bytes, reservation.reserved_bytes);
        outstanding = SaturatingAdd(
            outstanding, reservation.reserved_bytes - written);
    }
    return outstanding;
}

std::uint64_t RetentionCoordinator::EventReservationsLocked(const std::string& channel) const {
    std::uint64_t bytes=0;
    for(const auto& [_,reservation]:event_inflight_reservations_)if(reservation.channel_id==channel)
        bytes=SaturatingAdd(bytes,reservation.reserved_bytes);
    return bytes;
}

bool RetentionCoordinator::RetainFailedContinuousWrite(const std::string& channel_id) {
    std::lock_guard reservation_lock(reservation_mu_);
    // 기존 reservation이 남아 신규 admission을 막는다. startup recovery 전에는 반환하지 않는다.
    return inflight_reservations_.count(channel_id)!=0;
}

void RetentionCoordinator::CompleteContinuousWrite(
    const std::string& channel_id,
    std::uint64_t actual_segment_bytes) {
    std::lock_guard reservation_lock(reservation_mu_);
    inflight_reservations_.erase(channel_id);
    if (actual_segment_bytes > 0) {
        auto& observed = observed_segment_bytes_[channel_id];
        observed = std::max(observed, actual_segment_bytes);
    }
}

void RetentionCoordinator::CompleteEventWrite(
    const std::string& reservation_id,
    std::uint64_t actual_segment_bytes) {
    std::lock_guard reservation_lock(reservation_mu_);
    const auto it = event_inflight_reservations_.find(reservation_id);
    if (it == event_inflight_reservations_.end()) return;
    const std::string channel_id = it->second.channel_id;
    event_inflight_reservations_.erase(it);
    if (actual_segment_bytes > 0) {
        auto& observed = observed_event_bytes_[channel_id];
        observed = std::max(observed, actual_segment_bytes);
    }
}

RetentionChannelStatus RetentionCoordinator::ChannelStatus(
    const std::string& channel_id) const {
    std::lock_guard lock(mu_);
    const auto it = statuses_.find(channel_id);
    return it == statuses_.end() ? RetentionChannelStatus{} : it->second;
}

}  // namespace recording
