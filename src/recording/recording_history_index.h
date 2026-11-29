// 파일 용도: 원본에서 재구축하는 비영속 녹화 이력 조회의 유한 디스크 인덱스다.
#pragma once
#include "recording/recording_scratch_reservation.h"
#include "recording/recording_latency_trace.h"
#include <algorithm>
#include <cerrno>
#include <array>
#include <atomic>
#include <cstring>
#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <functional>
#include <limits>
#include <memory>
#include <new>
#include <mutex>
#include <map>
#include <vector>
#include <stdexcept>
#include <string>
#include <utility>
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
#include <fcntl.h>
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <unistd.h>
#include <openssl/evp.h>

namespace recording {
// 공개 저장 형식/원본 권위가 아니다. caller는 원본 검증 완료 전 이 객체를 게시하지 않는다.
// caller가 동기화한다. callback은 재진입/수정을 금지한다. 값은 호출자가 소유한다. 비공개 출력 build만 160KiB 이하 node buffer를 가진다.
// 프로세스 root hash가 빈 child까지 결박한다. 파일만 복사/재개방해 신뢰를 복원하지 않는다.
// 실패한 쓰기는 객체를 poison한다. 원본 append 후 실패라면 caller owner도 poison해야 한다.
class RecordingHistoryIndex final {
    // Checkpoint만 공유한다. source의 실제 FD와 예약은 마지막 Cut까지 함께 산다.
    struct CheckpointCut;
    struct CheckpointFile {
        int fd{-1};
        RecordingScratchResidency::Reservation reservation;
        std::mutex mutex;
        std::size_t holders{1};
        std::map<CheckpointCut*,std::weak_ptr<CheckpointCut>> cuts;
        bool Finish() {
            if(fd<0)return true;
            const int owned=fd;fd=-1;
            if(close(owned)){reservation.PreserveDisk();reservation.PreserveFd();return false;}
            reservation={};
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
            if(RecordingHistoryIndex::probe_fault==4)return false;
#endif
            return true;
        }
        bool Release(){std::lock_guard lock(mutex);return --holders?true:Finish();}
        ~CheckpointFile(){Finish();}
    };
    struct CheckpointCut {
        std::uint64_t bytes{0},copied{0};
        std::vector<std::uint64_t> offsets;
        std::unique_ptr<RecordingHistoryIndex> preimages;
        RecordingScratchResidency::Reservation memory;
    };
    static constexpr std::uint64_t kCheckpointPage=4096;
    std::shared_ptr<CheckpointFile> checkpoint_file_;
    std::shared_ptr<CheckpointCut> checkpoint_cut_;
    RecordingScratchResidency::Reservation& FileReservation() {
        return checkpoint_file_?checkpoint_file_->reservation:reservation_;
    }
public:
    static constexpr std::size_t kKeyBytes=256, kNodeBytes=512, kDepth=96;
    static constexpr std::size_t kInlineBytes=kNodeBytes-144-kKeyBytes;
    static constexpr std::size_t kValueBytes=2048; // maximum canonical first-acceptance DTO; never a cold payload
    static constexpr std::uint64_t BytesForRows(std::uint64_t rows) {
        return rows>(INT64_MAX-kNodeBytes)/(kNodeBytes+kValueBytes)?0:kNodeBytes+rows*(kNodeBytes+kValueBytes);
    }
    // Retention이 동기적으로 소유한 두 인덱스의 순회 동안만 provider와 연산 공간을 빌린다.
    // 행과 해시 결과는 보관하지 않는다. 중첩 호출·예외를 벗어나면 이전 범위를 복구한다.
    class DigestBatch final {
    public:
#if defined(OPENSSL_VERSION_MAJOR) && OPENSSL_VERSION_MAJOR >= 3
        DigestBatch() noexcept : previous_(active_) {
            if (!previous_) {
                method_ = EVP_MD_fetch(nullptr, "SHA256", nullptr);
                context_ = method_ ? EVP_MD_CTX_new() : nullptr;
                if (context_) active_ = this;
            }
        }
        ~DigestBatch() noexcept {
            active_ = previous_;
            EVP_MD_CTX_free(context_);
            EVP_MD_free(method_);
        }
#else
        DigestBatch() = default;
#endif
        DigestBatch(const DigestBatch&) = delete;
        DigestBatch& operator=(const DigestBatch&) = delete;
    private:
#if defined(OPENSSL_VERSION_MAJOR) && OPENSSL_VERSION_MAJOR >= 3
        friend class RecordingHistoryIndex;
        inline static thread_local DigestBatch* active_ = nullptr;
        DigestBatch* previous_;
        EVP_MD* method_ = nullptr;
        EVP_MD_CTX* context_ = nullptr;
#endif
    };
    struct Usage { std::uint64_t rows, file_bytes, node_reads, node_writes; std::size_t cache_bytes; std::uint64_t allocated_bytes; };
    enum class Lookup { Found, Absent, Error };
    using Visitor=std::function<bool(const std::string&,const std::string&,std::string*)>;
    RecordingHistoryIndex(const RecordingHistoryIndex&)=delete;
    RecordingHistoryIndex& operator=(const RecordingHistoryIndex&)=delete;
    RecordingHistoryIndex()=default;
    ~RecordingHistoryIndex(){try{Close(nullptr);}catch(...){}}
    bool Create(const std::string& directory,std::uint64_t disk_budget,std::string* error,
                std::shared_ptr<RecordingScratchResidency> resources={}
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING) && defined(RECORDING_HISTORY_OWNER_DIAGNOSTIC)
                ,const char* probe_file=__builtin_FILE(),unsigned probe_line=__builtin_LINE(),const char* probe_function=__builtin_FUNCTION()
#endif
                ) {
        try {
            if(fd_>=0||directory_fd_>=0||disk_budget<kNodeBytes||disk_budget>static_cast<std::uint64_t>(INT64_MAX))
                throw Failure("history index create/budget invalid");
            resources_=resources?std::move(resources):RecordingScratchResidency::Current();
            if(!resources_)resources_=RecordingScratchResidency::Default(directory);
            // 어느 FD든 열거나 익명 파일을 확장하기 전에 예약한다. 작업 허용량은 이 index의
            // 깊이·node·key·value buffer의 제한된 크기를 포괄한다.
            auto ticket=resources_->Reserve({resources_->DiskCharge(disk_budget),2,kWorkingBytes});
            if(!ticket)throw RecordingResourceUnavailable();
            reservation_=std::move(*ticket);
            directory_fd_=open(directory.c_str(),O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
            struct stat dir{};
            if(directory_fd_<0||fstat(directory_fd_,&dir)||!S_ISDIR(dir.st_mode)||
               !((dir.st_uid==getuid()&&(dir.st_mode&0022)==0)||(dir.st_uid==0&&(dir.st_mode&S_ISVTX)))||
               (resources_->device()&&resources_->device()!=static_cast<std::uint64_t>(dir.st_dev)))
                throw Failure("history scratch directory capability invalid");
            struct statvfs space{};
            if(fstatvfs(directory_fd_,&space)||!space.f_frsize||
               disk_budget/space.f_frsize+(disk_budget%space.f_frsize!=0)>space.f_bavail)
                throw Failure("history scratch available space insufficient (not reserved)");
            static std::atomic<std::uint64_t> serial{0};
            for(unsigned attempt=0;attempt<128;++attempt) {
                name_=".recording-history-"+std::to_string(getpid())+"-"+std::to_string(++serial);
                fd_=openat(directory_fd_,name_.c_str(),O_RDWR|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,0600);
                if(fd_>=0)break;
                if(errno!=EEXIST)throw Failure("history index create failed");
            }
            if(fd_<0||fstat(fd_,&binding_)||!S_ISREG(binding_.st_mode)||binding_.st_nlink!=1||binding_.st_uid!=getuid())
                throw Failure("history index file ownership");
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
            if(probe_fault==1)throw Failure("injected post-open failure");
            if(probe_fault==2)throw Failure("injected unlink failure before unlink");
#endif
            pid_=getpid();
            struct stat named{};
            if(fstatat(directory_fd_,name_.c_str(),&named,AT_SYMLINK_NOFOLLOW)||
               named.st_dev!=binding_.st_dev||named.st_ino!=binding_.st_ino||unlinkat(directory_fd_,name_.c_str(),0))
                throw Failure("history scratch unlink failure");
            anonymous_=true;
            const int directory_fd=directory_fd_;directory_fd_=-1;
            bool directory_closed=close(directory_fd)==0;
            reservation_.ReleaseFd();
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
            if(probe_fault==5)directory_closed=false; // actual FD released; preserve uncertain close receipt
#endif
            if(!directory_closed){close_failed_=true;throw Failure("history scratch directory close failure");}
            budget_=disk_budget;size_=0;poisoned_=false;
            std::array<unsigned char,kNodeBytes> header{};
            std::memcpy(header.data(),"recording-history-scratch-v1",28);
            Append(header.data(),header.size());
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING) && defined(RECORDING_HISTORY_OWNER_DIAGNOSTIC)
            if(probe_owner_event)probe_owner_event("create",this,fd_,nullptr,probe_file,probe_line,probe_function);
#endif
            if(error)error->clear();
            return true;
        } catch(const std::exception& e){
            const std::string first=e.what();std::string cleanup;
            const bool closed=Close(&cleanup);return Fail(error,first+(closed?"":"; cleanup: "+cleanup));
        }
    }
    // 호출자가 source 변경을 직렬화한다. process 신뢰 root는 복사하며 header에서 읽지 않는다.
    bool CopyFrom(RecordingHistoryIndex& source,std::string* error) {
        try {
            Check();if(ordered_||source.ordered_||sequential_||source.sequential_||build_||source.build_||this==&source||rows_||root_.offset||size_!=kNodeBytes)
                throw Failure("history clone destination not empty");
            if(!source.Healthy(error))return false;
            if(source.size_>budget_||BytesForRows(source.rows_)>budget_)throw Failure("history clone capacity insufficient");
            auto buffer=resources_->Reserve({0,0,65536});
            if(!buffer)throw RecordingResourceUnavailable();
            std::array<unsigned char,65536> block{};
            for(std::uint64_t offset=0;offset<source.size_;){
                const auto count=static_cast<std::size_t>(std::min<std::uint64_t>(block.size(),source.size_-offset));
                try{source.ReadBytes(offset,block.data(),count);}catch(const std::exception& e){source.Fail(error,e.what());throw;}
                WriteBytes(offset,block.data(),count);offset+=count;
            }
            if(!source.Healthy(error))return false;
            size_=source.size_;rows_=source.rows_;root_=source.root_;
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING) && defined(RECORDING_HISTORY_OWNER_DIAGNOSTIC)
            if(probe_owner_event)probe_owner_event("copy",this,fd_,&source,__FILE__,__LINE__,__func__);
#endif
            // 하위 경로·값은 Get·Visit에서 계속 인증하며 fstat는 내용 증명이 아니다.
            return Healthy(error);
        }catch(const RecordingResourceUnavailable& e){if(error)*error=e.what();return false;}
        catch(const std::exception& e){return Fail(error,e.what());}
    }
    // Catalog/History writer lock 아래 한 번 고정한다. root·size·count는 별도 값이며,
    // 이후 writer의 실제 덮어쓰기 전에만 원본 페이지를 저장한다. 일반 Reader에는 적용하지 않는다.
    bool CheckpointFrom(RecordingHistoryIndex& source,std::string* error) {
        try {
            if(fd_>=0||this==&source||source.checkpoint_cut_||source.ordered_||source.sequential_||source.build_)
                throw Failure("checkpoint cut source/destination invalid");
            if(!source.Healthy(error))return false;
            const auto pages=source.size_/kCheckpointPage+(source.size_%kCheckpointPage!=0);
            if(pages>(INT64_MAX-kNodeBytes)/kCheckpointPage)throw Failure("checkpoint cut capacity overflow");
            auto memory=source.resources_->Reserve({0,0,pages*sizeof(std::uint64_t)+kWorkingBytes+1024});
            if(!memory)throw RecordingResourceUnavailable();
            auto cut=std::make_shared<CheckpointCut>();cut->memory=std::move(*memory);
            cut->bytes=source.size_;cut->offsets.assign(pages,UINT64_MAX);
            cut->preimages=std::make_unique<RecordingHistoryIndex>();
            if(!cut->preimages->Create(std::filesystem::canonical(std::filesystem::temp_directory_path()).string(),
                kNodeBytes+pages*kCheckpointPage,error,source.resources_))return false;
            if(!source.checkpoint_file_){
                auto file=std::make_shared<CheckpointFile>();
                file->fd=source.fd_;file->reservation=std::move(source.reservation_);
                source.checkpoint_file_=std::move(file);
            }
            {std::lock_guard lock(source.checkpoint_file_->mutex);source.checkpoint_file_->cuts.emplace(cut.get(),cut);++source.checkpoint_file_->holders;}
            checkpoint_file_=source.checkpoint_file_;checkpoint_cut_=std::move(cut);
            fd_=source.fd_;binding_=source.binding_;pid_=source.pid_;anonymous_=true;
            size_=source.size_;budget_=source.size_;rows_=source.rows_;root_=source.root_;
            resources_=source.resources_;poisoned_=false;return Healthy(error);
        }catch(const std::exception& e){return Fail(error,e.what());}
    }
    struct CheckpointUsage {std::uint64_t shared_pages{0},copied_pages{0},logical_bytes{0},allocated_bytes{0};};
    CheckpointUsage checkpoint_usage()const {
        CheckpointUsage result;
        if(!checkpoint_file_)return result;
        std::lock_guard lock(checkpoint_file_->mutex);
        const auto add=[&](const CheckpointCut& cut){const auto u=cut.preimages->usage();
            result.shared_pages+=cut.offsets.size()-cut.copied;result.copied_pages+=cut.copied;
            result.logical_bytes+=u.file_bytes;result.allocated_bytes+=u.allocated_bytes;};
        if(checkpoint_cut_)add(*checkpoint_cut_);
        else for(const auto& item:checkpoint_file_->cuts)if(auto cut=item.second.lock())add(*cut);
        return result;
    }
    // 확장하는 파생 namespace는 호출자가 명시적으로 허용하며 암묵적 Put fallback은 없다.
    bool ReserveRows(std::uint64_t rows,std::string* error) {
        try {
            Check();if(checkpoint_cut_)throw Failure("checkpoint cut is immutable");const auto wanted=BytesForRows(rows);
            if(!wanted)throw Failure("history scratch capacity overflow");
            if(wanted<=budget_)return true;
            struct statvfs space{};const auto additional=wanted-size_;
            if(fstatvfs(fd_,&space)||!space.f_frsize)throw Failure("history scratch space lookup failed");
            if(additional/space.f_frsize+(additional%space.f_frsize!=0)>space.f_bavail)
                throw RecordingResourceUnavailable();
            if(!FileReservation().GrowDisk(resources_->DiskCharge(wanted)))throw RecordingResourceUnavailable();
            budget_=wanted;return true;
        }catch(const RecordingResourceUnavailable& e){if(error)*error=e.what();return false;}
        catch(const std::exception& e){return Fail(error,e.what());}
    }
    // Snapshot 본문만 연속 저장한다. 정렬 index에는 별도 인증된 위치·길이·digest를 둔다.
    bool AppendSnapshotBytes(std::string_view bytes,std::uint64_t* offset,std::string* error) {
        try {
            Check();if(!offset||root_.offset||rows_||build_||ordered_||sequential_||checkpoint_file_)
                throw Failure("snapshot payload owner invalid");
            if(bytes.size()>static_cast<std::uint64_t>(INT64_MAX)-size_)throw Failure("snapshot payload overflow");
            const auto wanted=size_+bytes.size();
            if(wanted>budget_){
                struct statvfs space{};const auto extra=wanted-size_;
                if(fstatvfs(fd_,&space)||!space.f_frsize)throw Failure("snapshot payload space lookup");
                if(extra/space.f_frsize+(extra%space.f_frsize!=0)>space.f_bavail||
                    !reservation_.GrowDisk(resources_->DiskCharge(wanted)))throw RecordingResourceUnavailable();
                budget_=wanted;
            }
            *offset=Append(bytes.data(),bytes.size());return true;
        }catch(const std::exception& e){return Fail(error,e.what());}
    }
    bool ReadSnapshotBytes(std::uint64_t offset,void* bytes,std::size_t count,std::string* error) {
        try {Check();if(root_.offset||rows_||checkpoint_file_)throw Failure("snapshot payload reader invalid");
            ReadBytes(offset,bytes,count);return true;
        }catch(const std::exception& e){return Fail(error,e.what());}
    }
    // 비공개 빈 build만 node 덮어쓰기를 지연할 수 있으며 원본·history reader는 사용하지 않는다.
    // 고정 checkpoint capture 전용으로 정순 append·인증된 전체 순회를 수행하고 lookup은 없다.
    // 익명 FD·고정 slot·허용 검사·명시적 Close를 재사용하며 history 권위 근거가 될 수 없다.
    bool BeginSequentialBuild(std::string* error) {
        try {Check();if(ordered_||rows_||root_.offset||build_||visiting_||sequential_)throw Failure("sequential capture requires empty private index");
            sequential_=true;return true;}catch(const std::exception& e){return Fail(error,e.what());}
    }
    bool SealSequentialBuild(std::string* error) {
        try {Check();if(!sequential_||sequential_sealed_||size_!=BytesForRows(rows_))throw Failure("sequential capture seal mismatch");
            sequential_sealed_=true;return Healthy(error);}catch(const std::exception& e){return Fail(error,e.what());}
    }
    // 인증된 오름차순 행을 비공개 cut에 한 번씩 쓴 뒤 균형 트리로 봉합한다.
    // 원본 인증/잠금은 caller가 유지한다. 기존 inline/고정 slot과 예약 상한을 재사용한다.
    bool BeginOrderedBuild(std::string* error) {
        try {Check();if(ordered_||sequential_||rows_||root_.offset||build_||visiting_)
                throw Failure("ordered build requires empty private index");
            // 선택 사본의 연속 tail만 묶는다. RAM 여유가 없으면 같은 바이트를 즉시 쓴다.
            if(auto ticket=resources_->Reserve({0,0,sizeof(OrderedAppendBuffer)})){
                ordered_append_.reset(new(std::nothrow) OrderedAppendBuffer);
                if(ordered_append_)ordered_append_->reservation=std::move(*ticket);
            }
            ordered_=true;return true;
        }catch(const std::exception& e){return Fail(error,e.what());}
    }
    bool SealOrderedBuild(std::string* error) {
        try {Check();if(!ordered_)throw Failure("ordered build missing");
            FlushOrderedAppend();
            ordered_append_.reset();
            const auto balanced=BalanceOrdered();root_=balanced;ordered_=false;
            std::string{}.swap(sequence_key_);return Healthy(error);
        }catch(const std::exception& e){return Fail(error,e.what());}
    }
    bool BeginBufferedBuild(std::string* error) {
        try {Check();if(ordered_||sequential_||rows_||root_.offset||build_||visiting_)throw Failure("history buffered build requires empty private index");
            auto ticket=resources_->Reserve({0,0,sizeof(BuildBuffer)});
            if(!ticket)throw RecordingResourceUnavailable();
            auto build=std::make_unique<BuildBuffer>();build_reservation_=std::move(*ticket);build_=std::move(build);return true;
        }catch(const RecordingResourceUnavailable& e){if(error)*error=e.what();return false;}
        catch(const std::exception& e){return Fail(error,e.what());}
    }
    bool SealBufferedBuild(std::string* error) {
        try {Check();if(!build_)throw Failure("history buffered build missing");
            for(auto& entry:build_->entries)Flush(entry);
            build_.reset();build_reservation_={};return Healthy(error);
        }catch(const std::exception& e){return Fail(error,e.what());}
    }
    Lookup Get(const std::string& key,std::string* output,std::string* error) {
        try {
            Check();Key(key);if(ordered_||sequential_||build_)throw Failure("history lookup before build seal/sequential capture");if(!output)throw Failure("history index output missing");
            Ref ref=root_;std::string lower,upper;
            for(std::size_t depth=0;ref.offset;++depth) {
                if(depth>=kDepth)throw Failure("history index depth invalid");
                const auto node=Read(ref);Order(node.key,lower,upper);
                if(key==node.key){auto value=Value(node);*output=std::move(value);if(error)error->clear();return Lookup::Found;}
                if(key<node.key){upper=node.key;ref=node.left;}else{lower=node.key;ref=node.right;}
            }
            if(error)error->clear();
            return Lookup::Absent;
        }catch(const std::exception& e){Fail(error,e.what());return Lookup::Error;}
    }
    // overwrite=false이면 같은 key도 거부하며 retry 동등성은 상위 원본 계약에서 판단한다.
    bool Put(const std::string& key,const std::string& value,bool overwrite,std::string* error) {
        try {
            Check();if(checkpoint_cut_)throw Failure("checkpoint cut is immutable");if(visiting_||(build_&&overwrite))throw Failure("history mutation during visit/buffered overwrite");Key(key);if(value.size()>kValueBytes)throw Failure("history index row admission");
            if(ordered_) {
                if(overwrite||(!sequence_key_.empty()&&key<=sequence_key_)||
                   rows_>=(budget_-kNodeBytes)/(kNodeBytes+kValueBytes))
                    throw Failure("ordered build mutation/order/capacity invalid");
                Node node;node.key=key;node.left=root_;node.value_size=value.size();
                node.value_hash=Digest(value.data(),value.size());
                if(value.size()>kInlineBytes){std::array<unsigned char,kValueBytes> slot{};
                    std::copy(value.begin(),value.end(),slot.begin());node.value_offset=Append(slot.data(),slot.size());}
                else std::copy(value.begin(),value.end(),node.inline_value.begin());
                root_=Save(node,{});++rows_;sequence_key_=key;if(error)error->clear();return true;
            }
            if(sequential_) {
                if(overwrite||sequential_sealed_||(!sequence_key_.empty()&&key<=sequence_key_))throw Failure("sequential capture mutation/order invalid");
                Node node;node.key=key;node.left=root_;node.value_size=value.size();node.value_hash=Digest(value.data(),value.size());
                std::array<unsigned char,kValueBytes> slot{};std::copy(value.begin(),value.end(),slot.begin());
                node.value_offset=Append(slot.data(),slot.size());root_=Save(node,{});++rows_;sequence_key_=key;return true;
            }
            bool inserted=false;
            root_=Insert(root_,key,value,overwrite,&inserted);
            if(inserted)++rows_;
            if(error)error->clear();
            return true;
        }catch(const std::exception& e){return Fail(error,e.what());}
    }
    bool Visit(const Visitor& visitor,std::string* error) {
        try {
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
            if(probe_checkpoint_capture_&&probe_fault==6&&root_.offset){const unsigned char altered=1;
                if(::pwrite(fd_,&altered,1,static_cast<off_t>(root_.offset+500))!=1)throw Failure("checkpoint test corruption write failed");}
#endif
            Check();if(ordered_||build_||(sequential_&&!sequential_sealed_)||!visitor)throw Failure("history index visitor missing/unsealed build");
            struct VisitGuard { bool& flag; ~VisitGuard(){flag=false;} } guard{visiting_};
            if(visiting_)throw Failure("history recursive visit");
            visiting_=true;
            if(sequential_)return WalkSequence(visitor,error);
            std::uint64_t seen=0;
            if(!Walk(root_,{}, {},0,visitor,&seen,error))return false;
            if(seen!=rows_)throw Failure("history index traversal count mismatch");
            if(error)error->clear();
            return true;
        }catch(const std::exception& e){return Fail(error,e.what());}
    }
    // 인증된 반개구간이며 방문한 경계 node가 생략된 하위 tree의 범위 밖 위치를 증명한다.
    // 호출자는 독립적으로 관리하는 namespace 전체 범위 개수를 유지한다.
    bool VisitRange(const std::string& begin,const std::string& end,const Visitor& visitor,std::string* error) {
        try {
            Check();Key(begin);Key(end);if(ordered_||sequential_||build_||begin>=end||!visitor||visiting_)throw Failure("history range invalid");
            struct Guard {bool& flag;~Guard(){flag=false;}} guard{visiting_};visiting_=true;
            if(!WalkRange(root_,{}, {},0,begin,end,visitor,error))return false;
            Check();if(error)error->clear();return true;
        }catch(const std::exception& e){return Fail(error,e.what());}
    }
    bool Healthy(std::string* error) {
        try{Check();if(ordered_||build_||(sequential_&&!sequential_sealed_))throw Failure("history health before build seal");if(root_.offset)(void)Read(root_);return true;}
        catch(const std::exception& e){return Fail(error,e.what());}
    }
    std::uint64_t row_count() const noexcept {return rows_;}
    Usage usage()const{if(checkpoint_cut_){const auto u=checkpoint_usage();return {rows_,u.logical_bytes,reads_,writes_,0,u.allocated_bytes};}struct stat st{};const bool valid=fd_>=0&&!fstat(fd_,&st);return {rows_,size_,reads_,writes_,build_?sizeof(BuildBuffer):(ordered_append_?sizeof(OrderedAppendBuffer):0),valid?static_cast<std::uint64_t>(st.st_blocks)*512:0};}
    const std::string& owned_name()const{return name_;}
    const std::shared_ptr<RecordingScratchResidency>& resources()const{return resources_;}
    bool Close(std::string* error) {
        ordered_append_.reset(); // 실패한 미게시 tail은 버리고 RAM 예약을 반환한다.
        build_.reset();build_reservation_={}; // unpublished private build is discarded on failure, never flushed into authority
        bool ok=true;
        if(checkpoint_file_){
            if(checkpoint_cut_){
                {std::lock_guard lock(checkpoint_file_->mutex);checkpoint_file_->cuts.erase(checkpoint_cut_.get());}
                ok=checkpoint_cut_->preimages->Close(error);checkpoint_cut_.reset();
            }
            fd_=-1;
            if(!checkpoint_file_->Release())ok=false;
            checkpoint_file_.reset();
        }
        if(fd_>=0) {
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING) && defined(RECORDING_HISTORY_OWNER_DIAGNOSTIC)
            if(probe_owner_event)probe_owner_event("closing",this,fd_,nullptr,__FILE__,__LINE__,__func__);
#endif
            if(!anonymous_) {
                struct stat actual{},opened{};
                if(directory_fd_>=0&&!fstat(fd_,&opened)&&
                   !fstatat(directory_fd_,name_.c_str(),&actual,AT_SYMLINK_NOFOLLOW)&&
                   actual.st_dev==opened.st_dev&&actual.st_ino==opened.st_ino&&
                   S_ISREG(actual.st_mode)&&actual.st_uid==getuid()&&actual.st_nlink==1) {
                    if(unlinkat(directory_fd_,name_.c_str(),0)){ok=false;reservation_.PreserveDisk();}
                }else {ok=false;reservation_.PreserveDisk();}
            }
            // close의 EINTR은 descriptor를 이미 해제했을 수 있으므로 해당 번호로 재시도하지 않는다.
            const int fd=fd_;fd_=-1;const int closed=close(fd);
            if(closed){ok=false;reservation_.PreserveDisk();reservation_.PreserveFd();}
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING) && defined(RECORDING_HISTORY_OWNER_DIAGNOSTIC)
            if(probe_owner_event)probe_owner_event(closed?"close-error":"closed",this,fd,nullptr,__FILE__,__LINE__,__func__);
