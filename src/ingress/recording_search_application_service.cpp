#include "recording/recording_shutdown_phase.h"
// 파일 용도: 인증 이후 녹화 검색·스냅샷 재생 요청의 값 파싱과 공개 응답.
#include "ingress/recording_application_service.h"
#include "recording/recording_operation_trace.h"
#include "recording/recording_search_diagnostic.h"
#include "recording/recording_search_reader.h"
#include "recording/recording_search_snapshots.h"
#include <algorithm>
#include <array>
#include <charconv>
#include <cmath>
#include <locale>
#if MEDIA_SERVER_USE_OPENSSL
#include <openssl/evp.h>
#endif
#include <iomanip>
#include <limits>
#include <map>
#include <set>
#include <sstream>
#include <string_view>
namespace ingress {
struct RecordingApplicationService::SearchState {
    // 기존 단일 준비 실행 한도를 유지한다. cursor/seek/evidence는 준비 완료를
    // 기다리지 않고 불변 snapshot을 읽도록 서비스 상태 접근 잠금과 분리한다.
    struct Source {
        // 키 복사 전에 예약한다. 모델의 별도 Model 예약과 snapshot 공유 수명은 그대로다.
        recording::SearchModelResidency::Reservation memory;
        std::vector<std::string> channels;
        bool observations;
        std::shared_ptr<const recording::RecordingSearchModel> model;
        Source(recording::SearchModelResidency::Reservation charge,const std::vector<std::string>& key,bool include)
            :memory(std::move(charge)),channels(key),observations(include){}
        ~Source(){if(model)recording::memory_diagnostic::Current(model->diagnostic_identity(),0);}
    };
    std::mutex preparation_mutex;
    std::array<std::unique_ptr<Source>,2> sources; // [0] 최근 사용, [1] 퇴출 대상
    recording::RecordingSearchSnapshots snapshots{{},true};
    Source* Select(const std::vector<std::string>& channels,bool observations,
                   const std::shared_ptr<recording::SearchModelResidency>& residency) {
        for(std::size_t i=0;i<sources.size();++i) {
            if(sources[i]&&sources[i]->channels==channels&&sources[i]->observations==observations) {
                if(i)std::swap(sources[0],sources[1]);
                return sources[0].get();
            }
        }
        // 최대 두 source만 보유한다. 퇴출은 snapshot의 공유 모델을 수정하지 않는다.
        sources[1].reset();
        std::size_t bytes=sizeof(Source)+channels.size()*sizeof(std::string);
        for(const auto& channel:channels)bytes+=2*(channel.size()+1);
        auto charge=residency->ReserveOwned(bytes,recording::SearchModelResidency::Category::Model);
        if(!charge)return nullptr;
        auto next=std::make_unique<Source>(std::move(*charge),channels,observations);
        sources[1]=std::move(sources[0]);sources[0]=std::move(next);
        return sources[0].get();
    }
};
namespace {
// service mutex 안에서는 고정 timestamp만 기록하고 lock을 푼 뒤 요청 종료 시 출력한다.
struct SearchLock {
    const char* name;const char* held_name;std::uint64_t before,acquired;std::unique_lock<std::mutex> lock;
    SearchLock(std::mutex& mutex,const char* value,const char* held="service-hold"):name(value),held_name(held),before(recording::SearchDiagnostic::Tick()),lock(mutex){acquired=recording::SearchDiagnostic::Tick();}
    ~SearchLock(){const auto end=recording::SearchDiagnostic::Tick();lock.unlock();recording::SearchDiagnostic::CostRow(name,before,acquired);recording::SearchDiagnostic::CostRow(held_name,acquired,end);}
};
using Query=std::unordered_map<std::string,std::string>;
std::string Get(const Query& q,const char* key){const auto it=q.find(key);return it==q.end()?"":it->second;}
std::string Quote(const std::string& value){
    static constexpr char hex[]="0123456789abcdef";std::string out="\"";
    for(unsigned char c:value){if(c=='"'||c=='\\'){out+='\\';out+=static_cast<char>(c);}else if(c<32){out+="\\u00";out+=hex[c>>4];out+=hex[c&15];}else out+=static_cast<char>(c);}return out+'"';
}
ApplicationServiceResult Error(int status,const std::string& reason){
    if(recording::SearchDiagnostic::active)recording::SearchDiagnostic::active->status=status;
    return {status,status==400?"Bad Request":status==403?"Forbidden":status==410?"Gone":"Service Unavailable","{\"error\":"+Quote(reason)+"}"};
}
ApplicationServiceResult Failure(const std::string& error){
    recording::SearchDiagnostic::Reason(error);
    recording::latency::VisualPhase phase(error=="search-source-changed"?"structured-failure-source-changed":error=="search-capacity-exceeded"?"structured-failure-capacity":"structured-failure-other");
    if(error=="search-snapshot-expired"||error=="search-hit-unavailable")return Error(410,error);
    if(error=="search-cursor-binding-mismatch")return Error(403,error);
    if(error=="search-invalid-cursor"||error=="search-invalid-query"||error=="search-invalid-behaviour")return Error(400,error);
    if(error=="search-capacity-exceeded"||error=="search-snapshot-capacity")return Error(503,"search-capacity-exceeded");
    if(error=="search-event-evidence-incomplete")return Error(503,error);
    return Error(503,"recording-search-unavailable");
}
enum class RequestKind { Search, Seek, Evidence };
bool Parse(const Query& raw,RequestKind kind,recording::RecordingSearchQuery* out){
    static const std::set<std::string> keys{"channelIds","startTimeMs","endTimeMs","object","track","event","zone","rule","behaviour","includeUnplaced","limit"};
    const bool hit=kind!=RequestKind::Search;
    for(const auto& entry:raw){
        if(keys.count(entry.first))continue;
        if(hit?(entry.first=="snapshotId"||entry.first=="hitId"):entry.first=="cursor")continue;
        if(kind==RequestKind::Seek&&entry.first=="originalOnly"&&entry.second=="1")continue;
        return false;
    }
    recording::RecordingSearchQuery q;
    const auto list=[&](const char* key,std::vector<std::string>* values){
        const auto it=raw.find(key);if(it==raw.end())return true;if(it->second.empty()||it->second.size()>32*4097)return false;
        std::size_t begin=0;while(begin<=it->second.size()) {const auto end=it->second.find(',',begin);
            values->push_back(it->second.substr(begin,end==std::string::npos?end:end-begin));
            if(values->back().empty()||values->size()>32)return false;if(end==std::string::npos)break;begin=end+1;}return true;
    };
    if(!list("channelIds",&q.channels)||!list("object",&q.objects)||!list("track",&q.tracks)||!list("event",&q.events)||
        !list("zone",&q.zones)||!list("rule",&q.rules)||!list("behaviour",&q.behaviours))return false;
    const auto number=[&](const char* name,std::int64_t* value){const auto text=Get(raw,name);if(text.empty())return false;
        const auto parsed=std::from_chars(text.data(),text.data()+text.size(),*value);return parsed.ec==std::errc{}&&parsed.ptr==text.data()+text.size()&&*value>=0;};
    if(!number("startTimeMs",&q.start_time_ms)||!number("endTimeMs",&q.end_time_ms))return false;
    if(raw.count("limit")){std::int64_t limit=0;if(!number("limit",&limit)||limit>200)return false;q.limit=static_cast<std::size_t>(limit);}
    if(raw.count("includeUnplaced")){const auto value=Get(raw,"includeUnplaced");if(value!="true"&&value!="false")return false;q.include_unplaced=value=="true";}
    if(!hit&&raw.count("cursor")&&Get(raw,"cursor").empty())return false;
    if(hit&&(Get(raw,"snapshotId").empty()||Get(raw,"hitId").empty()))return false;
    return recording::NormalizeSearchQuery(q,out,nullptr);
}
bool Authorized(const recording::RecordingSearchQuery& q,const RecordingApplicationService::ChannelAuthorizer& authorize){
    return authorize&&std::all_of(q.channels.begin(),q.channels.end(),[&](const auto& c){return authorize(c);});
}
// 허용된 출력 buffer 하나를 사용하며 quote·list 출력 전에 무제한 임시 필드·항목을 만들지 않는다.
// 임시 값을 먼저 만든 뒤 4MiB 응답 경계를 검사하는 방식이 아니다.
class SearchJson {
    static constexpr std::size_t cap=4*1024*1024;
    std::string value_;
public:
    SearchJson(){value_.reserve(cap);}
    SearchJson& Raw(std::string_view text){
        if(text.size()>cap-value_.size())throw std::length_error("search-response-limit");
        value_.append(text.data(),text.size());return *this;
    }
    SearchJson& Text(const std::string& text){
        static constexpr char hex[]="0123456789abcdef";Raw("\"");
        for(unsigned char c:text){
            if(c=='"'||c=='\\'){const char escaped[]{'\\',static_cast<char>(c)};Raw({escaped,2});}
            else if(c<32){const char escaped[]{'\\','u','0','0',hex[c>>4],hex[c&15]};Raw({escaped,6});}
            else {const char plain=static_cast<char>(c);Raw({&plain,1});}
        }
        return Raw("\"");
    }
    SearchJson& List(const std::vector<std::string>& values){
        Raw("[");bool first=true;for(const auto& value:values){if(!first)Raw(",");first=false;Text(value);}return Raw("]");
    }
    SearchJson& Decimal(const std::optional<std::int64_t>& value){return value?Text(std::to_string(*value)):Raw("null");}
    std::string Take()&&{return std::move(value_);}
};
std::string Url(const std::string& id){return recording::ValidateOpaqueId(id,nullptr)?"/ops/api/recordings/media/"+id:"";}
}
ApplicationServiceResult RecordingApplicationService::Search(const Query& raw,const std::string& principal,
    const std::string& scope,const ChannelAuthorizer& authorize) const {
    recording::ShutdownPhase structured_probe(recording::ShutdownStage::Structured);
    recording::memory_diagnostic::Activity request_activity(recording::memory_diagnostic::StructuredRequests);
    recording::SearchDiagnostic diagnostic(catalog_.SearchResidency().get());
    try {
        recording::SearchDiagnostic::Stage("parse");
        recording::RecordingSearchQuery query;if(!Parse(raw,RequestKind::Search,&query))return Error(400,"invalid-recording-search-query");
        if(principal.empty()||scope.empty()||!Authorized(query,authorize))return Error(403,"recording-channel-forbidden");
        if(!enabled_)return Error(503,"recording-search-unavailable");
        std::shared_ptr<SearchState> state;
        {
            SearchLock lock(search_mutex_,"service-wait");
            if(!search_state_)search_state_=std::make_shared<SearchState>();
            state=search_state_;
        }
        diagnostic.channels=static_cast<unsigned>(query.channels.size());
        recording::RecordingSearchPage page;std::string error;const auto cursor=Get(raw,"cursor");
        if(!cursor.empty()) {recording::SearchDiagnostic::Stage("snapshot-resume");if(!state->snapshots.Resume(cursor,query,principal,scope,&page,&error))return Failure(error);}
        else {
            recording::memory_diagnostic::Activity preparation_activity(recording::memory_diagnostic::Preparations);
            SearchLock lock(state->preparation_mutex,"preparation-wait","preparation-hold");recording::RecordingSearchReader search(catalog_,reader_);
            // 여러 채널의 확정이 준비 구간과 겹칠 수 있다. 원본 변경만 유한하게 재시도하며
            // 각 시도의 동일한 revision/재생 검증을 통과한 모델만 한 번 게시한다.
            const bool observations=!query.objects.empty()||!query.tracks.empty()||!query.events.empty()||
                !query.zones.empty()||!query.rules.empty()||!query.behaviours.empty();
            auto* selected=state->Select(query.channels,observations,catalog_.SearchResidency());
            if(!selected)return Failure("search-capacity-exceeded");
            auto& source=selected->model;
            recording::SearchSourceBatch retry_capture;
            const std::shared_ptr<const recording::RecordingSearchModel> no_previous;
            bool prepared=false;
            for(unsigned attempt=0;attempt<3;++attempt){
                diagnostic.attempt=attempt;recording::SearchDiagnostic::Stage("refresh");
                const auto prior_model=source?source->diagnostic_identity():0;
                // recordings-only 요청의 Currentness 재시도는 이전 인증과 부분 Capture를 재사용하지 않는다.
                const bool strict_retry=attempt>0 && !observations;
                if(strict_retry) retry_capture={};
                const auto& previous=strict_retry ? no_previous : source;
                bool refreshed=false;
                {recording::SearchDiagnostic::Phase cost("Refresh");
                    refreshed=search.Refresh(query.channels,previous,&source,&error,{},observations,
                                             strict_retry ? nullptr : &retry_capture);}
                recording::memory_diagnostic::Current(prior_model,source?source->diagnostic_identity():0);
                if(!refreshed){
                    if(error=="search-source-changed"){recording::SearchDiagnostic::Reason(error);recording::latency::VisualPhase phase("structured-source-changed");continue;}
                    return Failure(error);
                }
                auto model=source;
                recording::SearchDiagnostic::Stage("event-facts");
                if(!query.behaviours.empty()&&!recording::RecordingSearchReader::WithEventFacts(*model,&model,&error,{},&query))return Failure(error);
                recording::SearchDiagnostic::Stage("with-playback");
                bool playback=false;{recording::SearchDiagnostic::Phase cost("WithPlayback");playback=search.WithPlayback(model,query,&model,&error);}
                if(!playback){
                    if(error=="search-source-changed"){recording::SearchDiagnostic::Reason(error);recording::latency::VisualPhase phase("structured-source-changed");continue;}
                    return Failure(error);
                }
                recording::SearchDiagnostic::Stage("snapshot-begin");
                {recording::SearchDiagnostic::Phase cost("SnapshotBegin");if(!state->snapshots.Begin(model,query,principal,scope,&page,&error))return Failure(error);}
                if(recording::SearchDiagnostic::Attributing())recording::SearchDiagnostic::active->attribution.attempts[attempt].final={};
                prepared=true;break;
            }
            if(!prepared){recording::latency::VisualPhase phase("structured-retries-exhausted");return Failure(error);}
        }
        // 기존 4MiB JSON 허용 범위에서 원래 body·확장 또는 필드 임시 값·wire body가 공존한다.
        // 직렬화 전에 예약하고 transport 소유자에게 이동한다.
        recording::SearchDiagnostic::Stage("currentness-json");
        recording::SearchDiagnostic::Phase response_cost("CurrentnessJson");
        auto response_memory=catalog_.SearchResidency()->ReserveOwned(4ULL*4*1024*1024,recording::SearchModelResidency::Category::Response);
        if(!response_memory)return Failure("search-capacity-exceeded");
        std::map<std::string,bool> availability;
        const auto available=[&](const std::string& channel,const std::string& id){
            if(id.empty()||Url(id).empty())return false;const auto key=std::to_string(channel.size())+":"+channel+id;
            auto it=availability.find(key);if(it!=availability.end())return it->second;
            const bool ok=bool(reader_.ResolveMedia(channel,id));availability.emplace(key,ok);return ok;
        };
        SearchJson json;
        json.Raw("{\"schema\":\"media-server.recording-search.v1\",\"snapshotId\":").Text(page.snapshot_id)
            .Raw(",\"nextCursor\":");
        if(page.next_cursor.empty())json.Raw("null");else json.Text(page.next_cursor);
        // snapshot은 구성원 목록을 결속하며 모든 과거 Raw의 현재 무결성을 보증하지 않는다.
        // 이 제한된 처리 경로는 background scanner를 예약하지 않는다.
        // 실제 반환하는 media는 아래의 기존 항목별 검사를 계속 거친다.
        json.Raw(",\"integrity\":{\"membership\":\"authenticated\",\"coverage\":\"snapshot\",\"unaccessedRaw\":\"not-revalidated-for-response\",\"background\":\"not-scheduled\",\"media\":\"per-item-current-check\"}");
        json.Raw(",\"knownCount\":").Raw(std::to_string(page.known_count))
            .Raw(",\"unplacedCount\":").Raw(std::to_string(page.unplaced_count)).Raw(",\"items\":[");
        bool first=true;
        for(const auto position:page.positions){const auto& d=page.model->documents()[position];
            std::string target=d.playback_segment_id.empty()?d.segment_id:d.playback_segment_id;
            bool playable=available(d.channel_id,target);const bool preferred=target!=d.segment_id;
            if(!playable&&preferred&&available(d.channel_id,d.segment_id)){target=d.segment_id;playable=true;}
            const bool event=target!=d.segment_id;
            if(!first)json.Raw(",");first=false;
            json.Raw("{\"id\":").Text(d.id).Raw(",\"channelId\":").Text(d.channel_id)
                .Raw(",\"kind\":").Text(d.kind==recording::SearchDocumentKind::Observation?"observation":"recording")
                .Raw(",\"segmentId\":").Text(d.segment_id).Raw(",\"observationId\":").Text(d.observation_id)
                .Raw(",\"startTimeNs\":").Decimal(d.start_ns).Raw(",\"endTimeNs\":").Decimal(d.end_ns)
                .Raw(",\"timeProvenance\":").Text(d.time_provenance).Raw(",\"uncertaintyNs\":").Decimal(d.uncertainty_ns)
                .Raw(",\"object\":").Text(d.object).Raw(",\"track\":").Text(d.track_id)
                .Raw(",\"eventIds\":").List(d.event_ids).Raw(",\"zoneIds\":").List(d.zone_ids).Raw(",\"ruleIds\":").List(d.rule_ids)
                .Raw(",\"playable\":").Raw(playable?"true":"false").Raw(",\"playbackUrl\":").Text(playable?Url(target):"")
                .Raw(",\"preferredEventId\":").Text(event?d.playback_event_id:"")
                .Raw(",\"selectionReason\":").Text(event?"event-priority":preferred?"original-fallback":"original")
                .Raw(",\"unavailableReason\":").Text(playable?"":target.empty()?"unresolved-original":catalog_.IsDeletedSegmentId(target)?"deleted":"media-unavailable").Raw("}");
        }
        json.Raw("],\"appliedQuery\":{\"channelIds\":").List(query.channels)
            .Raw(",\"startTimeMs\":").Raw(std::to_string(query.start_time_ms)).Raw(",\"endTimeMs\":").Raw(std::to_string(query.end_time_ms))
            .Raw(",\"limit\":").Raw(std::to_string(query.limit)).Raw(",\"includeUnplaced\":").Raw(query.include_unplaced?"true":"false")
            .Raw(",\"object\":").List(query.objects).Raw(",\"track\":").List(query.tracks).Raw(",\"event\":").List(query.events)
            .Raw(",\"zone\":").List(query.zones).Raw(",\"rule\":").List(query.rules).Raw(",\"behaviour\":").List(query.behaviours)
            .Raw("},\"searchBasis\":{\"kind\":\"structured-query-snapshot\",\"snapshotId\":").Text(page.snapshot_id)
            .Raw(",\"statisticsScope\":\"query-matches\"}}");
        if(!Authorized(query,authorize))return Error(403,"recording-channel-forbidden");
        diagnostic.status=200;
        return {200,"OK",std::move(json).Take(),std::move(*response_memory)};
    }catch(const std::bad_alloc&){diagnostic.exception="bad-alloc";return Error(503,"recording-search-unavailable");}
    catch(const std::length_error&){diagnostic.exception="length-error";return Error(503,"recording-search-unavailable");}
    catch(const recording::RecordingRetainedReadError&){diagnostic.exception="retained-read";return Error(503,"recording-search-unavailable");}
    catch(const recording::RecordingResourceUnavailable&){diagnostic.exception="resource";return Error(503,"recording-search-unavailable");}
    catch(const std::exception&){diagnostic.exception="std-exception";return Error(503,"recording-search-unavailable");}
}
// 결속은 권한을 부여하지 않는다. 매 Range에서 동일 원본·시계·샘플인지 대조한다.
static std::string TimelineBinding(const std::string& channel, std::int64_t utc,
                                   const recording::TimelineSeekTarget& result) {
#if MEDIA_SERVER_USE_OPENSSL
    const auto& location = result.location;
    const auto& mapping = *location.mapping;
    std::ostringstream text;
    text.imbue(std::locale::classic());
    text << std::setprecision(std::numeric_limits<double>::max_digits10)
         << "timeline-v1 " << Quote(channel) << ' ' << utc << ' ' << Quote(location.store_id)
         << ' ' << Quote(location.segment_id) << ' ' << Quote(result.source_id)
         << ' ' << Quote(result.checksum_sha256) << ' ' << location.order_sequence
         << ' ' << Quote(location.media_epoch_id) << ' ' << location.media_pts
         << ' ' << location.time_base_num << ' ' << location.time_base_den
         << ' ' << Quote(mapping.mapping_id) << ' ' << Quote(mapping.provenance) << ' ' << Quote(mapping.reason)
         << ' ' << mapping.start_pts << ' ' << *mapping.end_pts
         << ' ' << *mapping.utc_start_ns << ' ' << *mapping.utc_end_ns << ' ' << *mapping.uncertainty_ns
         << ' ' << result.target.sample_ordinal << ' ' << result.target.seconds
         << ' ' << result.target.frame_duration_seconds;
    if (!text) return {};
    const auto bytes = text.str();
    unsigned char digest[EVP_MAX_MD_SIZE];
    unsigned int length = 0;
    if (EVP_Digest(bytes.data(), bytes.size(), digest, &length, EVP_sha256(), nullptr) != 1 || length != 32) return {};
    static constexpr char hex[] = "0123456789abcdef";
    std::string value;
    for (unsigned i = 0; i < length; ++i) {
        value += hex[digest[i] >> 4];
        value += hex[digest[i] & 15];
    }
    return value;
#else
    (void)channel; (void)utc; (void)result;
    return {};
#endif
}

ApplicationServiceResult RecordingApplicationService::TimelineSeek(
    const Query& raw, const ChannelAuthorizer& authorize, const std::function<bool()>& cancelled,
    std::shared_ptr<const recording::ResolvedRecordingMedia>* media) const {
    if (media) media->reset();
    const auto channel = Get(raw,"channelId"), time = Get(raw,"utcNs"), expected = Get(raw,"binding");
    std::int64_t utc = 0;
    const auto parsed = std::from_chars(time.data(), time.data()+time.size(), utc);
    if (raw.size() != (media ? 3U : 2U) || channel.empty() || channel.size()>256 ||
        channel.find('\0') != std::string::npos || parsed.ec != std::errc{} ||
        parsed.ptr != time.data()+time.size() || utc < 0 || std::to_string(utc) != time ||
        (media && (expected.size()!=64 || expected.find_first_not_of("0123456789abcdef")!=std::string::npos)))
        return Error(400,"timeline-query");
    if (!authorize || !authorize(channel)) return Error(403,"timeline-forbidden");
    try {
        recording::RecordingSearchReader search(catalog_,reader_);
        recording::TimelineSeekTarget result;
        std::string reason;
        if (!search.TimelineSeek(channel,utc,&result,&reason,cancelled)) {
            if (media) return Error(410,"timeline-source-changed");
            static const std::set<std::string> reasons{"timeline-gap","timeline-ambiguous","timeline-unknown",
                "timeline-uncertain","timeline-inexact","timeline-frame-unavailable","timeline-source-changed","seek-cancelled"};
            if (!reasons.count(reason)) return Error(503,"timeline-unavailable");
            return {200,"OK","{\"seekAvailable\":false,\"reason\":"+Quote(reason)+"}"};
        }
        const auto& m = result.location.mapping;
        const auto& t = result.target;
        if (!m || !m->end_pts || !m->utc_start_ns || !m->utc_end_ns || !m->uncertainty_ns ||
            *m->uncertainty_ns < 0 || !result.media || !std::isfinite(t.seconds) || t.seconds < 0 ||
            !std::isfinite(t.frame_duration_seconds) || t.frame_duration_seconds <= 0 ||
            (cancelled && cancelled())) return Error(503,"timeline-unavailable");
        const auto binding = TimelineBinding(channel,utc,result);
        if (binding.empty()) return Error(503,"timeline-unavailable");
        if (media) {
            if (binding != expected) return Error(410,"timeline-source-changed");
            *media = std::move(result.media);
            return {200,"OK","{}"};
        }
        std::ostringstream out;
        out.imbue(std::locale::classic());
        out << std::setprecision(std::numeric_limits<double>::max_digits10)
            << "{\"seekAvailable\":true,\"channelId\":" << Quote(channel) << ",\"utcNs\":" << Quote(time)
            << ",\"segmentId\":" << Quote(result.location.segment_id) << ",\"binding\":" << Quote(binding)
            << ",\"provenance\":" << Quote(m->provenance) << ",\"uncertaintyNs\":" << Quote(std::to_string(*m->uncertainty_ns))
            << ",\"targetSeconds\":" << t.seconds << ",\"frameDurationSeconds\":" << t.frame_duration_seconds << '}';
        return {200,"OK",out.str()};
    } catch (const std::exception&) {
        if (media) media->reset();
        return Error(503,"timeline-unavailable");
    }
}

ApplicationServiceResult RecordingApplicationService::SearchSeek(const Query& raw,const std::string& principal,
    const std::string& scope,const ChannelAuthorizer& authorize) const {
    try {
        recording::RecordingSearchQuery query;if(!Parse(raw,RequestKind::Seek,&query))return Error(400,"invalid-recording-search-query");
        if(principal.empty()||scope.empty()||!Authorized(query,authorize))return Error(403,"recording-channel-forbidden");
        if(!enabled_)return Error(503,"recording-search-unavailable");
        std::shared_ptr<SearchState> state;
        {
            SearchLock lock(search_mutex_,"service-wait");
            if(!search_state_)search_state_=std::make_shared<SearchState>();
            state=search_state_;
        }
        std::shared_ptr<const recording::RecordingSearchModel> model;std::size_t position=0;std::string error;
        if(!state->snapshots.ResolveHit(Get(raw,"snapshotId"),Get(raw,"hitId"),query,principal,scope,&model,&position,&error))return Failure(error);
        const auto& d=model->documents()[position];
        const bool original_only=raw.count("originalOnly")!=0;
        std::string target=original_only||d.playback_segment_id.empty()?d.segment_id:d.playback_segment_id;
        auto media=reader_.ResolveMedia(d.channel_id,target);
        if(!media&&target!=d.segment_id){target=d.segment_id;media=reader_.ResolveMedia(d.channel_id,target);}
        recording::SearchSeekTarget seek;bool located=false;recording::RecordingSearchReader search(catalog_,reader_);
        if(media&&d.media_pts){
            // 명시한 원본은 현재 열린 핸들에서 V2 프레임 근거도 검증한다. 기본 요청의 탐색 범위는 유지한다.
            if(target==d.segment_id)located=search.SourceSeek(d.channel_id,d.segment_id,*d.media_pts,d.time_base_num,d.time_base_den,
                                                           &seek,&error,original_only?media.get():nullptr);
            else if(!d.playback_job_id.empty()){
                const __int128 ns=static_cast<__int128>(*d.media_pts)*d.time_base_num*1000000000;
                if(d.time_base_den>0&&ns%d.time_base_den==0&&ns/d.time_base_den>=0&&ns/d.time_base_den<=std::numeric_limits<std::int64_t>::max())
                    located=search.DerivedSeek(d.channel_id,d.playback_job_id,d.segment_id,target,static_cast<std::int64_t>(ns/d.time_base_den),&seek,&error);
            }
        }
        std::ostringstream out;out<<std::setprecision(17)<<"{\"hitId\":"<<Quote(d.id)<<",\"playable\":"<<(media?"true":"false")
            <<",\"playbackUrl\":"<<Quote(media?Url(target):"")<<",\"seekAvailable\":"<<(located?"true":"false")<<",\"targetSeconds\":";
        if(located)out<<seek.seconds;else out<<"null";
        out<<",\"frameDurationSeconds\":";if(located)out<<seek.frame_duration_seconds;else out<<"null";
        out<<",\"reason\":"<<Quote(located?"":!media?"media-unavailable":"seek-unavailable")<<",\"timeBasis\":"<<Quote(located?seek.basis:"")<<'}';
        return {200,"OK",out.str()};
    }catch(const std::exception&){return Error(503,"recording-search-unavailable");}
}
ApplicationServiceResult RecordingApplicationService::SearchEvidence(const Query& raw,const std::string& principal,
    const std::string& scope,const ChannelAuthorizer& authorize,bool observations) const {
    const char* stage="search-query";
    try {
        recording::RecordingSearchQuery query;
        if(!Parse(raw,RequestKind::Evidence,&query))return Error(400,"invalid-recording-search-query");
        if(principal.empty()||scope.empty()||!Authorized(query,authorize))return Error(403,"recording-channel-forbidden");
        if(!enabled_||!evidence_)return EvidenceUnavailable();
        stage="search-snapshot";
        std::shared_ptr<SearchState> state;
        {SearchLock lock(search_mutex_,"service-wait");state=search_state_;}
        if(!state)return Error(410,"search-snapshot-expired");
        std::shared_ptr<const recording::RecordingSearchModel> model;std::size_t position=0;std::string error;
        if(!state->snapshots.ResolveHit(Get(raw,"snapshotId"),Get(raw,"hitId"),query,principal,scope,&model,&position,&error))
            return error=="search-invalid-snapshot"?Error(400,error):Failure(error);
        const auto& hit=model->documents()[position];
        if(observations&&(hit.analysis_namespace.empty()||hit.track_id.empty()))return Error(400,"review-analysis-target-required");
        stage="builder-dispatch";
        return evidence_->Create(hit,"structured","",authorize,observations);
    }catch(...){recording::EvidenceFailure diagnostic;diagnostic.Note(stage,"evidence-exception",true);
        recording::TraceEvidenceFailure(diagnostic,"evidence-create-failed");return Error(503,"evidence-create-failed");}
}
} // namespace ingress
