#include "recording/recording_operation_trace.h"
// 파일 용도: 현재 channel 권한·원본 검증 뒤 local text→video 검색과 재생을 연결한다.
#include "ingress/visual_search_application_service.h"
#include "ingress/evidence_application_service.h"
#include "analysis/event_storage.h"
#include <algorithm>
#include <charconv>
#include <cmath>
#include <iomanip>
#include <limits>
#include <set>
#include <sstream>
#include <sys/stat.h>
namespace ingress {
#ifdef RECORDING_SEARCH_TESTING
std::atomic<void(*)()> visual_image_prepare_test_hook{nullptr},visual_image_ready_test_hook{nullptr};
#endif
namespace {
using Query=VisualSearchApplicationService::Query;
std::string Quote(const std::string& value){
    constexpr char hex[]="0123456789abcdef";std::string s="\"";
    for(unsigned char c:value){if(c=='"'||c=='\\'){s+='\\';s+=char(c);}else if(c<32){s+="\\u00";s+=hex[c>>4];s+=hex[c&15];}else s+=char(c);}return s+'"';
}
std::string Get(const Query& q,const char* key){const auto it=q.find(key);return it==q.end()?"":it->second;}
ApplicationServiceResult Error(int status,const char* reason){recording::latency::VisualRequestSummary::Result(status,reason);return {status,status==400?"Bad Request":status==403?"Forbidden":status==410?"Gone":"Service Unavailable","{\"error\":"+Quote(reason)+"}"};}
bool Integer(const std::string& s,std::int64_t* value){if(s.empty())return false;const auto p=std::from_chars(s.data(),s.data()+s.size(),*value);return p.ec==std::errc{}&&p.ptr==s.data()+s.size()&&*value>=0;}
bool Parse(const Query& raw,recording::VisualSearchQuery* q){
    const std::set<std::string> keys{"text","channelIds","limit","threshold","startTimeMs","endTimeMs"};
    for(const auto& entry:raw)if(!keys.count(entry.first))return false;
    if(!raw.count("text")||Get(raw,"text").size()>analysis::Siglip2Encoder::kMaxTextBytes)return false;
    const auto ids=Get(raw,"channelIds");if(ids.empty()||ids.size()>32*1025)return false;
    std::size_t begin=0;std::set<std::string> unique;
    while(begin<=ids.size()){const auto end=ids.find(',',begin);const auto id=ids.substr(begin,end==std::string::npos?end:end-begin);
        if(!recording::ValidateRecordingReferenceId(id,nullptr)||!unique.insert(id).second||unique.size()>32)return false;
        q->channels.push_back(id);if(end==std::string::npos)break;begin=end+1;}
    if(raw.count("limit")){std::int64_t n;if(!Integer(Get(raw,"limit"),&n)||n<1||n>200)return false;q->top_k=std::size_t(n);}
    q->threshold=-1;
    if(raw.count("threshold")){const auto value=Get(raw,"threshold");std::istringstream in(value);in.imbue(std::locale::classic());
        in>>std::noskipws>>q->threshold;if(!in||in.peek()!=std::char_traits<char>::eof()||!std::isfinite(q->threshold)||q->threshold< -1||q->threshold>1)return false;}
    if(raw.count("startTimeMs")!=raw.count("endTimeMs"))return false;
    if(raw.count("startTimeMs")){std::int64_t a,b;const auto max=std::numeric_limits<std::int64_t>::max()/1000000;
        if(!Integer(Get(raw,"startTimeMs"),&a)||!Integer(Get(raw,"endTimeMs"),&b)||a>=b||b>max)return false;
        q->start_utc_ns=a*1000000;q->end_utc_ns=b*1000000;}
    q->contract=recording::VisualEmbeddingContract::Siglip2();return true;
}
// 게시본 전체가 아닌 허가된 채널의 표본 통계다. UTC 구간 내부의 연속 coverage는 알 수 없다.
std::string Stamp(const std::optional<std::int64_t>& value){return value?std::to_string(*value):"null";}
std::string Refresh(const recording::VisualIndexReadView& view){
    const auto& s=view.status;
    return "{\"state\":"+Quote(s.state)+",\"attemptState\":"+Quote(s.attempt_state)+
        ",\"attemptStartedAtMs\":"+Stamp(s.attempt_started_ms)+",\"attemptFinishedAtMs\":"+Stamp(s.attempt_finished_ms)+
        ",\"lastSuccessAtMs\":"+Stamp(s.last_success_ms)+",\"error\":"+Quote(s.error)+
        ",\"usingPreviousPublication\":"+(view.index&&(s.attempt_state=="running"||s.attempt_state=="failed")?"true":"false")+"}";
}
std::string ChannelsSummary(const recording::VisualIndexReadView& view,const std::vector<std::string>& channels,
    const std::function<bool()>& expired={}){
    struct Counts{std::size_t count{0},unknown{0};std::optional<std::int64_t> first,last;};
    std::map<std::string,Counts> counts;for(const auto& id:channels)counts.emplace(id,Counts{});
    if(view.index)for(const auto& row:view.index->documents()){
        if(expired&&expired())throw std::runtime_error("visual-search-busy");
        const auto it=counts.find(row.channel_id);if(it==counts.end())continue;auto& c=it->second;++c.count;
        if(!row.utc_ns){++c.unknown;continue;}
        if(!c.first||*row.utc_ns<*c.first)c.first=row.utc_ns;
        if(!c.last||*row.utc_ns>*c.last)c.last=row.utc_ns;
    }
    std::string out="[";
    for(const auto& entry:counts){const auto& c=entry.second;
        const recording::VisualSourceCoverage* source=nullptr;
        if(view.publication&&view.publication->coverage){const auto it=view.publication->coverage->find(entry.first);
            if(it!=view.publication->coverage->end())source=&it->second;}
        if(out.size()>1)out+=',';
        out+="{\"channelId\":"+Quote(entry.first)+",\"indexedFrames\":"+(view.index?std::to_string(c.count):"null")+
            ",\"unknownTimeFrames\":"+(view.index?std::to_string(c.unknown):"null")+
            ",\"firstSampleTimeNs\":"+(c.first?Quote(std::to_string(*c.first)):"null")+
            ",\"lastSampleTimeNs\":"+(c.last?Quote(std::to_string(*c.last)):"null")+
            ",\"sourceCountsState\":"+Quote(source?"known":"unknown")+
            ",\"examinedSegments\":"+(source?std::to_string(source->examined_segments):"null")+
            ",\"unsupportedSegments\":"+(source?std::to_string(source->unsupported_segments):"null")+
            ",\"examinedSnapshots\":"+(source?std::to_string(source->examined_snapshots):"null")+
            ",\"unsupportedSnapshots\":"+(source?std::to_string(source->unsupported_snapshots):"null")+"}";
    }
    return out+"]";
}
std::string Publication(const recording::VisualIndexReadView& view,const std::string& channels){
    if(!view.index||!view.publication)return "null";
    const auto& p=*view.publication;
    return "{\"instanceId\":"+Quote(p.instance_id)+",\"generation\":"+(p.generation?std::to_string(*p.generation):"null")+
        ",\"identityScope\":\"worker-instance\",\"origin\":"+Quote(p.origin)+",\"publishedAtMs\":"+Stamp(p.published_at_ms)+
        ",\"metadataReason\":"+Quote(p.origin=="cache"?"cache-publication-history-not-stored":"live-publication")+
        ",\"statisticsScope\":\"authorized-channels-all-indexed-samples-before-query-filters\","
        "\"coverage\":\"unknown\",\"coverageReason\":\"sampled-index-no-continuous-coverage\","
        "\"sourceValidation\":\"search-revalidates-current-originals\",\"channels\":"+channels+"}";
}
// JSON 구두점과 숫자 필드, 이스케이프 처리하여 소유하는 문자열의 상한이다.
class VisualResponseSize {
public:
    void Add(std::size_t n) {
        if(n>std::numeric_limits<std::size_t>::max()-bytes_)throw recording::RecordingResourceUnavailable();
        bytes_+=n;
    }
    void Quoted(const std::string& s) {
        Add(2);
        for(unsigned char c:s)Add(c<32?6:(c=='"'||c=='\\'?2:1));
    }
    void PublicationFields(const recording::VisualIndexReadView& v,const std::vector<std::string>& channels) {
        Quoted(v.status.state);Quoted(v.status.state);Quoted(v.status.error);Quoted(v.status.error);
        Quoted(v.status.attempt_state);
        if(v.publication){Quoted(v.publication->instance_id);Quoted(v.publication->origin);}
        for(const auto& id:channels){Add(1024);Quoted(id);Quoted(id);}
    }
    recording::SearchModelResidency::Reservation Reserve(recording::SearchModelResidency& domain) const {
        // 스트림 버퍼, 반환 문자열, 게시 및 이스케이프 처리 중 중첩되는 임시 값을 포함한다.
        if(bytes_>domain.limit()/8)throw recording::RecordingResourceUnavailable();
        auto ticket=domain.ReserveOwned(8*bytes_,recording::SearchModelResidency::Category::Response);
        if(!ticket)throw recording::RecordingResourceUnavailable();
        return std::move(*ticket);
    }
private:
    std::size_t bytes_{2048};
};
ApplicationServiceResult VisualBody(std::string body,recording::SearchModelResidency::Reservation& working) {
    auto ticket=working.Split(body.capacity()+1);
    ApplicationServiceResult response{200,"OK",std::move(body),std::move(ticket)};
    response.admit_visual_wire=true;
    return response;
}
ApplicationServiceResult FixedVisualBody(const char* body,recording::SearchModelResidency& domain) {
    try {
        const auto n=std::char_traits<char>::length(body);
        auto ticket=domain.ReserveOwned(2*(n+32),recording::SearchModelResidency::Category::Response);
        if(ticket)return VisualBody(body,*ticket);
    }catch(const std::exception&){}
    return Error(503,"visual-search-unavailable");
}
struct Flight {
    std::atomic<unsigned>& count;bool admitted{false};
    explicit Flight(std::atomic<unsigned>& c):count(c){auto n=count.load();while(n<4){if(count.compare_exchange_weak(n,n+1)){admitted=true;break;}}}
    ~Flight(){if(admitted)--count;}
};
// 한 요청 안에서만 재사용한다. 교체된 cache의 FD도 최종 선택 결과가 보유하면 응답까지 유지한다.
class RequestMedia {
    using Prepared=recording::RecordingVisualSource::PreparedSource;
    using Key=std::pair<std::string,std::string>;
    struct Entry {std::unique_ptr<Prepared> proof;std::size_t bytes;std::uint64_t used;std::size_t remaining_results{0};};
    const recording::RecordingVisualSource& source_;
    std::function<bool()> cancelled_;
    std::chrono::steady_clock::time_point deadline_;
    recording::memory_diagnostic::Activity request_activity_{recording::memory_diagnostic::RequestMedia};
    recording::memory_diagnostic::Gauge diagnostic_entries_{recording::memory_diagnostic::RequestMediaEntries},diagnostic_bytes_{recording::memory_diagnostic::RequestMediaBytes};
    std::map<Key,Entry> entries_;
    std::size_t bytes_{0},peak_bytes_{0};std::uint64_t sequence_{0},prepared_{0},reused_{0};
    const std::uint64_t started_{recording::RecordingReadService::TracePreparationStarted()};
    const char* trace_reference_;
    // 이 요청보다 오래 유지되는 Search의 불변 index에서만 빌려 쓴다.
    // payload·ID를 복사하지 않으며 overflow는 추정값 대신 명시적 불완전 상태로 처리한다.
    bool observe_preparation_=false, final_results_=false, preparation_complete_=true;
    std::array<const recording::VisualSearchDocument*,512> seen_{};
    std::size_t seen_count_=0;
    std::array<std::uint64_t,12> preparation_{};
    // 이미 계산한 최종 선택 결과를 빌려 쓰며 proof·FD·cache를 추가하지 않는다.
    // 해당 결과와 불변 index는 이 요청 cache보다 오래 살아 있다.
    const std::vector<recording::VisualSearchHit>* final_hits_{nullptr};
    const std::vector<recording::VisualSearchDocument>* final_documents_{nullptr};
    std::size_t final_next_{0};
    std::size_t RemainingResults(const Key& key) const {
        std::size_t count=0;if(!final_hits_)return count;
        for(std::size_t i=final_next_;i<final_hits_->size();++i){
            const auto& doc=final_documents_->at((*final_hits_)[i].document_index);
            if(doc.channel_id==key.first&&doc.segment_id==key.second)++count;
        }
        return count;
    }

public:
    RequestMedia(const recording::RecordingVisualSource& source,std::function<bool()> cancelled,
        std::chrono::steady_clock::time_point deadline,const char* trace_reference="visual-search-request")
        :source_(source),cancelled_(std::move(cancelled)),deadline_(deadline),trace_reference_(trace_reference){}
    void ObservePreparation() noexcept {observe_preparation_=recording::latency::VisualRequestSummary::current!=nullptr;}
    void FinalResults(const std::vector<recording::VisualSearchHit>& hits,
        const std::vector<recording::VisualSearchDocument>& documents) {
        final_results_=true;final_hits_=&hits;final_documents_=&documents;final_next_=0;
        for(auto& entry:entries_)entry.second.remaining_results=RemainingResults(entry.first);
    }
    ~RequestMedia(){if(observe_preparation_)recording::latency::VisualRequestSummary::Preparation(preparation_,seen_count_,preparation_complete_);
        recording::RecordingReadService::TracePreparationCompleted(
        trace_reference_,started_,prepared_,reused_,peak_bytes_);}
private:
    Prepared* Acquire(const recording::VisualSearchDocument& doc,std::unique_ptr<Prepared>& temporary,std::string* error,
        recording::SearchSeekTarget* initial=nullptr,bool* resolved=nullptr){
        if(resolved)*resolved=false;
        constexpr std::size_t capacity=8*1024*1024,fd_capacity=200;
        const Key key{doc.channel_id,doc.segment_id};auto found=entries_.find(key);
        Prepared* proof=nullptr;
        if(found!=entries_.end()){found->second.used=++sequence_;proof=found->second.proof.get();++reused_;recording::latency::VisualRequestSummary::Count(1);}
        else {
            recording::latency::VisualPhase phase("source-prepare");
            bool seen=false;
            if(observe_preparation_){
                for(std::size_t i=0;i<seen_count_;++i)if(seen_[i]->channel_id==doc.channel_id&&seen_[i]->segment_id==doc.segment_id){seen=true;break;}
                if(!seen){if(seen_count_<seen_.size())seen_[seen_count_++]=&doc;else preparation_complete_=false;}
            }
            const auto preparation_begin=observe_preparation_?recording::latency::Now():0;

            const bool combined=initial&&resolved&&doc.event_id.empty();
            temporary=combined?source_.PrepareResolved(doc,initial,error,cancelled_,deadline_):source_.Prepare(doc,error,cancelled_,deadline_);
            if(observe_preparation_){
                const auto group=(final_results_?2U:0U)+(seen?1U:0U);
                ++preparation_[group];preparation_[4+group]+=recording::latency::Now()-preparation_begin;
                if(!temporary)++preparation_[8];
            }
            if(!temporary)return nullptr;
            if(recording::memory_diagnostic::Enabled()&&final_results_&&seen){auto& d=recording::memory_diagnostic::Data();std::lock_guard lock(d.mutex);++d.finalReprepare;}
            if(combined)*resolved=true;++prepared_;recording::latency::VisualRequestSummary::Count(0);
            const auto cost=temporary->retained_bytes();
            if(observe_preparation_){preparation_[9]+=cost;preparation_[10]=std::max<std::uint64_t>(preparation_[10],cost);if(cost>capacity)++preparation_[11];}
            if(cost<=capacity){
                while(!entries_.empty()&&(entries_.size()>=fd_capacity||bytes_>capacity-cost)){
                    const auto oldest=std::min_element(entries_.begin(),entries_.end(),[](const auto& a,const auto& b){
                        const bool needed_a=a.second.remaining_results!=0,needed_b=b.second.remaining_results!=0;
                        return needed_a!=needed_b?!needed_a:a.second.used<b.second.used;
                    });
                    bytes_-=oldest->second.bytes;entries_.erase(oldest);recording::latency::VisualRequestSummary::Count(2);
                }
                bytes_+=cost;peak_bytes_=std::max(peak_bytes_,bytes_);
                found=entries_.emplace(key,Entry{std::move(temporary),cost,++sequence_,RemainingResults(key)}).first;proof=found->second.proof.get();
            } else proof=temporary.get(); // 단일 큰 증명도 기존 지원 범위에서 검증하며 cache에 쌓지 않는다.
        }
        diagnostic_entries_.Set(entries_.size());diagnostic_bytes_.Set(bytes_);
        return proof;
    }
public:
    bool Resolve(const recording::VisualSearchDocument& doc,recording::SearchSeekTarget* target,
        std::shared_ptr<const recording::ResolvedRecordingMedia>* hold,std::string* error){
        std::unique_ptr<Prepared> temporary;bool resolved=false;
        const auto* proof=Acquire(doc,temporary,error,target,&resolved);if(!proof)return false;
        recording::latency::VisualPhase phase("source-resolve");
        if(!resolved&&!source_.ResolvePrepared(doc,*proof,target,error,cancelled_,deadline_))return false;
        if(hold)*hold=proof->Hold();
        if(final_hits_&&final_next_<final_hits_->size()&&
           &final_documents_->at((*final_hits_)[final_next_].document_index)==&doc){
            ++final_next_;
            const auto entry=entries_.find(Key{doc.channel_id,doc.segment_id});
            if(entry!=entries_.end()&&entry->second.remaining_results)--entry->second.remaining_results;
        }
        return true;
    }

};
bool EventFacts(bool enabled,const std::vector<std::string>& channels,
    std::vector<recording::VisualSnapshotEvent>* facts,const std::function<bool()>& cancelled){
    facts->clear();if(cancelled&&cancelled())return false;if(!enabled)return true;
    analysis::EventRecordQueryOptions options;options.search_facts_only=true;options.include_archives=true;options.evidence="snapshot";options.cancelled=cancelled;
    constexpr std::size_t capacity=20000;
    std::size_t returned=0,bytes=0;
    std::map<std::pair<std::string,std::string>,std::string> epochs;
    // 타 채널의 이력은 이 요청의 한도에 포함하지 않는다. 요청 채널 전체의 기존 한도는 유지한다.
    for(const auto& channel:std::set<std::string>(channels.begin(),channels.end())){
        if(cancelled&&cancelled())return false;
        options.channel_id=channel;options.limit=std::max<std::size_t>(1,capacity-returned);
        analysis::EventRecordQueryResult result;std::string error;
        if(!analysis::QueryEventRecords(options,&result,&error)||result.truncated||result.has_more||result.skipped_corrupt_lines||result.partial_line_count||
            result.search_facts.size()>capacity-returned||result.search_fact_bytes>8*1024*1024-bytes)return false;
        returned+=result.search_facts.size();bytes+=result.search_fact_bytes;
        for(const auto& fact:result.search_facts){
            if((cancelled&&cancelled())||fact.channel_id!=channel)return false;
            const auto inserted=epochs.emplace(std::make_pair(fact.event_id,fact.channel_id),fact.stream_epoch_id);
            if(!inserted.second&&inserted.first->second!=fact.stream_epoch_id)return false;
        }
    }
    for(const auto& entry:epochs)facts->push_back({entry.first.first,entry.first.second,entry.second});
    return true;
}
bool CurrentEvent(const recording::VisualSearchDocument& doc,const std::vector<recording::VisualSnapshotEvent>& events,
    const recording::RecordingVisualSource& source){
    if(doc.event_id.empty())return true;
    const auto key=std::make_pair(doc.event_id,doc.channel_id);
    const auto it=std::lower_bound(events.begin(),events.end(),key,[](const auto& event,const auto& value){
        return std::make_pair(event.event_id,event.channel_id)<value;});
    if(it==events.end()||it->event_id!=doc.event_id||it->channel_id!=doc.channel_id)return false;
    std::string error;const bool current=source.SnapshotMatchesEvent(doc,it->stream_epoch_id,&error);
    if(!error.empty())throw std::runtime_error("visual-snapshot-unavailable");
    return current;
}
std::string Playback(const recording::VisualSearchDocument& doc,const recording::SearchSeekTarget& seek){
    std::ostringstream out;out.imbue(std::locale::classic());out<<std::setprecision(17)
        <<"\"playbackUrl\":"<<Quote("/ops/api/recordings/media/"+doc.segment_id)
        <<",\"playable\":true,\"seekAvailable\":true,\"targetSeconds\":"<<seek.seconds
        <<",\"frameDurationSeconds\":"<<seek.frame_duration_seconds<<",\"timeBasis\":"<<Quote(seek.basis);return out.str();
}
}
VisualSearchApplicationService::VisualSearchApplicationService(recording::RecordingCatalog& catalog,
    recording::RecordingReadService& reader,Options options,Channels channels)
    :options_(std::move(options)),channels_(std::move(channels)),residency_(catalog.SearchResidency()),source_(catalog,reader,options_.snapshot_directory){
    if(!options_.enabled)return;
    if(!channels_||options_.model_directory.empty()||options_.cache_directory.empty()||options_.scan_seconds<1||options_.scan_seconds>3600||options_.sample_seconds<1||options_.sample_seconds>3600)
        throw std::invalid_argument("visual-invalid-config");
    try {
    // 기존 directory의 권한을 임의로 바꾸지 않는다. Store가 owner/symlink 경계를 재검사한다.
    if(::mkdir(options_.cache_directory.c_str(),0700)!=0&&errno!=EEXIST)throw std::runtime_error("visual-cache-unavailable");
    encoder_=std::make_unique<analysis::Siglip2Encoder>(options_.model_directory);
    worker_=std::make_unique<recording::VisualIndexWorker>(recording::VisualIndexStore(options_.cache_directory,recording::StoredVisualIndexDecodePolicy()),
        recording::VisualIndexWorker::BudgetedSource([this](auto* docs,auto* coverage,const auto& cancelled,std::string* error,recording::VisualBuildReservation& work){
            std::vector<std::string> channels;if(!channels_(&channels)){*error="visual-source-unavailable";return false;}
            if(channels.size()>8){*error="visual-invalid-source-scope";return false;}
            std::size_t metadata=sizeof(recording::VisualIndexPublication)+512;
            for(const auto& channel:channels){
                if(channel.size()>1024){*error="visual-invalid-source-scope";return false;}
                metadata+=sizeof(recording::VisualSourceCoverage)+256+2*channel.size();
            }
            work.PrepareCoverage(metadata);
            std::map<std::string,recording::VisualSourceCoverage> counts;
            if(channels.empty())docs->clear();else if(!source_.Collect(channels,options_.sample_seconds,docs,&counts,error,cancelled,&work))return false;
            std::vector<recording::VisualSnapshotEvent> events;
            if(!EventFacts(!options_.snapshot_directory.empty(),channels,&events,cancelled)){*error="visual-source-unavailable";return false;}
            if(!source_.CollectSnapshots(events,docs,&counts,error,cancelled,&work))return false;
            *coverage=std::move(counts);return true;
        }),recording::VisualIndexWorker::BudgetedEncodeFactory([this](recording::VisualBuildReservation& work){
            auto build=std::make_shared<recording::RecordingVisualSource::IndexBuild>(*residency_,*encoder_);
            return [this,build,&work](auto* doc,const auto& cancelled,std::string* error){
                // Worker 한 개, 동기 인계 한 개. 준비/Decode는 추론 직렬 구역과 독립이며
                // RGB·Hold·예약은 대기/추론/예외가 끝날 때까지 이 호출만 소유한다.
#ifdef RECORDING_SEARCH_TESTING
                if(const auto hook=visual_image_prepare_test_hook.load())hook();
#endif
                auto image=source_.PrepareIndexImage(*doc,*build,error,cancelled);
                if(!image)return false;
#ifdef RECORDING_SEARCH_TESTING
                if(const auto hook=visual_image_ready_test_hook.load())hook();
#endif
                recording::latency::VisualPhase wait("image-inference-wait");
                std::unique_lock<std::timed_mutex> lock(inference_,std::defer_lock);
                while(!lock.try_lock_for(std::chrono::milliseconds(25)))if(cancelled())return false;
                wait.End();recording::latency::VisualPhase hold("image-inference-held");
                if(cancelled())return false;
                return source_.EncodePreparedImage(doc,std::move(image),*encoder_,error,cancelled,&work,build.get());
            };
        }),std::chrono::seconds(options_.scan_seconds),recording::VisualIndexLimits{},catalog.SearchResidency());
    worker_->Start();
    } catch(const std::exception&) { worker_.reset(); encoder_.reset(); }
}
VisualSearchApplicationService::~VisualSearchApplicationService(){Stop();}
void VisualSearchApplicationService::ObserveMemory() const {if(worker_)worker_->ObserveMemory();}
void VisualSearchApplicationService::Stop(){stopped_=true;if(worker_)worker_->Stop();}
ApplicationServiceResult VisualSearchApplicationService::Status(const Authorize& authorize)const{
    if(!options_.enabled)return FixedVisualBody("{\"enabled\":false,\"state\":\"disabled\",\"channels\":[]}",*residency_);
    if(!worker_)return Error(503,"visual-search-unavailable");
    try{
        std::vector<std::string> channels;if(!channels_(&channels))return Error(503,"visual-search-unavailable");
        channels.erase(std::remove_if(channels.begin(),channels.end(),[&](const auto& id){return !authorize||!authorize(id);}),channels.end());
        if(channels.size()>32)return Error(503,"visual-search-unavailable");
        if(channels.empty())return FixedVisualBody("{\"enabled\":true,\"state\":\"restricted\",\"searchAvailable\":false,\"index\":null,\"refresh\":null,\"channels\":[]}",*residency_);
        const auto view=worker_->ReadView();
        VisualResponseSize size;size.PublicationFields(view,channels);
        auto working=size.Reserve(*residency_);
        const auto summaries=ChannelsSummary(view,channels);
        for(const auto& channel:channels)if(!authorize(channel))return Error(403,"recording-channel-forbidden");
        std::ostringstream out;out<<"{\"enabled\":true,\"state\":"<<Quote(view.status.state)<<",\"error\":"<<Quote(view.status.error)
            <<",\"searchAvailable\":"<<((view.index&&!stopped_)?"true":"false")
            <<",\"sampleSeconds\":"<<options_.sample_seconds<<",\"scanSeconds\":"<<options_.scan_seconds
            <<",\"eventSnapshots\":"<<Quote(options_.snapshot_directory.empty()?"disabled":"verified-original-pixels")
            <<",\"index\":"<<Publication(view,summaries)<<",\"refresh\":"<<Refresh(view)<<",\"channels\":"<<summaries<<"}";
        return VisualBody(out.str(),working);
    }catch(const std::exception&){return Error(503,"visual-search-unavailable");}
}
ApplicationServiceResult VisualSearchApplicationService::Search(const Query& raw,const Authorize& authorize){
    recording::latency::WorkScope holder_work_scope(recording::latency::Work::Visual);
    recording::latency::VisualRequestSummary request_summary;
    recording::latency::VisualPhase request_phase("visual-search");
    try{
        recording::VisualSearchQuery query;if(!Parse(raw,&query))return Error(400,"visual-invalid-query");
        for(const auto& channel:query.channels)if(!authorize||!authorize(channel))return Error(403,"recording-channel-forbidden");
        if(!worker_||stopped_)return Error(503,"visual-search-unavailable");
        Flight flight(requests_);if(!flight.admitted)return Error(503,"visual-search-busy");
        recording::memory_diagnostic::Activity visual_request(recording::memory_diagnostic::VisualRequests);
        std::vector<std::string> current;if(!channels_(&current))return Error(503,"visual-search-unavailable");
        for(const auto& channel:query.channels)if(std::find(current.begin(),current.end(),channel)==current.end())return Error(410,"visual-channel-unavailable");
        const auto index_state=worker_->Status().state;
        if(index_state!="ready"&&index_state!="indexing"&&index_state!="degraded")return Error(503,"visual-index-not-ready");
        const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(5);
        const auto expired=[&]{return stopped_||std::chrono::steady_clock::now()>=deadline;};
        analysis::Siglip2Encoder::TextInputInfo text;
        {recording::latency::VisualPhase wait("text-inference-wait");
            std::unique_lock<std::timed_mutex> lock(inference_,std::defer_lock);
            if(!lock.try_lock_until(std::min(deadline,std::chrono::steady_clock::now()+std::chrono::seconds(2))))return Error(503,"visual-search-busy");
            wait.End();recording::latency::VisualPhase hold("text-inference-held");
            try{
                text=encoder_->InspectText(Get(raw,"text"));
                if(!text.within_limit)return Error(400,"visual-text-token-limit");
                query.embedding=encoder_->EncodeText(text.original_text);
            }catch(const analysis::Siglip2Encoder::TextInputError& e){return Error(400,e.code());}}
        const auto view=worker_->ReadView();const auto index=view.index;if(!index)return Error(503,"visual-index-not-ready");
        recording::latency::VisualRequestSummary::Index(view.publication&&view.publication->generation?*view.publication->generation:0,index->documents().size());
        std::vector<recording::VisualSnapshotEvent> events;
        if(!EventFacts(!options_.snapshot_directory.empty(),query.channels,&events,expired))return Error(503,"visual-source-unavailable");
        std::vector<recording::VisualSearchHit> hits;std::string error;
        RequestMedia media_cache(source_,expired,deadline);media_cache.ObservePreparation();
        const auto eligible=[&](const auto& doc){
            recording::latency::VisualPhase phase("eligible",true,false);recording::latency::VisualRequestSummary::Count(3);
            if(stopped_||std::chrono::steady_clock::now()>=deadline)throw std::runtime_error("budget");
            if(!authorize(doc.channel_id)||!CurrentEvent(doc,events,source_))return false;
            recording::SearchSeekTarget seek;
            // Resolve가 현재 lifecycle을 이미 검증하므로 거부된 source에 대해서만 삭제 여부를 분류한다.
            if(!media_cache.Resolve(doc,&seek,nullptr,&error)){
                if(!expired()&&source_.IsDeleted(doc))return false;
                throw std::runtime_error("visual-source-unavailable");
            }
            if(expired())throw std::runtime_error("budget");
            return true;
        };
        {recording::latency::VisualPhase phase("index-search-current-sources");
        if(!index->Search(query,eligible,&hits,&error))return Error(503,"visual-search-unavailable");}
        if(expired())return Error(503,"visual-search-busy");
        VisualResponseSize size;size.PublicationFields(view,query.channels);
        size.Quoted(text.original_text);size.Quoted(text.encoder_text);
        for(const auto& hit:hits){
            const auto& d=index->documents()[hit.document_index];
            size.Add(512);size.Quoted(d.id);size.Quoted(d.channel_id);size.Quoted(d.segment_id);
        }
        auto working=size.Reserve(*residency_);
        std::ostringstream out;out.imbue(std::locale::classic());out<<std::setprecision(17)<<"{\"kind\":\"visual-frame\",\"scoreMeaning\":\"similarity-not-evidence\",\"appliedQuery\":{\"text\":"
            <<Quote(text.original_text)<<",\"encoderText\":"<<Quote(text.encoder_text)<<",\"bodyTokens\":"<<text.body_tokens
            <<",\"maxBodyTokens\":"<<analysis::Siglip2Encoder::kTextLength-1<<",\"channelIds\":[";
        for(std::size_t i=0;i<query.channels.size();++i){if(i)out<<',';out<<Quote(query.channels[i]);}
        out<<"],\"startTimeMs\":"<<(query.start_utc_ns?std::to_string(*query.start_utc_ns/1000000):"null")
            <<",\"endTimeMs\":"<<(query.end_utc_ns?std::to_string(*query.end_utc_ns/1000000):"null")
            <<",\"threshold\":"<<query.threshold<<",\"limit\":"<<query.top_k<<"},\"items\":[";
        media_cache.FinalResults(hits,index->documents());
        recording::latency::VisualPhase final_phase("final-source-json");
        recording::memory_diagnostic::Gauge response_hold_count(recording::memory_diagnostic::ResponseHolds);
        std::vector<std::shared_ptr<const recording::ResolvedRecordingMedia>> response_holds;response_holds.reserve(hits.size());
        bool comma=false;for(const auto& hit:hits){const auto& d=index->documents()[hit.document_index];
            if(stopped_||std::chrono::steady_clock::now()>=deadline)return Error(503,"visual-search-busy");
            recording::SearchSeekTarget seek;std::shared_ptr<const recording::ResolvedRecordingMedia> media;
            if(!authorize(d.channel_id)||!media_cache.Resolve(d,&seek,&media,&error))return Error(503,"visual-source-changed");
            response_holds.push_back(std::move(media));response_hold_count.Set(response_holds.size());
            if(comma)out<<',';
            comma=true;out<<"{\"id\":"<<Quote(d.id)<<",\"kind\":"<<Quote(d.event_id.empty()?"representative-frame":"event-snapshot")<<",\"channelId\":"<<Quote(d.channel_id)<<",\"score\":"<<hit.score<<",\"timeNs\":"<<(d.utc_ns?Quote(std::to_string(*d.utc_ns)):"null")<<','<<Playback(d,seek)<<'}';}
        if(expired())return Error(503,"visual-search-busy");
        const auto summaries=ChannelsSummary(view,query.channels,expired);
        for(const auto& channel:query.channels)if(!authorize(channel))return Error(403,"recording-channel-forbidden");
        out<<"],\"index\":"<<Publication(view,summaries)<<",\"refreshAtSearch\":"<<Refresh(view)
            <<",\"sampleSeconds\":"<<options_.sample_seconds<<",\"scanSeconds\":"<<options_.scan_seconds
            <<",\"returnedItems\":"<<hits.size()<<"}";
        if(expired())return Error(503,"visual-search-busy");
        recording::latency::VisualRequestSummary::Count(5,hits.size());recording::latency::VisualRequestSummary::Result(200,"ok");
        return VisualBody(out.str(),working);
    }catch(const std::exception&){return Error(503,"visual-search-unavailable");}
}
ApplicationServiceResult VisualSearchApplicationService::Seek(const Query& raw,const Authorize& authorize){
    try{
        const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(5);
        const auto expired=[&]{return stopped_||std::chrono::steady_clock::now()>=deadline;};
        if(raw.size()!=2||!raw.count("hitId")||!raw.count("channelId")||Get(raw,"hitId").empty()||Get(raw,"hitId").size()>1024||!recording::ValidateRecordingReferenceId(Get(raw,"channelId"),nullptr))return Error(400,"visual-invalid-query");
        const auto channel=Get(raw,"channelId");if(!authorize||!authorize(channel))return Error(403,"recording-channel-forbidden");
        if(!worker_||stopped_)return Error(503,"visual-search-unavailable");
        Flight flight(requests_);if(!flight.admitted)return Error(503,"visual-search-busy");
        recording::memory_diagnostic::Activity visual_request(recording::memory_diagnostic::VisualRequests);
        std::vector<std::string> current;if(!channels_(&current))return Error(503,"visual-search-unavailable");
        if(std::find(current.begin(),current.end(),channel)==current.end())return Error(410,"visual-channel-unavailable");
        const auto index=worker_->Snapshot();if(!index)return Error(503,"visual-index-not-ready");
        const auto id=Get(raw,"hitId");const auto& docs=index->documents();const auto it=std::lower_bound(docs.begin(),docs.end(),id,[](const auto& d,const auto& key){return d.id<key;});
        if(it==docs.end()||it->id!=id||it->channel_id!=channel)return Error(410,"visual-hit-unavailable");
        if(!it->event_id.empty()){
            std::vector<recording::VisualSnapshotEvent> events;
            if(!EventFacts(!options_.snapshot_directory.empty(),{channel},&events,expired))return Error(503,"visual-source-unavailable");
            if(!CurrentEvent(*it,events,source_))return Error(410,"visual-hit-unavailable");
        }
        recording::SearchSeekTarget seek;std::unique_ptr<recording::ResolvedRecordingMedia> media;std::string error;
        const auto resolved=source_.Resolve(*it,&seek,&media,&error,expired,deadline);
        if(expired())return Error(503,"visual-search-busy");
        if(!resolved)return Error(410,"visual-hit-unavailable");
        VisualResponseSize size;size.Quoted(it->id);size.Quoted(it->segment_id);size.Quoted(seek.basis);
        auto working=size.Reserve(*residency_);
        return VisualBody("{\"hitId\":"+Quote(it->id)+","+Playback(*it,seek)+"}",working);
    }catch(const std::exception&){return Error(503,"visual-search-unavailable");}
}
ApplicationServiceResult VisualSearchApplicationService::Evidence(const Query& raw,const Authorize& authorize,
    EvidenceApplicationService& evidence){
    try{
        if(raw.size()!=2||!raw.count("hitId")||!raw.count("channelId")||Get(raw,"hitId").empty()||Get(raw,"hitId").size()>1024||
            !recording::ValidateRecordingReferenceId(Get(raw,"channelId"),nullptr))return Error(400,"visual-invalid-query");
        const auto channel=Get(raw,"channelId");if(!authorize||!authorize(channel))return Error(403,"recording-channel-forbidden");
        if(!worker_||stopped_)return Error(503,"visual-search-unavailable");
        Flight flight(requests_);if(!flight.admitted)return Error(503,"visual-search-busy");
        recording::memory_diagnostic::Activity visual_request(recording::memory_diagnostic::VisualRequests);
        std::vector<std::string> current;if(!channels_(&current))return Error(503,"visual-search-unavailable");
        if(std::find(current.begin(),current.end(),channel)==current.end())return Error(410,"visual-channel-unavailable");
        const auto index=worker_->Snapshot();if(!index)return Error(503,"visual-index-not-ready");
        const auto id=Get(raw,"hitId");const auto& docs=index->documents();
        const auto it=std::lower_bound(docs.begin(),docs.end(),id,[](const auto& d,const auto& key){return d.id<key;});
        if(it==docs.end()||it->id!=id||it->channel_id!=channel)return Error(410,"visual-hit-unavailable");
        const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(5);
        const auto expired=[&]{return stopped_||std::chrono::steady_clock::now()>=deadline;};
        if(!it->event_id.empty()){
            std::vector<recording::VisualSnapshotEvent> events;
            if(!EventFacts(!options_.snapshot_directory.empty(),{channel},&events,expired))return Error(503,"visual-source-unavailable");
            if(!CurrentEvent(*it,events,source_))return Error(410,"visual-hit-unavailable");
        }
        recording::SearchSeekTarget seek;std::unique_ptr<recording::ResolvedRecordingMedia> media;std::string error;
        if(!source_.Resolve(*it,&seek,&media,&error,expired,deadline))return Error(410,"visual-hit-unavailable");
        recording::SearchDocument hit;hit.id=it->id;hit.channel_id=it->channel_id;hit.segment_id=it->segment_id;
        hit.media_pts=it->media_pts;hit.time_base_num=it->time_base_num;hit.time_base_den=it->time_base_den;
        if(it->utc_ns&&*it->utc_ns<INT64_MAX){hit.start_ns=it->utc_ns;hit.end_ns=*it->utc_ns+1;}
        hit.time_provenance="visual-source-mapping";
        if(!it->event_id.empty())hit.event_ids.push_back(it->event_id);
        return evidence.Create(hit,"visual",it->media_sha256,authorize);
    }catch(...){return Error(503,"evidence-create-failed");}
}
} // namespace ingress