#endif
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
            if(probe_fault==4)ok=false; // descriptor was released; report uncertainty, never retry its number
#endif
        }
        if(directory_fd_>=0){const int fd=directory_fd_;directory_fd_=-1;if(close(fd)){ok=false;reservation_.PreserveFd();}}
        std::string{}.swap(sequence_key_);std::string{}.swap(name_);
        reservation_={};
        poisoned_=true;
        if(!ok)close_failed_=true;
        if(close_failed_&&error)*error="history scratch cleanup ownership/unlink/close failure";
        if(!close_failed_&&error)error->clear();
        return !close_failed_;
    }
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
    int ProbeFd()const{return fd_;}
    void ProbeCheckpointCapture(){probe_checkpoint_capture_=true;}
    int ProbeCheckpointCopyFd()const{return checkpoint_cut_?checkpoint_cut_->preimages->fd_:-1;}
#if defined(RECORDING_HISTORY_OWNER_DIAGNOSTIC)
    // 임시 Native 진단만: 관측 callback은 noexcept이며 객체를 소유/변경하지 않는다.
    inline static void (*probe_owner_event)(const char*,const RecordingHistoryIndex*,int,
        const RecordingHistoryIndex*,const char*,unsigned,const char*) noexcept=nullptr;
#endif
    inline static thread_local int probe_fault=0;
