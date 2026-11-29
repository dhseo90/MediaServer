// 파일 용도: 저장 snapshot 후보를 현재 원본 sample/실제 decoded RGB에 결합한다.
#include "recording/recording_visual_source.h"
#include "recording/visual_frame_decoder.h"
#include "analysis/event_snapshot_proof.h"
#include "domain/strict_json.h"
#include <algorithm>
#include <cctype>
#include <cmath>
#include <fcntl.h>
#if MEDIA_SERVER_USE_OPENSSL
#include <openssl/evp.h>
#endif
#include <set>
#include <sys/stat.h>
#include <unistd.h>
namespace recording {
namespace {
bool Fail(std::string* e,const char* s){if(e)*e=s;return false;}
struct Fd {int value{-1};explicit Fd(int n=-1):value(n){}~Fd(){if(value>=0)::close(value);}Fd(const Fd&)=delete;Fd& operator=(const Fd&)=delete;};
std::string Token(const std::string& value){std::string out;for(unsigned char c:value)out+=(std::isalnum(c)||c=='-'||c=='_')?char(c):'_';return out.empty()?"event":out;}
int Directory(const std::string& name){
    if(name.empty()||name.find('\0')!=std::string::npos)return -1;
    std::filesystem::path p(name);for(const auto& part:p)if(part=="..")return -1;
    std::error_code ec;p=std::filesystem::absolute(p,ec).lexically_normal();if(ec)return -1;
#ifdef __APPLE__
    const auto s=p.string();if(s=="/tmp"||s.rfind("/tmp/",0)==0||s=="/var"||s.rfind("/var/",0)==0)p="/private"+s;
#endif
    int fd=::open("/",O_RDONLY|O_DIRECTORY|O_CLOEXEC);if(fd<0)return -1;
    for(const auto& part:p.relative_path()){if(part.empty()||part==".")continue;int next=::openat(fd,part.c_str(),O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);::close(fd);fd=next;if(fd<0)return -1;}
    struct stat st{};if(::fstat(fd,&st)||st.st_uid!=::geteuid()||(st.st_mode&0022)){::close(fd);return -1;}return fd;
}
template<class Consume>
bool ReadChecked(int fd,std::size_t cap,std::size_t& size,Consume consume){
    struct stat a{},b{};if(fd<0||::fstat(fd,&a)||!S_ISREG(a.st_mode)||a.st_size<=0||std::uint64_t(a.st_size)>cap||a.st_uid!=::geteuid()||(a.st_mode&0022)||a.st_nlink!=1)return false;
    std::array<unsigned char,16384> block;
    std::size_t offset=0;
    while(offset<std::size_t(a.st_size)){
        const auto count=std::min(block.size(),std::size_t(a.st_size)-offset);
        const auto n=::pread(fd,block.data(),count,off_t(offset));
        if(n<0&&errno==EINTR)continue;
        if(n<=0||!consume(block.data(),std::size_t(n)))return false;
        offset+=std::size_t(n);
    }
    if(::fstat(fd,&b)||a.st_size!=b.st_size||a.st_ino!=b.st_ino||a.st_dev!=b.st_dev)return false;
#ifdef __APPLE__
    if(a.st_mtimespec.tv_sec!=b.st_mtimespec.tv_sec||a.st_mtimespec.tv_nsec!=b.st_mtimespec.tv_nsec||a.st_ctimespec.tv_sec!=b.st_ctimespec.tv_sec||a.st_ctimespec.tv_nsec!=b.st_ctimespec.tv_nsec)return false;
#else
    if(a.st_mtim.tv_sec!=b.st_mtim.tv_sec||a.st_mtim.tv_nsec!=b.st_mtim.tv_nsec||a.st_ctim.tv_sec!=b.st_ctim.tv_sec||a.st_ctim.tv_nsec!=b.st_ctim.tv_nsec)return false;
#endif
    size=offset;return true;
}
struct Snapshot {
    analysis::EventSnapshotProof proof;std::string source,id;std::size_t image_size{};
    Fd image_fd;
};
bool Read(const std::string& root,const std::string& event,const std::string& channel,Snapshot* out,std::string* error=nullptr,const std::function<bool()>& cancelled={}){
    if(event.empty()||event.size()>1024||channel.empty()||channel.size()>1024)return Fail(error,"visual-snapshot-invalid-reference");
    Fd dir(Directory(root));if(dir.value<0)return Fail(error,"visual-snapshot-read-failed");
    const auto base=Token(event)+".snapshot";Fd manifest(::openat(dir.value,(base+".json").c_str(),O_RDONLY|O_NONBLOCK|O_NOFOLLOW|O_CLOEXEC));
    if(manifest.value<0)return Fail(error,errno==ENOENT?"visual-snapshot-unsupported":"visual-snapshot-read-failed");
    std::vector<unsigned char> bytes;std::size_t manifest_size{};
    if(!ReadChecked(manifest.value,65536,manifest_size,[&](const auto* data,std::size_t n){bytes.insert(bytes.end(),data,data+n);return true;}))return Fail(error,"visual-snapshot-read-failed");
    ingress::StrictJsonObjectDocument d;std::string parse_error;
    if(!ingress::ParseStrictJsonObjectDocument(std::string(bytes.begin(),bytes.end()),&d,&parse_error))return Fail(error,"visual-snapshot-invalid-proof");
    auto s=[&](const char* key){return ingress::StrictJsonStringField(d,key).value_or("");};
    if(s("schema")!="media-server.va.event-snapshot-hook.v1"||s("eventId")!=event||s("channelId")!=channel)
        return Fail(error,"visual-snapshot-invalid-proof");
    // 명시적인 구형 marker와 증명 없는 기록만 미지원이다. 손상된 증명을 같은 상태로 숨기지 않는다.
    const auto recorded=ingress::StrictJsonBoolField(d,"recorded");
    if(s("captureStatus")=="manifest-only"&&recorded==std::optional<bool>(false))return Fail(error,"visual-snapshot-unsupported");
    if(s("captureStatus")!="recorded"||recorded!=std::optional<bool>(true))return Fail(error,"visual-snapshot-invalid-proof");
    const auto* proof_field=d.Find("originalFrameProof");
    if(!proof_field||proof_field->type==ingress::StrictJsonType::Null)return Fail(error,"visual-snapshot-unsupported");
    const auto proof=ingress::StrictJsonObjectField(d,"originalFrameProof");
    if(!proof||!analysis::ParseEventSnapshotProof(*proof,&out->proof))return Fail(error,"visual-snapshot-invalid-proof");
    if(s("contentType")!="image/jpeg")return Fail(error,"visual-snapshot-unsupported");
    out->source=s("streamId");if(!ValidateRecordingReferenceId(out->source,nullptr))return Fail(error,"visual-snapshot-invalid-proof");
    // manifest의 mediaPath는 실행 경로로 사용하지 않는다. 고정 basename과 trusted root의 FD만 연다.
    out->image_fd.value=::openat(dir.value,(base+".jpg").c_str(),O_RDONLY|O_NONBLOCK|O_NOFOLLOW|O_CLOEXEC);
    // 운영 evidence cleanup은 manifest를 남기고 이미지만 삭제할 수 있다.
    if(out->image_fd.value<0&&errno==ENOENT)return Fail(error,"visual-snapshot-unsupported");
#if MEDIA_SERVER_USE_OPENSSL
    std::unique_ptr<EVP_MD_CTX,decltype(&EVP_MD_CTX_free)> digest(EVP_MD_CTX_new(),EVP_MD_CTX_free);
    if(!digest || EVP_DigestInit_ex(digest.get(),EVP_sha256(),nullptr)!=1)
        return Fail(error,"visual-snapshot-integrity-failed");
    if(!ReadChecked(out->image_fd.value,16*1024*1024,out->image_size,[&](const auto* data,std::size_t n){
        return !(cancelled&&cancelled()) && EVP_DigestUpdate(digest.get(),data,n)==1;
    }))return Fail(error,"visual-snapshot-read-failed");
    std::array<unsigned char,32> hash{};unsigned length=0;
    if(EVP_DigestFinal_ex(digest.get(),hash.data(),&length)!=1 || length!=hash.size() ||
       out->proof.image_sha256.size()!=2*length)return Fail(error,"visual-snapshot-integrity-failed");
    constexpr char hex[]="0123456789abcdef";
    for(std::size_t i=0;i<hash.size();++i)
        if(out->proof.image_sha256[2*i]!=hex[hash[i]>>4] || out->proof.image_sha256[2*i+1]!=hex[hash[i]&15])
            return Fail(error,"visual-snapshot-integrity-failed");
#else
    return Fail(error,"visual-snapshot-integrity-failed");
#endif
    // 전체 manifest hash로 event/channel/source와 proof 변경 모두 cache 재사용에서 분리한다.
    out->id="snapshot:"+analysis::SnapshotBytesSha256(bytes.data(),bytes.size());
    if(out->id.size()!=73)return Fail(error,"visual-snapshot-integrity-failed");
    if(error)error->clear();return true;
}
}
bool RecordingVisualSource::SnapshotDocument(const std::string& event,const std::string& channel,VisualSearchDocument* out,std::string* error)const{
    if(!out)return Fail(error,"visual-snapshot-invalid-reference");
    Snapshot snapshot;if(!Read(snapshots_,event,channel,&snapshot,error))return false;
    const auto& p=snapshot.proof.original;RecordingOriginalResult matches;
    if(!catalog_.ResolveOriginalSample(channel,snapshot.source,p.source_generation,p.generation_order,p.track_id,p.ordinal,p.pts_ns,&matches,error))
        return Fail(error,"visual-snapshot-source-failed");
    if(matches.exact.size()!=1||!matches.unknown.empty())return Fail(error,"visual-snapshot-unsupported");
    const auto& segment=matches.exact.front().segment;
    const auto binding=catalog_.FindSourceBinding(segment.segment_id);
    if(!binding)return Fail(error,catalog_.IsDeletedSegmentId(segment.segment_id)?"visual-snapshot-unsupported":"visual-snapshot-source-failed");
    if(!binding->file_evidence||segment.container!="mp4"||segment.video_codecs!=std::vector<std::string>{"h264"}||
        segment.size_bytes>512ULL*1024*1024)return Fail(error,"visual-snapshot-unsupported");
    if(!ValidateRecordingSourceBindingForSegment(*binding,segment,error))return Fail(error,"visual-snapshot-source-failed");
    const RecordingFileSampleEvidenceV1* sample=nullptr;unsigned count=0;
    for(const auto& s:binding->file_evidence->samples)if(s.ordinal==p.ordinal&&s.original_pts_ns==std::int64_t(p.pts_ns)&&s.native_pts>=binding->file_evidence->edit_media_time){sample=&s;++count;}
    if(count!=1)return Fail(error,"visual-snapshot-original-unavailable");
    VisualSearchDocument doc;doc.id=snapshot.id;doc.event_id=event;doc.channel_id=channel;doc.segment_id=segment.segment_id;
    doc.media_sha256=segment.checksum_sha256;doc.frame_sha256=sample->sample_sha256;doc.media_pts=std::int64_t(p.pts_ns);
    doc.utc_ns=SampleUtc(segment,doc.media_pts);*out=std::move(doc);if(error)error->clear();return true;
}
bool RecordingVisualSource::CollectSnapshots(const std::vector<VisualSnapshotEvent>& events,
    std::vector<VisualSearchDocument>* docs,std::map<std::string,VisualSourceCoverage>* coverage,std::string* error,
    const std::function<bool()>& cancelled,VisualBuildReservation* supplied)const{
    if(!docs||!coverage||events.size()>20000)return Fail(error,"visual-index-capacity");
    if(snapshots_.empty())return true;
    std::optional<VisualBuildReservation> local;
    if(!supplied)supplied=&local.emplace(VisualIndexLimits{},catalog_.SearchResidency());
    VisualRowAdmission admission(*supplied);
    for(const auto& row:*docs)if(!admission.Account(row))return Fail(error,"visual-index-capacity");
    // seen은 문자열을 복사하지 않고 불변 이벤트 목록의 키를 빌린다.
    auto seen_memory=supplied->Scratch(events.size()*(sizeof(std::pair<std::string_view,std::string_view>)+8*sizeof(void*)));
    std::size_t coverage_bytes=0;
    for(const auto& item:*coverage)coverage_bytes+=sizeof(item)+128+2*item.first.size();
    auto counts_memory=supplied->Scratch(coverage_bytes);
    auto prior_slots=supplied->Scratch(docs->capacity()*sizeof(VisualSearchDocument));
    std::vector<VisualSearchDocument> additions;std::map<std::string,VisualSourceCoverage> counts=*coverage;
    std::set<std::pair<std::string_view,std::string_view>> seen;
    for(const auto& event:events){if(cancelled&&cancelled())return Fail(error,"visual-cancelled");
        if(!counts.count(event.channel_id)||!seen.emplace(event.event_id,event.channel_id).second)continue;
        auto& c=counts[event.channel_id];++c.examined_snapshots;
        // 검증한 행 하나를 임시 보관한 뒤 후보에 전달한다.
        auto staging=supplied->Scratch(sizeof(VisualSearchDocument)+4*(event.event_id.size()+event.channel_id.size()+1024+2*64+73+6));
        VisualSearchDocument doc;std::string reason;
        if(!SnapshotDocument(event.event_id,event.channel_id,&doc,&reason)){
            if(reason!="visual-snapshot-unsupported")return Fail(error,reason.c_str());
            ++c.unsupported_snapshots;continue;
        }
        if(!SnapshotMatchesEvent(doc,event.stream_epoch_id,&reason)){
            if(!reason.empty())return Fail(error,reason.c_str());
            ++c.unsupported_snapshots;continue;
        }
        if(docs->size()+additions.size()>=20000)return Fail(error,"visual-index-capacity");
        if(!admission.Append(additions,std::move(doc)))return Fail(error,"visual-index-capacity");
        ++c.event_snapshots;
    }
    const auto required=docs->size()+additions.size();
    const auto capacity=required>docs->capacity()?std::max(required,2*docs->size()):docs->capacity();
    if(!admission.Slots(capacity))return Fail(error,"visual-index-capacity");
    if(capacity==docs->capacity())prior_slots={};
    auto relocation=supplied->Scratch(additions.capacity()*sizeof(VisualSearchDocument));
    docs->reserve(capacity);
    docs->insert(docs->end(),std::make_move_iterator(additions.begin()),std::make_move_iterator(additions.end()));
    *coverage=std::move(counts);if(error)error->clear();return true;
}
bool RecordingVisualSource::SnapshotMatchesEvent(const VisualSearchDocument& doc,const std::string& event_epoch,std::string* error)const{
    if(error)error->clear();
    if(event_epoch.empty()||doc.event_id.empty())return false;
    Snapshot current;if(!Read(snapshots_,doc.event_id,doc.channel_id,&current))return Fail(error,"visual-snapshot-read-failed");
    return current.id==doc.id&&current.proof.event_epoch==event_epoch;
}
bool RecordingVisualSource::PrepareSnapshotImage(const VisualSearchDocument& doc,PreparedImage* output,std::string* error,
    const std::function<bool()>& cancelled)const{
    SearchSeekTarget seek;std::unique_ptr<ResolvedRecordingMedia> media;
    if(!Resolve(doc,&seek,&media,error,cancelled))return false;
    Snapshot snapshot;if(!Read(snapshots_,doc.event_id,doc.channel_id,&snapshot,error,cancelled)||snapshot.id!=doc.id)return Fail(error,"visual-snapshot-changed");
    const long double ns=static_cast<long double>(seek.seconds)*1000000000;
    if(!std::isfinite(ns)||ns<0||ns>=std::ldexp(1.0L,63))return Fail(error,"visual-invalid-frame-reference");
    const auto owner=catalog_.SearchResidency();
    {
    SearchModelResidency::Reservation original_memory;
    VisualRgbFrame original;
    if(!DecodeVisualFrame(media->fd(),media->size_bytes(),std::llround(ns),&original,error,cancelled,5000,
        VisualDecodePolicy::Automatic,owner,&original_memory))return false;
    if(original.width!=snapshot.proof.width||original.height!=snapshot.proof.height||
        analysis::SnapshotBytesSha256(original.rgb.data(),original.rgb.size())!=snapshot.proof.rgb_sha256)return Fail(error,"visual-snapshot-pixels-mismatch");
    }
    if(!DecodeVisualFrame(snapshot.image_fd.value,snapshot.image_size,0,&output->frame_,error,cancelled,5000,
        VisualDecodePolicy::Automatic,owner,&output->rgb_memory_))return false;
    if(output->frame_.width!=snapshot.proof.width||output->frame_.height!=snapshot.proof.height)return Fail(error,"visual-snapshot-pixels-mismatch");
    if(cancelled&&cancelled())return Fail(error,"visual-cancelled");
    output->hold_=std::move(media);
    if(error)error->clear();return true;
}
}
