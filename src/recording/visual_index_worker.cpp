#include "recording/recording_shutdown_phase.h"
#include "recording/recording_operation_trace.h"
// 파일 용도: 준비 실패에서 이전 완성 색인을 보존하고 한 개 작업만 재개하는 worker.
#include "recording/visual_index_worker.h"
#include <algorithm>
#include <stdexcept>
#include <unordered_map>
#include <set>
#if MEDIA_SERVER_USE_OPENSSL
#include <openssl/rand.h>
#endif
namespace recording {
namespace {
std::int64_t NowMs(){return std::chrono::duration_cast<std::chrono::milliseconds>(
    std::chrono::system_clock::now().time_since_epoch()).count();}
std::string InstanceId(){
#if MEDIA_SERVER_USE_OPENSSL
    unsigned char bytes[16];if(RAND_bytes(bytes,sizeof(bytes))!=1)throw std::runtime_error("visual-worker-identity");
    constexpr char hex[]="0123456789abcdef";std::string id;
    for(auto c:bytes){id+=hex[c>>4];id+=hex[c&15];}return id;
#else
    throw std::runtime_error("visual-worker-identity-unavailable");
#endif
}
bool Same(const VisualSearchDocument& a,const VisualSearchDocument& b) {
    return a.id==b.id&&a.channel_id==b.channel_id&&a.segment_id==b.segment_id&&a.event_id==b.event_id&&
        a.media_sha256==b.media_sha256&&a.frame_sha256==b.frame_sha256&&a.media_pts==b.media_pts&&
        a.time_base_num==b.time_base_num&&a.time_base_den==b.time_base_den&&a.utc_ns==b.utc_ns;
}
bool Fail(std::string* error,const char* code){if(error)*error=code;return false;}
}
VisualIndexWorker::VisualIndexWorker(VisualIndexStore store,Source source,Encode encode,
    std::chrono::milliseconds interval,VisualIndexLimits limits)
    :VisualIndexWorker(std::move(store),std::move(source),EncodeFactory([encode]{return encode;}),interval,limits) {
    if(!encode)throw std::invalid_argument("visual-worker-invalid-config");
}
VisualIndexWorker::VisualIndexWorker(VisualIndexStore store,Source source,EncodeFactory encode_factory,
    std::chrono::milliseconds interval,VisualIndexLimits limits)
    :VisualIndexWorker(std::move(store),SourceWithCoverage([source](auto* docs,auto*,const auto& cancelled,auto* error){
        return source&&source(docs,cancelled,error);
    }),std::move(encode_factory),interval,limits) {
    if(!source)throw std::invalid_argument("visual-worker-invalid-config");
}
VisualIndexWorker::VisualIndexWorker(VisualIndexStore store,SourceWithCoverage source,EncodeFactory encode_factory,
    std::chrono::milliseconds interval,VisualIndexLimits limits)
    :VisualIndexWorker(std::move(store),BudgetedSource([source](auto* docs,auto* coverage,const auto& cancel,
        auto* error,VisualBuildReservation&){return source(docs,coverage,cancel,error);}),
        [encode_factory](VisualBuildReservation&){return encode_factory();},interval,limits,{}) {
    if(!source||!encode_factory)throw std::invalid_argument("visual-worker-invalid-config");
}
VisualIndexWorker::VisualIndexWorker(VisualIndexStore store,BudgetedSource source,BudgetedEncodeFactory encode_factory,
    std::chrono::milliseconds interval,VisualIndexLimits limits,std::shared_ptr<SearchModelResidency> preparation)
    :store_(std::move(store)),source_(std::move(source)),preparation_(std::move(preparation)),encode_factory_(std::move(encode_factory)),interval_(interval),limits_(limits),instance_id_(InstanceId()) {
    if(!source_||!encode_factory_||interval_.count()<=0||!limits_.max_documents||limits_.max_documents>20000||
        !limits_.max_bytes||limits_.max_bytes>96ULL*1024*1024)throw std::invalid_argument("visual-worker-invalid-config");
}
VisualIndexWorker::~VisualIndexWorker(){Stop();if(memory_diagnostic::Enabled()){auto& s=memory_diagnostic::Data();std::lock_guard lock(s.mutex);s.visualBytes=0;s.visualDocs=0;s.retiredBytes=0;s.visualReferences=0;s.retiredReferences=0;s.visualCapturedNs=memory_diagnostic::Now();}}
bool VisualIndexWorker::Start(){
    std::lock_guard lock(mutex_);if(worker_.joinable())return false;
    stopping_=false;requested_=true;status_.state="starting";status_.error.clear();
    worker_=std::thread(&VisualIndexWorker::Run,this);return true;
}
void VisualIndexWorker::Stop(){
    {std::lock_guard lock(mutex_);stopping_=true;changed_.notify_all();}
    if(worker_.joinable()){recording::ShutdownPhase phase(recording::ShutdownStage::VisualWorkerJoin);worker_.join();}
    std::lock_guard lock(mutex_);status_.state="stopped";
    if(status_.attempt_state=="running"){status_.attempt_state="cancelled";status_.attempt_finished_ms=NowMs();}
}
void VisualIndexWorker::ObserveMemory() const {
    if(!memory_diagnostic::Enabled())return;
    std::uint64_t generation=0,docs=0,bytes=0,retired_bytes=0,refs=0,retired_refs=0;
    {std::lock_guard lock(mutex_);generation=status_.generation;if(current_){docs=current_->documents().size();bytes=current_->logical_bytes();refs=current_.use_count();}
        // worker의 lock을 해제하기 전에 이 handle을 소멸시키며 진단 reader를 유지하지 않는다.
        if(const auto previous=retired_.lock()){retired_bytes=previous->logical_bytes();retired_refs=previous.use_count()-1;}}
    auto& s=memory_diagnostic::Data();std::lock_guard lock(s.mutex);s.visualGeneration=generation;s.visualDocs=docs;s.visualBytes=bytes;s.retiredBytes=retired_bytes;s.visualReferences=refs;s.retiredReferences=retired_refs;s.visualCapturedNs=memory_diagnostic::Now();
}
void VisualIndexWorker::RequestRebuild(){std::lock_guard lock(mutex_);requested_=true;changed_.notify_all();}
std::shared_ptr<const VisualSearchIndex> VisualIndexWorker::Snapshot()const{std::lock_guard lock(mutex_);return current_;}
VisualIndexWorkerStatus VisualIndexWorker::Status()const{std::lock_guard lock(mutex_);return status_;}
VisualIndexReadView VisualIndexWorker::ReadView()const{
    std::lock_guard lock(mutex_);return {current_,publication_,status_};
}
bool VisualIndexWorker::Rebuild(const Cancelled& cancelled,std::string* error){
    recording::latency::WorkScope holder_work_scope(recording::latency::Work::Index);
    latency::VisualPhase rebuild("index-rebuild");
    struct FailureTrace {
        std::string* error;const char* stage="begin";std::size_t row=0;bool succeeded=false;
        bool candidate_available=false;char channel[65]{},segment[65]{},media_hash[65]{};std::int64_t media_pts=0;std::int32_t num=0,den=0;
        const std::int64_t started_ns=std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();
        void Candidate(const VisualSearchDocument& doc){
            candidate_available=true;
            const auto copy=[](char* out,const std::string& value,bool numeric){
                const bool safe=value.size()<=64&&std::all_of(value.begin(),value.end(),[numeric](unsigned char c){return (c>='0'&&c<='9')||(!numeric&&((c>='a'&&c<='f')||c=='-'));});
                std::snprintf(out,65,"%s",safe?value.c_str():"redacted");
            };
            copy(channel,doc.channel_id,true);copy(segment,doc.segment_id,false);copy(media_hash,doc.media_sha256,false);
            media_pts=doc.media_pts;num=doc.time_base_num;den=doc.time_base_den;
        }
        ~FailureTrace(){if(succeeded||!latency::SubcostEnabled())return;
            static std::atomic<unsigned> count{0};if(count.fetch_add(1)>=16)return;
            const bool safe=error&&!error->empty()&&error->size()<=80&&
                std::all_of(error->begin(),error->end(),[](unsigned char c){return (c>='a'&&c<='z')||(c>='0'&&c<='9')||c=='-';});
            std::fprintf(stderr,"[R119-index-failure] stage=%s row=%zu code=%s\n",stage,row,safe?error->c_str():"unclassified");
            std::fprintf(stderr,"[R129-index-failure-binding] startNs=%lld finishNs=%lld row=%zu candidateAvailable=%d channel=%s segment=%s mediaSha256=%s mediaPts=%lld timeBaseNum=%d timeBaseDen=%d\n",
                static_cast<long long>(started_ns),static_cast<long long>(std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count()),row,candidate_available,candidate_available?channel:"-",candidate_available?segment:"-",candidate_available?media_hash:"-",static_cast<long long>(candidate_available?media_pts:0),candidate_available?num:0,candidate_available?den:0);
        }
    } failure_trace{error};
    std::shared_ptr<const VisualSearchIndex> base;
    {std::unique_lock lock(mutex_);
        // 오래된 질의가 이전 세대를 보유하면 세 번째 색인 할당을 시작하지 않는다.
        while(!retired_.expired()&&!stopping_)changed_.wait_for(lock,std::chrono::milliseconds(25));
        if(stopping_)return Fail(error,"visual-cancelled");base=current_;status_.state="indexing";
        status_.attempt_state="running";status_.attempt_started_ms=NowMs();status_.attempt_finished_ms.reset();status_.error.clear();}
    VisualBuildReservation work(limits_,preparation_);
    std::vector<VisualSearchDocument> docs;
    std::optional<std::map<std::string,VisualSourceCoverage>> coverage;
    failure_trace.stage="collect";
    {latency::VisualPhase collect("index-collect");if(!source_(&docs,&coverage,cancelled,error,work))return false;}
    if(coverage&&coverage->size()>32)return Fail(error,"visual-index-capacity");
    if(coverage)for(const auto& entry:*coverage)if(entry.first.empty()||entry.first.size()>1024)return Fail(error,"visual-index-capacity");
    if(cancelled())return Fail(error,"visual-cancelled");
    if(docs.size()>limits_.max_documents)return Fail(error,"visual-index-capacity");
    // metadata admission을 실제 embedding 추론 전에 검사한다. 임시 768-vector는 행별로 채운다.
    std::size_t bytes=sizeof(VisualSearchIndex)+docs.capacity()*sizeof(VisualSearchDocument)+4096;
    // 게시 metadata도 기존 admission 예산에 포함한다. cache 형식과 문서 한도는 유지한다.
    if(coverage)for(const auto& entry:*coverage)bytes+=sizeof(entry)+entry.first.capacity()+128;
    if(bytes>limits_.max_bytes)return Fail(error,"visual-index-capacity");
    for(const auto& row:docs){
        std::size_t cost=768*sizeof(float)+256;
        for(const auto* s:{&row.id,&row.channel_id,&row.segment_id,&row.event_id,&row.media_sha256,&row.frame_sha256}){
            if(s->size()>1024||s->capacity()>limits_.max_bytes/4)return Fail(error,"visual-index-capacity");cost+=4*(s->capacity()+1);}
        if(cost>limits_.max_bytes-bytes)return Fail(error,"visual-index-capacity");bytes+=cost;
    }
    // 모든 입력 문자열과 개수는 위의 한도를 통과했다. 실패 키는 행마다 하나다.
    std::size_t failure_keys=0;
    for(const auto& row:docs)failure_keys+=256+2*(row.channel_id.size()+std::max(row.id.size(),row.segment_id.size())+2);
    auto failure_work=work.Scratch(failure_keys);
    auto encode=encode_factory_(work);if(!encode)return Fail(error,"visual-index-build-failed");
    std::set<std::pair<std::string,std::string>> unsupported_segments,unsupported_snapshots;
    std::set<std::pair<std::string,std::string>> retired_segments;
    failure_trace.stage="encode";
    // 삭제 전이 중인 행만 뒤로 미룬다. 두 번째 판단에서도 원본 인증이나 확정 영수증이 필요하다.
    std::vector<std::size_t> pending;
    auto pending_memory=work.Scratch(docs.size()*sizeof(std::size_t));
    pending.reserve(docs.size());
    const auto encode_row=[&](std::size_t index,bool allow_defer){
        auto& row=docs[index];
        failure_trace.row=index+1;failure_trace.candidate_available=false;
        if(row.event_id.empty()&&(unsupported_segments.count({row.channel_id,row.segment_id})||retired_segments.count({row.channel_id,row.segment_id})))return true;
        if(cancelled())return Fail(error,"visual-cancelled");
        const VisualSearchDocument* previous=nullptr;
        if(base) {
            const auto& published=base->documents();
            auto found=std::lower_bound(published.begin(),published.end(),row.id,
                [](const auto& doc,const auto& id){return doc.id<id;});
            if(found!=published.end()&&found->id==row.id&&Same(row,*found))previous=&*found;
        }
        if(previous)row.embedding=previous->embedding;
        else if(!encode(&row,cancelled,error)){
            if(latency::SubcostEnabled())failure_trace.Candidate(row);
            if(cancelled())return Fail(error,"visual-cancelled");
            if(error && *error=="visual-source-retired" && row.event_id.empty()){
                retired_segments.emplace(row.channel_id,row.segment_id);
                failure_trace.candidate_available=false;error->clear();return true;
            }
            if(allow_defer && error && *error=="visual-source-retiring" && row.event_id.empty()){
                pending.push_back(index);
                error->clear();
                return true;
            }
            if(!error||*error!="visual-frame-unsupported")return false;
            if(row.event_id.empty())unsupported_segments.emplace(row.channel_id,row.segment_id);
            else unsupported_snapshots.emplace(row.channel_id,row.id);
            failure_trace.candidate_available=false;
            error->clear();
        }
        return true;
    };
    for(std::size_t i=0;i<docs.size();++i)if(!encode_row(i,true))return false;
    for(const auto index:pending)if(!encode_row(index,false))return false;
    docs.erase(std::remove_if(docs.begin(),docs.end(),[&](const auto& row){
        return row.event_id.empty()?(unsupported_segments.count({row.channel_id,row.segment_id})||retired_segments.count({row.channel_id,row.segment_id})):
            unsupported_snapshots.count({row.channel_id,row.id})!=0;
    }),docs.end());
    failure_trace.stage="build";
    std::shared_ptr<const VisualSearchIndex> complete;
    if(!VisualSearchIndex::BuildReserved(VisualEmbeddingContract::Siglip2(),std::move(docs),&complete,error,work))return false;
    if(cancelled())return Fail(error,"visual-cancelled");
    failure_trace.stage="save";
    {latency::VisualPhase save("index-save");if(!store_.Save(*complete,error,&work))return false;}
    // Stop 뒤 cache는 완성본일 수 있지만 종료 중 새 메모리 게시를 하지 않는다.
    if(cancelled())return Fail(error,"visual-cancelled");
    std::size_t metadata_bytes=sizeof(VisualIndexPublication)+256+2*instance_id_.size();
    if(coverage)for(const auto& item:*coverage)metadata_bytes+=sizeof(item)+128+item.first.capacity();
    work.PrepareCoverage(metadata_bytes);
    auto publication=std::make_shared<VisualIndexPublication>();
    publication->storage=work.TakeCoverage();
    publication->instance_id=instance_id_;publication->origin="rebuild";
    publication->coverage=std::move(coverage);
    if(publication->coverage){
        for(const auto& entry:unsupported_segments)++publication->coverage->at(entry.first).unsupported_segments;
        for(const auto& entry:unsupported_snapshots)++publication->coverage->at(entry.first).unsupported_snapshots;
    }
    {std::lock_guard lock(mutex_);if(stopping_)return Fail(error,"visual-cancelled");
        auto next=status_;
        ++next.generation;publication->generation=next.generation;publication->published_at_ms=NowMs();
        next.last_success_ms=publication->published_at_ms;next.attempt_finished_ms=next.last_success_ms;next.attempt_state="succeeded";
        next.documents=complete->documents().size();next.state="ready";next.error.clear();
        next.unsupported_segments.clear();next.unsupported_snapshots.clear();
        for(const auto& entry:unsupported_segments)++next.unsupported_segments[entry.first];
        for(const auto& entry:unsupported_snapshots)++next.unsupported_snapshots[entry.first];
        retired_=current_;current_=std::move(complete);publication_=std::move(publication);
        status_=std::move(next);}
    if(memory_diagnostic::Enabled()){
        ObserveMemory();auto& d=memory_diagnostic::Data();std::lock_guard diagnostic_lock(d.mutex);
        memory_diagnostic::EventLocked(d,6,{0,d.visualBytes,d.visualDocs,d.visualGeneration,false,0,true});
    }
    failure_trace.succeeded=true;
    return true;
}
void VisualIndexWorker::Run(){
    const Cancelled cancelled=[this]{return stopping_.load();};
    std::shared_ptr<const VisualSearchIndex> loaded;std::string error;
    try {
        if(store_.Load(VisualEmbeddingContract::Siglip2(),&loaded,&error,limits_)){
        std::lock_guard lock(mutex_);if(!current_){
            auto owner=preparation_?preparation_:std::make_shared<SearchModelResidency>();
            auto metadata=owner->ReserveOwned(sizeof(VisualIndexPublication)+256+2*instance_id_.size());
            if(!metadata)throw RecordingResourceUnavailable();
            auto publication=std::make_shared<VisualIndexPublication>();publication->storage=std::move(*metadata);publication->instance_id=instance_id_;publication->origin="cache";
            publication_=std::move(publication);current_=std::move(loaded);status_.documents=current_->documents().size();}}
    loaded.reset();
    } catch(const std::exception&) {
        // 사용할 수 없는 파생 캐시는 기준 원본에서 다시 구축한다.
        loaded.reset();
    }
    while(!cancelled()){
        {std::unique_lock lock(mutex_);changed_.wait_for(lock,interval_,[this]{return stopping_||requested_;});
            if(stopping_)break;requested_=false;}
        bool ok=false;
        try{ok=Rebuild(cancelled,&error);}catch(const RecordingResourceUnavailable&){error="visual-index-capacity";}catch(const std::exception&){error="visual-index-build-failed";}
        if(!ok&&!cancelled()){std::lock_guard lock(mutex_);
            // 갱신 오류와 완성 색인의 사용 가능 여부를 분리한다. 각 조회는 현재 원본을 다시 확인한다.
            status_.state=current_?"degraded":"unavailable";
            status_.attempt_state="failed";status_.attempt_finished_ms=NowMs();
            // callback이 경로나 입력 내용을 반환해도 제품 상태로 내보내지 않는다.
            status_.error=error=="visual-index-capacity"?error:"visual-index-build-failed";}
    }
}
} // namespace recording