#endif
#if defined(RECORDING_SEARCH_TESTING) && !defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
    int ProbeFd()const{return fd_;}
#endif
private:
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
    bool probe_checkpoint_capture_=false;
#endif
    static constexpr std::size_t kWorkingBytes=kDepth*(4*kNodeBytes+4*kKeyBytes)+kValueBytes+kKeyBytes;
    std::shared_ptr<RecordingScratchResidency> resources_;
    RecordingScratchResidency::Reservation reservation_,build_reservation_;
    using Hash=std::array<unsigned char,32>;
    struct Ref {std::uint64_t offset{0};Hash hash{};};
    struct BuildEntry {std::uint64_t offset{0},use{0};Hash original{},current{};std::array<unsigned char,kNodeBytes> bytes{};bool dirty{false};};
    struct BuildBuffer {std::array<BuildEntry,256> entries{};std::uint64_t clock{0};};
    static_assert(sizeof(BuildBuffer)<=160*1024,"bounded checkpoint node writer");
    std::unique_ptr<BuildBuffer> build_;
    struct OrderedAppendBuffer {
        RecordingScratchResidency::Reservation reservation;
        std::array<unsigned char,32*1024> bytes;
        std::size_t used{0};
    };
    std::unique_ptr<OrderedAppendBuffer> ordered_append_;
    void FlushOrderedAppend() {
        if(!ordered_append_ || !ordered_append_->used)return;
        WriteBytes(size_,ordered_append_->bytes.data(),ordered_append_->used);
        size_+=ordered_append_->used;
        ordered_append_->used=0;
    }
    bool ordered_=false,sequential_=false,sequential_sealed_=false;std::string sequence_key_;
    void Flush(BuildEntry& entry) {
        if(!entry.offset)return;
        std::array<unsigned char,kNodeBytes> actual{};ReadBytes(entry.offset,actual.data(),actual.size());
        if(Digest(actual.data(),actual.size())!=entry.original)throw Failure("history buffered original node changed");
        if(entry.dirty)WriteBytes(entry.offset,entry.bytes.data(),entry.bytes.size());
        entry={};
    }
    BuildEntry& Buffered(const Ref& ref) {
        const auto first=((ref.offset/kNodeBytes)%64)*4;auto* selected=&build_->entries[first];
        for(std::size_t i=first;i<first+4;++i){auto& entry=build_->entries[i];
            if(entry.offset==ref.offset){entry.use=++build_->clock;return entry;}
            if(!entry.offset||entry.use<selected->use)selected=&entry;
        }
        Flush(*selected);ReadBytes(ref.offset,selected->bytes.data(),selected->bytes.size());
        selected->original=Digest(selected->bytes.data(),selected->bytes.size());selected->current=selected->original;
        if(selected->original!=ref.hash)throw Failure("history buffered node hash mismatch");
        selected->offset=ref.offset;selected->use=++build_->clock;return *selected;
    }
    struct Node {Ref left,right;std::uint64_t value_offset{0},value_size{0},height{1};Hash value_hash{};std::string key;std::array<unsigned char,kInlineBytes> inline_value{};};
    struct Failure:std::runtime_error{using std::runtime_error::runtime_error;};
    int fd_{-1},directory_fd_{-1};pid_t pid_{0};struct stat binding_{};std::string name_;
    std::uint64_t budget_{0},size_{0},rows_{0},reads_{0},writes_{0};Ref root_;bool poisoned_{true},anonymous_{false},visiting_{false},close_failed_{false};
    static Hash Digest(const void* data,std::size_t bytes) {
        latency::CaptureSubcost cost(latency::HistoryAuth);
        Hash hash{};unsigned count=0;
#if defined(OPENSSL_VERSION_MAJOR) && OPENSSL_VERSION_MAJOR >= 3
        if (auto* batch = DigestBatch::active_) {
            if (EVP_DigestInit_ex(batch->context_, batch->method_, nullptr) != 1 ||
                EVP_DigestUpdate(batch->context_, data, bytes) != 1 ||
                EVP_DigestFinal_ex(batch->context_, hash.data(), &count) != 1 || count != hash.size())
                throw Failure("history index hash failure");
            return hash;
        }
#endif
        if(EVP_Digest(data,bytes,hash.data(),&count,EVP_sha256(),nullptr)!=1||count!=hash.size())
            throw Failure("history index hash failure");
        return hash;
    }
    static void Key(const std::string& key){if(key.empty()||key.size()>kKeyBytes)throw Failure("history index key admission");}
    static void Order(const std::string& key,const std::string& lower,const std::string& upper) {
        if((!lower.empty()&&key<=lower)||(!upper.empty()&&key>=upper))throw Failure("history index order invalid");
    }
    bool Fail(std::string* error,const std::string& message){poisoned_=true;if(error)*error=message;return false;}
    void Check()const {
        struct stat state{};
        if(poisoned_||fd_<0||pid_!=getpid()||fstat(fd_,&state)||state.st_dev!=binding_.st_dev||
           state.st_ino!=binding_.st_ino||state.st_nlink!=0||state.st_size<0||(checkpoint_cut_?static_cast<std::uint64_t>(state.st_size)<size_:static_cast<std::uint64_t>(state.st_size)!=size_))
            throw Failure("history index unavailable/binding changed");
    }
    static void Set(unsigned char* p,std::uint64_t value){for(unsigned i=0;i<8;++i){p[i]=value&255;value>>=8;}}
    static std::uint64_t Number(const unsigned char* p){std::uint64_t n=0;for(unsigned i=0;i<8;++i)n|=std::uint64_t(p[i])<<(8*i);return n;}
    void ReadBytes(std::uint64_t offset,void* bytes,std::size_t count)const {
        latency::CaptureSubcost cost(latency::HistoryRead);
        if(offset>size_||count>size_-offset)throw Failure("history index read bounds");
        auto* p=static_cast<unsigned char*>(bytes);
        if(checkpoint_cut_){
            std::lock_guard lock(checkpoint_file_->mutex);
            for(std::size_t done=0;done<count;){
                const auto position=offset+done,page=position/kCheckpointPage,within=position%kCheckpointPage;
                const auto length=static_cast<std::size_t>(std::min<std::uint64_t>(count-done,kCheckpointPage-within));
                const auto saved=checkpoint_cut_->offsets.at(page);
                if(saved!=UINT64_MAX){checkpoint_cut_->preimages->Check();checkpoint_cut_->preimages->ReadBytes(saved+within,p+done,length);}
                else ReadExact(fd_,position,p+done,length);
                done+=length;
            }
            return;
        }
        for(std::size_t done=0;done<count;){const auto n=pread(fd_,p+done,count-done,static_cast<off_t>(offset+done));
            if(n<0&&errno==EINTR)continue;
            if(n<=0)throw Failure("history index short read");
            done+=static_cast<std::size_t>(n);}
    }
    static void ReadExact(int fd,std::uint64_t offset,void* bytes,std::size_t count) {
        auto* p=static_cast<unsigned char*>(bytes);
        for(std::size_t done=0;done<count;){const auto n=pread(fd,p+done,count-done,static_cast<off_t>(offset+done));
            if(n<0&&errno==EINTR)continue;
            if(n<=0)throw Failure("checkpoint original short read");
            done+=static_cast<std::size_t>(n);}
    }
    void WriteBytes(std::uint64_t offset,const void* bytes,std::size_t count) {
        if(checkpoint_cut_)throw Failure("checkpoint cut is immutable");
        if(offset>budget_||count>budget_-offset)throw Failure("history index disk admission");
        std::unique_lock<std::mutex> cut_lock;
        if(checkpoint_file_){
            cut_lock=std::unique_lock<std::mutex>(checkpoint_file_->mutex);
            for(const auto& item:checkpoint_file_->cuts)if(auto cut=item.second.lock()){
                if(!count||offset>=cut->bytes)continue;
                const auto end=std::min<std::uint64_t>(offset+count,cut->bytes);
                for(auto page=offset/kCheckpointPage;page<=(end-1)/kCheckpointPage;++page){
                    if(cut->offsets.at(page)!=UINT64_MAX)continue;
                    std::array<unsigned char,kCheckpointPage> original{};
                    const auto position=page*kCheckpointPage;
                    ReadExact(fd_,position,original.data(),static_cast<std::size_t>(std::min<std::uint64_t>(kCheckpointPage,cut->bytes-position)));
                    const auto saved=cut->preimages->Append(original.data(),original.size());
                    cut->offsets[page]=saved;++cut->copied;
                }
            }
        }
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
        if(probe_fault==3){if(count)::pwrite(fd_,bytes,1,static_cast<off_t>(offset));throw Failure("injected partial write failure");}
#endif
        const auto* p=static_cast<const unsigned char*>(bytes);
        for(std::size_t done=0;done<count;){const auto n=pwrite(fd_,p+done,count-done,static_cast<off_t>(offset+done));
            if(n<0&&errno==EINTR)continue;
            if(n<=0)throw Failure("history index short write");
            done+=static_cast<std::size_t>(n);}
    }
    std::uint64_t Append(const void* bytes,std::size_t count){
        if(ordered_append_){
            auto& tail=*ordered_append_;
            // size_는 실제 FD 길이다. 미기록 tail을 포함해 예산을 쓰기 전에 확인한다.
            const auto offset=size_+tail.used;
            if(offset>budget_||count>budget_-offset)throw Failure("history index disk admission");
            if(count>tail.bytes.size())throw Failure("ordered append exceeds buffer");
            if(count>tail.bytes.size()-tail.used)FlushOrderedAppend();
            std::memcpy(tail.bytes.data()+tail.used,bytes,count);
            tail.used+=count;
            return offset;
        }
        const auto offset=size_;WriteBytes(offset,bytes,count);size_+=count;return offset;
    }
    Node Read(const Ref& ref) {
        if(!ref.offset||ref.offset<kNodeBytes)throw Failure("history index node offset");
        std::array<unsigned char,kNodeBytes> bytes{};
        if(build_){const auto& entry=Buffered(ref);if(entry.current!=ref.hash)throw Failure("history buffered node hash mismatch");bytes=entry.bytes;}
        else {ReadBytes(ref.offset,bytes.data(),bytes.size());if(Digest(bytes.data(),bytes.size())!=ref.hash)throw Failure("history index node hash mismatch");}
        ++reads_;if(latency::HolderEnabled())++latency::history_node_reads;
        Node n;n.left.offset=Number(bytes.data());n.right.offset=Number(bytes.data()+8);
        n.value_offset=Number(bytes.data()+16);n.value_size=Number(bytes.data()+24);n.height=Number(bytes.data()+32);
        const auto key_size=Number(bytes.data()+40);
        if(!key_size||key_size>kKeyBytes||!n.height||n.height>kDepth||n.value_size>kValueBytes||
           (n.value_offset?(n.value_offset<kNodeBytes||n.value_offset>size_||n.value_size>size_-n.value_offset):n.value_size>kInlineBytes))
            throw Failure("history index node fields");
        std::copy_n(bytes.data()+48,32,n.left.hash.begin());std::copy_n(bytes.data()+80,32,n.right.hash.begin());
        std::copy_n(bytes.data()+112,32,n.value_hash.begin());
        if((!n.left.offset&&n.left.hash!=Hash{})||(!n.right.offset&&n.right.hash!=Hash{}))throw Failure("history index null proof");
        n.key.assign(reinterpret_cast<const char*>(bytes.data()+144),static_cast<std::size_t>(key_size));
        if(!n.value_offset)std::copy_n(bytes.data()+144+kKeyBytes,kInlineBytes,n.inline_value.begin());
        return n;
    }
    Ref Save(const Node& n,Ref prior) {
        auto offset=prior.offset;
        std::array<unsigned char,kNodeBytes> bytes{};
        Set(bytes.data(),n.left.offset);Set(bytes.data()+8,n.right.offset);Set(bytes.data()+16,n.value_offset);
        Set(bytes.data()+24,n.value_size);Set(bytes.data()+32,n.height);Set(bytes.data()+40,n.key.size());
        std::copy(n.left.hash.begin(),n.left.hash.end(),bytes.data()+48);std::copy(n.right.hash.begin(),n.right.hash.end(),bytes.data()+80);
        std::copy(n.value_hash.begin(),n.value_hash.end(),bytes.data()+112);std::copy(n.key.begin(),n.key.end(),bytes.data()+144);
        if(!n.value_offset)std::copy(n.inline_value.begin(),n.inline_value.end(),bytes.data()+144+kKeyBytes);
        const auto hash=Digest(bytes.data(),bytes.size());
        if(offset){
            if(build_){auto& entry=Buffered(prior);if(entry.current!=prior.hash)throw Failure("history buffered write predecessor mismatch");entry.bytes=bytes;entry.current=hash;entry.dirty=true;}
            else WriteBytes(offset,bytes.data(),bytes.size());
        }else offset=Append(bytes.data(),bytes.size());
        ++writes_;return {offset,hash};
    }
    std::string Value(const Node& n)const {
        std::string value(static_cast<std::size_t>(n.value_size),'\0');
        if(n.value_offset)ReadBytes(n.value_offset,value.data(),value.size());
        else std::copy_n(n.inline_value.begin(),value.size(),value.begin());
        if(Digest(value.data(),value.size())!=n.value_hash)throw Failure("history index value hash mismatch");
        return value;
    }
    std::uint64_t Height(const Ref& ref){return ref.offset?Read(ref).height:0;}
    void Height(Node* node){node->height=1+std::max(Height(node->left),Height(node->right));}
    Ref Left(Node x,Ref prior) {
        auto y=Read(x.right);const auto next=x.right;x.right=y.left;Height(&x);y.left=Save(x,prior);Height(&y);return Save(y,next);
    }
    Ref Right(Node y,Ref prior) {
        auto x=Read(y.left);const auto next=y.left;y.left=x.right;Height(&y);x.right=Save(y,prior);Height(&x);return Save(x,next);
    }
    Ref Rebalance(Node& n,Ref ref) {
        const auto left_height=Height(n.left),right_height=Height(n.right);n.height=1+std::max(left_height,right_height);
        const auto balance=static_cast<int>(left_height)-static_cast<int>(right_height);
        if(balance>1){auto child=Read(n.left);if(Height(child.left)<Height(child.right))n.left=Left(child,n.left);return Right(n,ref);}
        if(balance< -1){auto child=Read(n.right);if(Height(child.right)<Height(child.left))n.right=Right(child,n.right);return Left(n,ref);}
        return Save(n,ref);
    }
    // HTTP 호출자가 native worker stack 대부분을 이미 점유할 수 있다. tree 깊이마다
    // C++ frame을 만들지 않고 조상 정보를 기존에 허용된 작업 공간에 보관한다.
    // 이 연산만 경로를 소유하며 reader나 cache는 보유하지 않는다.
    Ref Insert(Ref ref,const std::string& key,const std::string& value,bool overwrite,bool* inserted) {
        struct Frame {Node node;Ref ref;bool left{false};};
        using Path=std::array<Frame,kDepth>;
        static_assert(sizeof(Path)+kDepth*kKeyBytes+8*kNodeBytes+kValueBytes<kWorkingBytes,
                      "insertion path and bounded scratch fit existing work admission");
        auto path=std::make_unique<Path>();
        std::size_t depth=0;
        std::string lower,upper;
        Node n;
        for(;;) {
            if(depth>=kDepth)throw Failure("history index depth admission");
            if(ref.offset){n=Read(ref);Order(n.key,lower,upper);}
            else {if(rows_>=(budget_-kNodeBytes)/(kNodeBytes+kValueBytes))throw Failure("history index row budget");n=Node{};n.key=key;*inserted=true;}
            if(key==n.key)break;
            const bool left=key<n.key;
            auto& frame=(*path)[depth++];frame.ref=ref;frame.left=left;
            if(left){upper=n.key;ref=n.left;}else{lower=n.key;ref=n.right;}
            frame.node=std::move(n);
        }
        if(ref.offset&&!overwrite)throw Failure("history index duplicate key");
        // 기존 inline·고정 slot 표현과 쓰기 순서를 유지한다.
        if(!n.value_offset&&value.size()>kInlineBytes){std::array<unsigned char,kValueBytes> slot{};n.value_offset=Append(slot.data(),slot.size());}
        if(n.value_offset)WriteBytes(n.value_offset,value.data(),value.size());
        else {n.inline_value.fill(0);std::copy(value.begin(),value.end(),n.inline_value.begin());}
        n.value_size=value.size();n.value_hash=Digest(value.data(),value.size());
        auto result=Rebalance(n,ref);
        while(depth) {
            auto& frame=(*path)[--depth];
            if(frame.left)frame.node.left=result;else frame.node.right=result;
            result=Rebalance(frame.node,frame.ref);
        }
        return result;
    }
    Ref BalanceOrdered() {
        // 역순 chain을 인증하며 기존 node slot을 재사용한다. 재귀/증가하는 cache는 없다.
        struct Result {Ref ref;std::uint64_t height{0};};
        struct Frame {std::uint64_t count{0};unsigned stage{0};Ref prior;Node node;Result right;};
        using Path=std::array<Frame,kDepth>;
        static_assert(sizeof(Path)+8*kNodeBytes+2*kValueBytes+4*kKeyBytes<kWorkingBytes,
                      "ordered build path fits existing work reservation");
        auto path=std::make_unique<Path>();std::size_t depth=1;(*path)[0].count=rows_;
        Ref cursor=root_;Result result;std::string previous;std::uint64_t seen=0;
        while(depth){auto& frame=(*path)[depth-1];
            if(!frame.count){result={};--depth;continue;}
            if(frame.stage==0){frame.stage=1;
                if(depth>=kDepth)throw Failure("ordered build depth");
                (*path)[depth++]={frame.count/2,0,{},{},{}};continue;
            }
            if(frame.stage==1){frame.right=result;frame.prior=cursor;frame.node=Read(cursor);
                if(frame.node.right.offset||frame.node.height!=1||
                   (seen?frame.node.key>=previous:frame.node.key!=sequence_key_))
                    throw Failure("ordered build chain/order mismatch");
                (void)Value(frame.node);previous=frame.node.key;++seen;cursor=frame.node.left;
                frame.stage=2;
                if(depth>=kDepth)throw Failure("ordered build depth");
                (*path)[depth++]={frame.count-1-frame.count/2,0,{},{},{}};continue;
            }
            frame.node.left=result.ref;frame.node.right=frame.right.ref;
            frame.node.height=1+std::max(result.height,frame.right.height);
            result={Save(frame.node,frame.prior),frame.node.height};--depth;
        }
        if(cursor.offset||cursor.hash!=Hash{}||seen!=rows_)throw Failure("ordered build count mismatch");
        Check();return result.ref;
    }
    bool WalkSequence(const Visitor& visitor,std::string* error) {
        if(size_!=BytesForRows(rows_))throw Failure("sequential capture size/count mismatch");
        #if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
        if(probe_fault==6&&rows_) {const unsigned char altered=1;
            if(::pwrite(fd_,&altered,1,static_cast<off_t>(kNodeBytes+(rows_-1)*(kValueBytes+kNodeBytes)+kValueBytes+500))!=1)
                throw Failure("sequential test corruption write failed");}
#endif
        Ref prior;std::string key;
        for(std::uint64_t i=0;i<rows_;++i) {
            const auto start=kNodeBytes+i*(kValueBytes+kNodeBytes);std::array<unsigned char,kNodeBytes> bytes{};
            ReadBytes(start+kValueBytes,bytes.data(),bytes.size());const Ref ref{start+kValueBytes,Digest(bytes.data(),bytes.size())};
            const auto node=Read(ref);
            if(node.left.offset!=prior.offset||node.left.hash!=prior.hash||node.right.offset||node.right.hash!=Hash{}||
               node.height!=1||node.value_offset!=start||(!key.empty()&&node.key<=key))throw Failure("sequential capture chain/order mismatch");
            const auto value=Value(node);if(!visitor(node.key,value,error))return false;prior=ref;key=node.key;
        }
        // 소비자는 이 마지막 process root 검사 성공 전까지 비공개 상태를 유지한다.
        if(prior.offset!=root_.offset||prior.hash!=root_.hash||key!=sequence_key_)throw Failure("sequential capture root mismatch");
        Check();if(error)error->clear();return true;
    }
    bool WalkRange(Ref ref,const std::string& lower,const std::string& upper,std::size_t depth,
                   const std::string& begin,const std::string& end,const Visitor& visitor,std::string* error) {
        if(!ref.offset)return true;
        if(depth>=kDepth)throw Failure("history range depth");
        const auto node=Read(ref);Order(node.key,lower,upper);
        if(node.key>begin&&!WalkRange(node.left,lower,node.key,depth+1,begin,end,visitor,error))return false;
        if(node.key>=begin&&node.key<end){const auto value=Value(node);if(!visitor(node.key,value,error))return false;}
        return node.key>=end||WalkRange(node.right,node.key,upper,depth+1,begin,end,visitor,error);
    }
    bool Walk(Ref ref,const std::string& lower,const std::string& upper,std::size_t depth,const Visitor& visitor,
              std::uint64_t* seen,std::string* error) {
        if(!ref.offset)return true;
        if(depth>=kDepth)throw Failure("history index traversal depth");
        auto node=Read(ref);Order(node.key,lower,upper);
        if(!Walk(node.left,lower,node.key,depth+1,visitor,seen,error))return false;
        { const auto value=Value(node);if(!visitor(node.key,value,error))return false; }
        ++*seen;
        return Walk(node.right,node.key,upper,depth+1,visitor,seen,error);
    }
};
} // namespace recording
#endif
