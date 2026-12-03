#include "recording/recording_frame_proof.h"
#include "recording/recording_operation_trace.h"
// 파일 용도: 원본 참조와 검색의 UTC/PTS를 결합한다. 검색 결과를 파일 재생 증명으로 사용하지 않는다.
#include "recording/recording_search_reader.h"
#include "recording/recording_search_diagnostic.h"
#include <limits>
#include <algorithm>
#include <map>
#include <set>
#include <tuple>
#include <sys/stat.h>
#include "recording/recording_file_evidence.h"
#include "recording/recording_derived_remux.h"
#include "ingress/event_storage_application_service.h"

namespace recording {
namespace {
template<class Evidence> bool NativeSeek(const Evidence& evidence,std::int64_t ns,SearchSeekTarget* output,std::string* error,
    const std::function<bool()>& expired){
    const auto unavailable=[&](const char* reason){if(error)*error=reason;return false;};
    const typename std::decay_t<decltype(evidence.samples)>::value_type* selected=nullptr;
    for(const auto& sample:evidence.samples)if(sample.original_pts_ns==ns){
        if(selected)return unavailable("seek-unavailable-ambiguous-sample");
        selected=&sample;
    }
    if(!selected)for(const auto& sample:evidence.samples){
        const __int128 position=(static_cast<__int128>(ns)-evidence.writer_origin_ns)*evidence.timescale;
        const __int128 start=static_cast<__int128>(sample.native_pts)*1000000000;
        const __int128 end=(static_cast<__int128>(sample.native_pts)+sample.native_duration)*1000000000;
        if(start<=position&&position<end){
            if(selected)return unavailable("seek-unavailable-ambiguous-sample");
        selected=&sample;
        }
    }
    if(!selected||selected->native_pts<evidence.edit_media_time)return unavailable("seek-unavailable-outside-file");
    SearchSeekTarget result;
    result.seconds=static_cast<double>(selected->native_pts-evidence.edit_media_time)/evidence.timescale;
    result.frame_duration_seconds=static_cast<double>(selected->native_duration)/evidence.timescale;
    result.sample_ordinal=selected->ordinal;result.basis="verified-native-file-presentation";
    if(expired())return unavailable("seek-cancelled");
    *output=std::move(result);if(error)error->clear();return true;
}
// 검색의 정확한 PTS 우선 규칙에 더해, 타임라인은 원본과 파일 양쪽에서
// 오차 폐구간 전체가 동일한 한 프레임에 속해야 한다. track tick으로 반올림하지 않는다.
template<class Evidence>
bool CoversTimelineFrame(const Evidence& file, const RecordingLocationCandidate& location,
        std::int64_t ns, std::int64_t radius, std::uint64_t ordinal) {
    const __int128 low = static_cast<__int128>(ns) - radius;
    const __int128 high = static_cast<__int128>(ns) + radius;
    const __int128 native_low = (low - file.writer_origin_ns) * file.timescale;
    const __int128 native_high = (high - file.writer_origin_ns) * file.timescale;
    bool found = false;
    for (const auto& sample : file.samples) {
        if (sample.original_duration_ns <= 0) return false;
        const __int128 start = sample.original_pts_ns;
        const __int128 end = start + sample.original_duration_ns;
        const __int128 native_start = static_cast<__int128>(sample.native_pts) * 1000000000;
        const __int128 native_end = native_start + static_cast<__int128>(sample.native_duration) * 1000000000;
        if (sample.ordinal != ordinal) {
            if ((low < end && high >= start) || (native_low < native_end && native_high >= native_start))
                return false;
            continue;
        }
        const __int128 mapping_start = static_cast<__int128>(location.mapping->start_pts) *
            location.time_base_num * 1000000000;
        if (found || start * location.time_base_den < mapping_start || low < start || high >= end ||
            native_low < native_start || native_high >= native_end) return false;
        found = true;
    }
    return found;
}
bool SameFileState(const struct stat& a,const struct stat& b){
    if(!S_ISREG(a.st_mode)||!S_ISREG(b.st_mode)||a.st_dev!=b.st_dev||a.st_ino!=b.st_ino||a.st_size!=b.st_size||
        a.st_nlink!=b.st_nlink||a.st_mode!=b.st_mode||a.st_uid!=b.st_uid||a.st_gid!=b.st_gid)return false;
#ifdef __APPLE__
    return a.st_mtimespec.tv_sec==b.st_mtimespec.tv_sec&&a.st_mtimespec.tv_nsec==b.st_mtimespec.tv_nsec&&
        a.st_ctimespec.tv_sec==b.st_ctimespec.tv_sec&&a.st_ctimespec.tv_nsec==b.st_ctimespec.tv_nsec;
#else
    return a.st_mtim.tv_sec==b.st_mtim.tv_sec&&a.st_mtim.tv_nsec==b.st_mtim.tv_nsec&&
        a.st_ctim.tv_sec==b.st_ctim.tv_sec&&a.st_ctim.tv_nsec==b.st_ctim.tv_nsec;
#endif
}
void Locate(SearchDocument& d, const ConsumerReferenceResolution& resolution) {
    if (resolution.exact.size() != 1 || !resolution.unindexed.empty()) {
        d.unavailable_reason = resolution.exact.size() > 1 ? "ambiguous-original" :
            (!resolution.unindexed.empty() ? "sample-index-cap" : resolution.reason);
        if (d.unavailable_reason.empty()) d.unavailable_reason = "unresolved-original";
        return;
    }
    const auto& resolved = resolution.exact.front();
    const auto& location = resolved.location;
    if (location.state != RecordingLocationState::Single || location.candidates.size() != 1) {
        d.unavailable_reason = "unresolved-location";return;
    }
    const auto& candidate = location.candidates.front();
    d.source_id=resolved.original.segment.source_id;d.store_id=resolved.original.segment.store_id;
    d.media_epoch_id=resolved.original.segment.media_epoch_id;
    d.segment_id = candidate.segment_id;d.media_pts = candidate.media_pts;
    d.time_base_num = candidate.time_base_num;d.time_base_den = candidate.time_base_den;
    d.unavailable_reason = "media-not-checked";
    if (!candidate.mapping) return;
    const auto& mapping = *candidate.mapping;
    d.time_provenance = mapping.provenance;d.uncertainty_ns = mapping.uncertainty_ns;
    if (location.has_unknown || mapping.provenance == "unknown" || !mapping.utc_start_ns ||
        !mapping.utc_end_ns || !mapping.end_pts || candidate.time_base_num <= 0 || candidate.time_base_den <= 0) return;
    const __int128 numerator = (static_cast<__int128>(candidate.media_pts) - mapping.start_pts) *
        candidate.time_base_num * 1000000000;
    if (numerator % candidate.time_base_den) {d.unavailable_reason="unrepresentable-utc-time";return;}
    const auto ns = static_cast<__int128>(*mapping.utc_start_ns) + numerator / candidate.time_base_den;
    if (ns < 0 || ns < *mapping.utc_start_ns || ns >= *mapping.utc_end_ns ||
        ns >= std::numeric_limits<std::int64_t>::max()) return;
    d.start_ns = static_cast<std::int64_t>(ns);d.end_ns = *d.start_ns + 1;
}
}

bool RecordingSearchReader::Refresh(const std::vector<std::string>& channels,
    const std::shared_ptr<const RecordingSearchModel>& previous,
    std::shared_ptr<const RecordingSearchModel>* output, std::string* error, SearchModelLimits limits, bool include_observations, SearchSourceBatch* retry_capture) const {
    bool sharing=true;
#ifdef RECORDING_SEARCH_TESTING
    sharing=search_projection_reuse_test_enabled;
#endif
    const bool ok=RefreshImpl(channels,previous,output,error,limits,include_observations,retry_capture,sharing);
    if(SearchDiagnostic::Attributing()){
        auto& d=SearchDiagnostic::active->attribution;
        if(ok)d.attempts[SearchDiagnostic::active->attempt].final={};
        else if(error&&*error=="search-source-changed"&&!d.attempts[SearchDiagnostic::active->attempt].final.site)d.loss=true;
    }
    return ok;
}
bool RecordingSearchReader::RefreshImpl(const std::vector<std::string>& channels,
    const std::shared_ptr<const RecordingSearchModel>& previous,
    std::shared_ptr<const RecordingSearchModel>* output,std::string* error,SearchModelLimits limits,
    bool include_observations,SearchSourceBatch* retry_capture,bool allow_document_sharing) const {
    if (!output) {if(error)*error="search-invalid-output";return false;}
    if(!limits.residency)limits.residency=catalog_.SearchResidency();
    if(SearchDiagnostic::Attributing())SearchDiagnostic::active->attribution.attempts[SearchDiagnostic::active->attempt].final={};
    SearchSourceBatch batch;
    {SearchDiagnostic::Phase cost("Capture");if (!catalog_.CaptureSearchSourceImpl(channels, previous.get(), &batch, error, limits, include_observations, retry_capture,true,allow_document_sharing)) {if(retry_capture)*retry_capture=SearchSourceBatch{};return false;}}
    if(retry_capture)*retry_capture=SearchSourceBatch{};

#ifdef RECORDING_SEARCH_TESTING
    if(search_after_capture_test)search_after_capture_test();
#endif
    // 준비 순서만 동일 원본 표본별로 묶는다. 출력 위치와 검색 정렬은 바꾸지 않는다.
    // 단일 entry만 유지하며 요청 간 재사용하지 않는다. 아래 revision 재검증은 그대로 수행한다.
    using OriginalKey=std::tuple<std::string,std::string,std::string,std::uint64_t,std::string,std::uint64_t,std::uint64_t>;
    const auto originalKey=[](const auto& pending)->std::optional<OriginalKey> {
        const auto& ref=pending.reference;
        if(ref.association_quality!="timestamp-match"||!ref.original)return std::nullopt;
        const auto& original=*ref.original;
        return OriginalKey{ref.channel_id,ref.source_id,original.source_generation,original.generation_order,
            original.track_id,original.ordinal,original.pts_ns};
    };
    std::sort(batch.pending.begin(),batch.pending.end(),[&](const auto& a,const auto& b){return originalKey(a)<originalKey(b);});
    std::optional<OriginalKey> last_original;ConsumerReferenceResolution resolution;
    SearchDiagnostic::Stage("reference-resolution");
    for (const auto& pending : batch.pending) {
        const auto& ref=pending.reference;const auto key=originalKey(pending);
        if(!key||key!=last_original) {
            if (!reader_.ResolveConsumerReference(ref, &resolution, error)) return false;
            last_original=key;
        }
        Locate(batch.delta.upserts.at(pending.document_index), resolution);
    }
    bool current=catalog_.ValidateSearchSource(batch,error);
    bool retention_delta=!include_observations;
#ifdef RECORDING_SEARCH_TESTING
    retention_delta=retention_delta&&search_retention_delta_test_enabled;
#endif
    if(!current&&retention_delta) {
        SearchDiagnostic::Phase cost("RetentionRebase");
        current=catalog_.RebaseRetentionSearchSource(&batch,limits,error);
    }
    if (!current) {
        if(retry_capture&&!include_observations&&batch.rebuild&&error&&*error=="search-source-changed")
            {batch.memory.DiagnosticCategory(SearchModelResidency::Category::RetryBatch);*retry_capture=std::move(batch);}
        return false;
    }
    if (!batch.rebuild && previous && batch.delta.upserts.empty() && batch.delta.removed_ids.empty()) {
        SearchDiagnostic::CostRow("RefreshReuse",SearchDiagnostic::Tick(),SearchDiagnostic::Tick());*output = previous;if(error)error->clear();return true;
    }
    std::shared_ptr<const RecordingSearchModel> next;
    SearchDiagnostic::Stage(batch.rebuild?"model-build":"model-delta");
    SearchDiagnostic::Phase build_cost(batch.rebuild?"BuildOwned":"ApplyDelta");
    const bool built = !batch.shared_documents_.empty() ? RecordingSearchModel::BuildShared(
        batch.delta.upserts,batch.shared_documents_,previous.get(),batch.delta.source_instance,batch.delta.revision,&next,error,limits) : batch.rebuild ? (batch.append_order_hint&&previous ?
        RecordingSearchModel::BuildOwnedAppend(std::move(batch.delta.upserts),*previous,
            batch.delta.source_instance,batch.delta.revision,&next,error,limits) :
        RecordingSearchModel::BuildOwned(std::move(batch.delta.upserts),
            batch.delta.source_instance, batch.delta.revision, &next, error, limits)) :
        RecordingSearchModel::ApplyDelta(*previous, batch.delta, &next, error, limits);
    // 정렬/복사 동안 발생한 원본 상태 변경도 완료 직전에 거부한다.
    if(!built) {
        if(!batch.shared_documents_.empty()) {
            // 선택적 BuildShared 실패만 이 분기로 들어온다. 위의 Capture·authority·
            // currentness 실패는 각각의 기존 오류를 유지한다.
            batch=SearchSourceBatch{};
#ifdef RECORDING_SEARCH_TESTING
            ++search_projection_work_test[3];
#endif
            return RefreshImpl(channels,previous,output,error,limits,include_observations,retry_capture,false);
        }
        return false;
    }
    // currentness가 확인될 때까지 이미 비용을 계산한 reference 용량만 유지한다.
    // 추가 할당·reservation이나 공개된 model의 변경은 없다.
    const bool span_capacity=retry_capture&&!include_observations&&batch.rebuild&&
        next.use_count()==1&&!batch.segment_spans_.empty()&&!next->shared_documents_.empty()&&
        batch.shared_documents_.capacity()>=next->shared_documents_.size();
    batch.shared_documents_.clear();
    if(!span_capacity){std::vector<std::shared_ptr<const SearchDocument>>{}.swap(batch.shared_documents_);batch.sharing_memory_={};}
#ifdef RECORDING_SEARCH_TESTING
    if(search_after_build_test)search_after_build_test();
#endif
    if(!SearchDiagnostic::AfterBuild([&]{return catalog_.ValidateSearchSource(batch,error);})) {
        // 아직 공개하지 않고 단독 소유한 이 source model만 회수할 수 있다.
        // WithPlayback·event projection이나 공개 snapshot은 이 경로에 들어오지 않는다.
        // 과거 revision은 절대 허용하지 않는다. retry는 현재 raw 전체를 다시 순회·인증하고
        // span을 사용하기 전에 현재 lifecycle을 확인한다.
        if(retry_capture&&!include_observations&&batch.rebuild&&!next->shared_documents_.empty()&&error&&*error=="search-source-changed") {
            bool restored=span_capacity;
            const auto count=next->shared_documents_.size();std::size_t total=0;
            // prefix range는 기존 span 개수를 재사용한다. segment grouping 복구만을 위해
            // 모든 Mapping 문서를 다시 정렬하지 않는다.
            if(restored)for(auto& [id,span]:batch.segment_spans_){
                (void)id;
                if(span.count>count-total||span.shared_count>count-total-span.count){restored=false;break;}
                const auto size=span.count+span.shared_count;
                span.begin=0;span.count=size;span.shared_begin=total;span.shared_count=0;total+=size;
            }
            restored=restored&&total==count;
            if(restored){
                batch.shared_documents_.resize(count); // within existing capacity
                for(const auto& document:next->shared_documents_){
                    const auto found=batch.segment_spans_.find(document->segment_id);
                    if(found==batch.segment_spans_.end()||found->second.shared_count==found->second.count){restored=false;break;}
                    auto& span=found->second;
                    batch.shared_documents_[span.shared_begin+span.shared_count++]=document;
                }
            }
            if(restored)for(auto& entry:batch.segment_spans_)entry.second.count=0;
            else {
                // metadata가 불완전하면 기존 전체 decode fallback을 유지한다.
                // 부분 range를 사용하거나 추가 reference 배열을 보관하지 않는다.
                std::vector<std::shared_ptr<const SearchDocument>>{}.swap(batch.shared_documents_);batch.sharing_memory_={};
                batch.retry_model_=next;batch.segment_spans_.clear();
            }
            batch.memory.DiagnosticCategory(SearchModelResidency::Category::RetryBatch);*retry_capture=std::move(batch);
        } else if(retry_capture&&!include_observations&&batch.rebuild&&!batch.segment_spans_.empty()&&
           error&&*error=="search-source-changed"&&next.use_count()==1){
            auto owned=std::const_pointer_cast<RecordingSearchModel>(std::move(next));
            batch.delta.upserts=std::move(owned->documents_);
            // Build가 vector를 정렬했다. 연속된 segment group을 복구하며 다음 Build가
            // 공개 시간·channel·ID 순서를 기존과 동일하게 복원한다.
            std::sort(batch.delta.upserts.begin(),batch.delta.upserts.end(),[](const auto& a,const auto& b){
                return std::tie(a.segment_id,a.id)<std::tie(b.segment_id,b.id);
            });
            for(auto& entry:batch.segment_spans_){entry.second.begin=0;entry.second.count=0;}
            for(std::size_t i=0;i<batch.delta.upserts.size();++i){
                const auto found=batch.segment_spans_.find(batch.delta.upserts[i].segment_id);
                if(found!=batch.segment_spans_.end()){
                    if(!found->second.count)found->second.begin=i;
                    ++found->second.count;
                }
            }
            {batch.memory.DiagnosticCategory(SearchModelResidency::Category::RetryBatch);*retry_capture=std::move(batch);}
        }
        return false;
    }
    std::vector<std::shared_ptr<const SearchDocument>>{}.swap(batch.shared_documents_);batch.sharing_memory_={};
    if(allow_document_sharing&&!include_observations&&next.use_count()==1)
        std::const_pointer_cast<RecordingSearchModel>(next)->PromoteSourceStorage(limits);
    return catalog_.PublishSearchMembership(batch,std::move(next),output,error);
}
bool RecordingSearchReader::WithEventFacts(const RecordingSearchModel& source,
    std::shared_ptr<const RecordingSearchModel>* output, std::string* error, SearchModelLimits limits,
    const RecordingSearchQuery* query) {
    if (!output) {if(error)*error="search-invalid-output";return false;}
    if(!limits.residency)limits.residency=source.residency();
    try {
        auto workspace=limits.residency?limits.residency->Reserve(limits.max_bytes,SearchModelResidency::Category::Preparation):std::shared_ptr<void>{};
        if(limits.residency&&!workspace){if(error)*error="search-capacity-exceeded";return false;}
        RecordingSearchMatches candidates;
        if(query) {
            if(!source.BehaviourCandidates(*query,&candidates,error))return false;
        } else for(std::size_t i=0;i<source.documents().size();++i)candidates.positions.push_back(i);
        // 질의가 배제한 행은 요청 전용 사본에 복사하지 않는다. 공유 source와 기존 snapshot은
        // 불변이며, query가 없는 기존 전체 enrichment 호출은 그대로 모든 행을 소비한다.
        std::vector<SearchDocument> documents;
        std::size_t bytes=0;
        std::map<std::string,std::vector<std::size_t>> channels;
        for(const auto position:candidates.positions){
            const auto& input=source.documents().at(position);
            // 채널 결합 map/node/key/position과 복사할 DTO를 할당 전에 제한한다.
            const auto join=256+2*input.channel_id.capacity();
            if(bytes>limits.max_bytes||join>limits.max_bytes-bytes) {if(error)*error="search-capacity-exceeded";return false;}
            bytes+=join;
            auto anticipated=bytes;
            if(!AccountOwnedSearchDocument(input,&anticipated,limits.max_bytes)) {if(error)*error="search-capacity-exceeded";return false;}
            auto copy=input;copy.event_facts.clear();
            if(!AppendOwnedSearchDocument(&documents,std::move(copy),&bytes,limits)) {if(error)*error="search-capacity-exceeded";return false;}
            auto& document=documents.back();
            if(!document.event_ids.empty())channels[document.channel_id].push_back(documents.size()-1);
        }
        for(const auto& channel:channels) {
            // QueryEventRecords의 기존8MiB facts envelope와 adapter의 이동 전 배열을
            // 같은 공유 owner에 먼저 예약한다. 정렬 조회로 별도 by_id 전체 사본을 없앤다.
            auto facts_memory=limits.residency?limits.residency->Reserve(2*8*1024*1024,SearchModelResidency::Category::Preparation):std::shared_ptr<void>{};
            if(limits.residency&&!facts_memory){if(error)*error="search-capacity-exceeded";return false;}
            std::vector<ingress::EventSearchApplicationFact> facts;
            if(!ingress::ReadEventSearchFactsForApplication(channel.first,&facts,error))return false;
            std::sort(facts.begin(),facts.end(),[](const auto& a,const auto& b){return a.event_id<b.event_id;});
            for(std::size_t i=1;i<facts.size();++i)if(facts[i-1].event_id==facts[i].event_id) {
                const auto& old=facts[i-1];const auto& fact=facts[i];
                if(std::tie(old.channel_id,old.track_id,old.stream_epoch_id,old.event_type,old.scenario_name)!=
                   std::tie(fact.channel_id,fact.track_id,fact.stream_epoch_id,fact.event_type,fact.scenario_name)) {
                    if(error)*error="search-event-evidence-conflict";
                    return false;
                }
            }
            for(const auto index:channel.second) {
                auto& d=documents[index];
                for(const auto& id:d.event_ids) {
                    const auto found=std::lower_bound(facts.begin(),facts.end(),id,[](const auto& f,const auto& key){return f.event_id<key;});
                    if(found==facts.end()||found->event_id!=id)continue;
                    const auto& fact=*found;
                    if(fact.channel_id!=d.channel_id || (!d.track_id.empty()&&d.track_id!=std::to_string(fact.track_id)&&d.track_id!="track-"+std::to_string(fact.track_id)) ||
                        (!d.stream_epoch_id.empty()&&d.stream_epoch_id!=fact.stream_epoch_id))continue;
                    // 입력 facts는 별도 원본이다. 복사/재할당 중 old+new 목록과 문자열을 선계상한다.
                    std::size_t extra=4*sizeof(SearchEventFact);
                    for(const auto* text:{&fact.event_id,&fact.event_type,&fact.scenario_name}) {
                        if(text->capacity()>(SIZE_MAX-extra)/4-1) {if(error)*error="search-capacity-exceeded";return false;}
                        extra+=4*(text->capacity()+1);
                    }
                    if(bytes>limits.max_bytes||extra>limits.max_bytes-bytes) {if(error)*error="search-capacity-exceeded";return false;}
                    bytes+=extra;
                    d.event_facts.push_back({fact.event_id,fact.event_type,fact.scenario_name});
                }
            }
        }
        return RecordingSearchModel::BuildOwned(std::move(documents),source.source_instance(),source.revision(),output,error,limits);
    } catch(const std::bad_alloc&) {if(error)*error="search-capacity-exceeded";return false;}
      catch(const std::length_error&) {if(error)*error="search-capacity-exceeded";return false;}
}
bool RecordingSearchReader::PlaybackCandidates(const RecordingSearchModel& model,const RecordingSearchQuery& input,
    std::vector<SearchPlaybackCandidate>* output,std::string* error,SearchSourceBatch* proof) const {
    if(!output){if(error)*error="search-invalid-output";return false;}
    RecordingSearchQuery query;if(!NormalizeSearchQuery(input,&query,error))return false;
    SearchSourceBatch guard;
    if(!catalog_.CaptureSearchSource(query.channels,&model,&guard,error,{},model.source_instance().rfind("recordings:",0)!=0))return false;
    if(guard.rebuild||!guard.delta.upserts.empty()||!guard.delta.removed_ids.empty()){if(error)*error="search-source-changed";return false;}
    SearchDiagnostic::Stage("playback-candidates");
    try {
        std::vector<SearchPlaybackCandidate> candidates;
        for(const auto& channel:query.channels) {
            RecordingTimelineResult timeline;
            if(!reader_.QuerySearchEventTimeline(channel,query.start_time_ms,query.end_time_ms,&timeline,error))return false;
            for(const auto& item:timeline.items) {
                if(item.kind!="event"||!item.playable||item.job_state!="complete"||item.event_id.empty())continue;
                for(const auto& proof:item.coverage) {
                    if(candidates.size()==4096){if(error)*error="search-playback-candidate-capacity";return false;}
                    // coverage는 기존 reader가 원본/요청/실제 파생 범위를 대조한 media-ns 축이다.
                    ConfirmedMediaInterval original{proof.source_id,proof.store_id,proof.epoch_id,proof.segment_id,
                        1,1000000000,proof.start_ns,proof.end_ns};
                    candidates.push_back({std::move(original),item.event_id,item.segment_id,true,true,item.job_id});
                }
            }
        }
        if(!catalog_.ValidateSearchSource(guard,error))return false;
        if(proof)*proof=std::move(guard);
        *output=std::move(candidates);if(error)error->clear();return true;
    }catch(const std::bad_alloc&){if(error)*error="search-playback-candidate-capacity";return false;}
     catch(const std::length_error&){if(error)*error="search-playback-candidate-capacity";return false;}
}
bool RecordingSearchReader::SourceSeek(const std::string& channel,const std::string& segment,
    std::int64_t pts,std::int32_t num,std::int32_t den,SearchSeekTarget* output,std::string* error,
    const ResolvedRecordingMedia* verified_media,const std::function<bool()>& cancelled,
    std::chrono::steady_clock::time_point deadline) const {
    const auto unavailable=[&](const char* reason){if(error)*error=reason;return false;};
    if(!output||pts<0||num<=0||den<=0)return unavailable("seek-unavailable-invalid-time");
    const __int128 scaled=static_cast<__int128>(pts)*num*1000000000;
    if(scaled%den||scaled/den>std::numeric_limits<std::int64_t>::max())return unavailable("seek-unavailable-unrepresentable-time");
    const auto ns=static_cast<std::int64_t>(scaled/den);
    const auto binding=catalog_.FindSourceBinding(segment);
    if(!binding||binding->channel_id!=channel||binding->segment_id!=segment||!HasFrameProof(*binding)||
       (binding->file_evidence_v2&&!verified_media))
        return unavailable("seek-unavailable-file-evidence");
    const auto expired=[&]{return std::chrono::steady_clock::now()>=deadline||(cancelled&&cancelled());};
    if(expired())return unavailable("seek-cancelled");
    std::unique_ptr<ResolvedRecordingMedia> owned;
    if(!verified_media){MediaInspectionOptions options;options.deadline=deadline;options.cancelled=cancelled;
        owned=reader_.ResolveMedia(channel,segment,std::move(options));verified_media=owned.get();}
    if(!verified_media)return unavailable(expired()?"seek-cancelled":"seek-unavailable-media");
    std::string evidence_error;
    if(!VerifyRecordingFrameProofFd(verified_media->fd(),*binding,&evidence_error,expired))
        return unavailable(expired()?"seek-cancelled":"seek-unavailable-file-evidence");
    return VisitFrameProof(*binding,[&](const auto& file){return NativeSeek(file,ns,output,error,expired);});
}
struct RecordingSearchReader::PreparedSource::Impl {
    RecordingCatalog* catalog{};
    RecordingSegmentV2 segment;
    std::pair<std::filesystem::path,std::filesystem::path> location;
    mutable RecordingCatalog::SourceBindingReadContext context;
    std::shared_ptr<const RecordingSourceBindingV1> binding;
    struct NativeSample {
        std::uint64_t ordinal;
        std::int64_t original_pts_ns,native_pts,native_duration;
        std::array<char,64> sample_sha256;
    };
    struct NativeEvidence {
        std::int64_t writer_origin_ns{},edit_media_time{};
        std::uint32_t timescale{};
        std::vector<NativeSample> samples;
    };
    SearchModelResidency::Reservation native_memory;
    NativeEvidence native;
    bool compact=false;
    struct stat verified{};
    std::shared_ptr<ResolvedRecordingMedia> media;
};
RecordingSearchReader::PreparedSource::PreparedSource(std::unique_ptr<Impl> value):impl_(std::move(value)){memory_diagnostic::Add(memory_diagnostic::PreparedReaders,1);diagnostic_bytes_=memory_diagnostic::Enabled()?retained_bytes():0;memory_diagnostic::Add(memory_diagnostic::PreparedBytes,diagnostic_bytes_);}
RecordingSearchReader::PreparedSource::~PreparedSource(){memory_diagnostic::Add(memory_diagnostic::PreparedBytes,-std::int64_t(diagnostic_bytes_));memory_diagnostic::Add(memory_diagnostic::PreparedReaders,-1);}
std::shared_ptr<const ResolvedRecordingMedia> RecordingSearchReader::PreparedSource::Hold() const{return impl_->media;}
bool RecordingSearchReader::PreparedSource::Matches(const std::string& channel,const std::string& segment,const std::string& sha) const {
    return impl_->segment.channel_id==channel&&impl_->segment.segment_id==segment&&impl_->segment.checksum_sha256==sha;
}
bool RecordingSearchReader::PreparedSource::MatchesFrame(std::int64_t pts,const std::string& sha) const {
    if(impl_->compact){unsigned found=0;
        for(const auto& sample:impl_->native.samples)if(sample.original_pts_ns==pts&&sha.size()==sample.sample_sha256.size()&&
            std::equal(sha.begin(),sha.end(),sample.sample_sha256.begin()))++found;
        return found==1;
    }
    return impl_->binding && HasFrameProof(*impl_->binding) && MatchesFrameProof(*impl_->binding,pts,sha);
}
std::size_t RecordingSearchReader::PreparedSource::retained_bytes() const {
    // 가상의 직렬화 사본 네 개 대신 실제 소유한 typed row의 비용을 계산한다.
    // compact context는 아래에서 중복 canonical JSON을 실제로 해제한다. 기존의
    // 보수적인 문자열·allocator 여유와 도메인 row admission은 유지한다.
    const auto& row=impl_->segment;
    std::size_t dynamic=row.mappings.capacity()*sizeof(RecordingUtcMappingV1)+
        (row.video_codecs.capacity()+row.audio_codecs.capacity())*sizeof(std::string);
    for(const auto* text:{&row.schema,&row.segment_id,&row.source_id,&row.channel_id,&row.store_id,&row.order_request_id,
        &row.media_epoch_id,&row.container,&row.audio_omitted_reason,&row.checksum_sha256})dynamic+=4*(text->capacity()+1);
    for(const auto& text:row.video_codecs)dynamic+=4*(text.capacity()+1);
    for(const auto& text:row.audio_codecs)dynamic+=4*(text.capacity()+1);
    for(const auto& map:row.mappings)for(const auto* text:{&map.schema,&map.mapping_id,&map.provenance,&map.reason})dynamic+=4*(text->capacity()+1);
    return sizeof(Impl)+impl_->native.samples.capacity()*sizeof(Impl::NativeSample)+impl_->context.retained_bytes+dynamic+
        4*(impl_->location.first.native().capacity()+impl_->location.second.native().capacity())+8192;
}
std::unique_ptr<RecordingSearchReader::PreparedSource> RecordingSearchReader::PrepareSource(
    const std::string& channel,const std::string& id,std::string* error,const std::function<bool()>& cancelled,
    std::chrono::steady_clock::time_point deadline,bool* retirement_candidate) const {
    return PrepareSourceImpl(channel,id,error,cancelled,deadline,nullptr,0,nullptr,nullptr,retirement_candidate);
}
std::unique_ptr<RecordingSearchReader::PreparedSource> RecordingSearchReader::PrepareSourceAndSeek(
    const std::string& channel,const std::string& id,const std::string& media_sha,std::int64_t original_ns,
    const std::string& frame_sha,SearchSeekTarget* target,std::string* error,const std::function<bool()>& cancelled,
    std::chrono::steady_clock::time_point deadline,bool* retirement_candidate) const {
    if(retirement_candidate)*retirement_candidate=false;
    if(!target||original_ns<0){if(error)*error="visual-invalid-frame-reference";return {};}
    return PrepareSourceImpl(channel,id,error,cancelled,deadline,&media_sha,original_ns,&frame_sha,target,retirement_candidate);
}
std::unique_ptr<RecordingSearchReader::PreparedSource> RecordingSearchReader::PrepareSourceImpl(
    const std::string& channel,const std::string& id,std::string* error,const std::function<bool()>& cancelled,
    std::chrono::steady_clock::time_point deadline,const std::string* media_sha,std::int64_t original_ns,
    const std::string* frame_sha,SearchSeekTarget* target,bool* retirement_candidate,bool retain_full_evidence) const {
    if(retirement_candidate)*retirement_candidate=false;
    const auto expired=[&]{return std::chrono::steady_clock::now()>=deadline||(cancelled&&cancelled());};
    const auto fail=[&](const char* reason)->std::unique_ptr<PreparedSource>{if(error)*error=reason;return {};};
    if(expired())return fail("seek-cancelled");
    auto proof=std::make_unique<PreparedSource::Impl>();proof->catalog=&catalog_;
    MediaInspectionOptions options;options.deadline=deadline;options.cancelled=cancelled;
    std::string acquisition_error;
    // V2 acquisition에서 이미 삭제·legacy·fallback·derived-link 충돌을 거부했다.
    // 그 단일 hold를 그대로 media로 넘기며 일반 ResolveMedia로 다시 찾지 않는다.
    {latency::VisualPhase phase("prepare-media-inspect");
        proof->media=reader_.ResolveOriginalMediaV2(channel,id,&proof->segment,&proof->location,&acquisition_error,std::move(options),retirement_candidate);}
    if(!proof->media&&!acquisition_error.empty()){if(error)*error=std::move(acquisition_error);return {};}
    if(!proof->media)return fail(expired()?"seek-cancelled":"seek-unavailable-media");
    // 소유한 row는 여기서부터 마지막 prepared reader까지 불변이다.
    // 이 변경은 중복 canonical row 문자열만 대체하며 source 인증이나
    // 전후 current-media 검사를 대체하지 않는다.
    proof->context.prepared_media=&proof->segment;
    latency::VisualPhase first_binding("prepare-binding");
    // 이 경계는 동일한 현재 media row에 대해 binding을 검증한다.
    // 최초 materialization에서는 전체 source·sample 도메인 검사도 수행한다.
    const auto binding=catalog_.ReadSourceBindingForMedia(proof->segment,proof->location,&proof->context,error);first_binding.End();
    if(!binding||!HasFrameProof(*binding))return fail("seek-unavailable-file-evidence");
    latency::VisualPhase file_proof("prepare-file-proof");
    struct stat after{};
    if(::fstat(proof->media->fd(),&proof->verified)!=0||
        !VerifyRecordingFrameProofFd(proof->media->fd(),*binding,error,expired)||
        ::fstat(proof->media->fd(),&after)!=0||!SameFileState(proof->verified,after))return fail(expired()?"seek-cancelled":"seek-unavailable-file-evidence");
    file_proof.End();proof->binding=binding;
    const auto current=reader_.RevalidatePreparedMedia(*proof->media,proof->segment,proof->location,&proof->context,error);
    if(!current||current!=proof->binding)return fail("seek-unavailable-source-changed");
    if(expired())return fail("seek-cancelled");
    SearchSeekTarget initial;
    if(target){
        // 동일 호출의 마지막 현재성 검사 직후 파일 상태도 확인한다. NativeSeek의
        // 구간 포함 fallback만으로 다른 sample을 선택하지 않도록 원래 PTS/hash를 먼저 확인한다.
        struct stat now{};
        if(!media_sha||!frame_sha||proof->segment.checksum_sha256!=*media_sha||
            ::fstat(proof->media->fd(),&now)!=0||!SameFileState(proof->verified,now))
            return fail("visual-invalid-frame-reference");
        if(!MatchesFrameProof(*binding,original_ns,*frame_sha))return fail("visual-source-unavailable");
        if(!VisitFrameProof(*binding,[&](const auto& file){return NativeSeek(file,original_ns,&initial,error,expired);}))return {};
    }
    // 타임라인은 원본 duration도 필요하므로 요청 내 검증이 끝날 때까지 전체 증명을 유지한다.
    if(!retain_full_evidence&&!proof->context.envelope_identity.empty()){
        // 전체 source·file 검증이 완료됐다. 이후 seek에는 이 정확한 native table만
        // 필요하며 현재 raw 인증은 별도의 증명을 유지한다.
        const bool reserved=VisitFrameProof(*binding,[&](const auto& evidence) {
            auto reservation=catalog_.SearchResidency()->ReserveOwned(sizeof(PreparedSource::Impl)+evidence.samples.size()*sizeof(PreparedSource::Impl::NativeSample),SearchModelResidency::Category::PreparedNative);
            if(!reservation)return false;
            proof->native_memory=std::move(*reservation);
            proof->native.samples.reserve(evidence.samples.size());
            proof->native.writer_origin_ns=evidence.writer_origin_ns;proof->native.edit_media_time=evidence.edit_media_time;proof->native.timescale=evidence.timescale;
            for(const auto& sample:evidence.samples){PreparedSource::Impl::NativeSample compact{sample.ordinal,sample.original_pts_ns,sample.native_pts,sample.native_duration,{}};
                std::copy(sample.sample_sha256.begin(),sample.sample_sha256.end(),compact.sample_sha256.begin());proof->native.samples.push_back(compact);}
            return true;
        });
        if(!reserved)return fail("recording-resource-unavailable");
        proof->compact=true;proof->binding.reset();proof->context.binding.reset();
        // 두 번째 canonical 사본 대신 모든 media 검사에서 사용한 동일한 불변 typed row를
        // 유지한다. Impl은 이 heap 주소에 계속 존재한다.
        proof->context.prepared_media=&proof->segment;
        auto context_memory=proof->context.memory.Split(sizeof(RecordingCatalog::SourceBindingReadContext)+8192);
        std::string{}.swap(proof->context.segment_json);
        proof->context.memory=std::move(context_memory);
        proof->context.memory.DiagnosticCategory(SearchModelResidency::Category::RetainedRaw);
        proof->context.retained_bytes=sizeof(RecordingCatalog::SourceBindingReadContext)+8192+128;
    }
    auto result=std::unique_ptr<PreparedSource>(new PreparedSource(std::move(proof)));
    if(target)*target=std::move(initial);
    if(error)error->clear();
    return result;
}
bool RecordingSearchReader::SourceSeekPrepared(const PreparedSource& prepared,std::int64_t pts,std::int32_t num,
    std::int32_t den,SearchSeekTarget* output,std::string* error,const std::function<bool()>& cancelled,
    std::chrono::steady_clock::time_point deadline) const {
    const auto fail=[&](const char* reason){if(error)*error=reason;return false;};
    const auto expired=[&]{return std::chrono::steady_clock::now()>=deadline||(cancelled&&cancelled());};
    if(!output||pts<0||num<=0||den<=0)return fail("seek-unavailable-invalid-time");
    if(expired())return fail("seek-cancelled");
    const __int128 scaled=static_cast<__int128>(pts)*num*1000000000;
    if(scaled%den||scaled/den>std::numeric_limits<std::int64_t>::max())return fail("seek-unavailable-unrepresentable-time");
    const auto& proof=*prepared.impl_;
    if(proof.catalog!=&catalog_)return fail("seek-unavailable-source-changed");
    latency::VisualPhase media_phase("seek-current-source-media");
    if(proof.compact){
        struct stat current{};
        if(!reader_.RevalidateCompactPreparedMedia(*proof.media,proof.segment,proof.location,&proof.context,error)||
           ::fstat(proof.media->fd(),&current)!=0||!SameFileState(proof.verified,current))return fail("seek-unavailable-source-changed");
        return NativeSeek(proof.native,static_cast<std::int64_t>(scaled/den),output,error,expired);
    }
    const auto binding=reader_.RevalidatePreparedMedia(*proof.media,proof.segment,proof.location,&proof.context,error);
    struct stat current{};
    if(!binding||!HasFrameProof(*binding)||binding!=proof.binding||
        ::fstat(proof.media->fd(),&current)!=0||!SameFileState(proof.verified,current))return fail("seek-unavailable-source-changed");
    return VisitFrameProof(*binding,[&](const auto& file){return NativeSeek(file,static_cast<std::int64_t>(scaled/den),output,error,expired);});
}
bool RecordingSearchReader::TimelineSeek(const std::string& channel, std::int64_t utc,
        TimelineSeekTarget* output, std::string* error, const std::function<bool()>& cancelled,
        std::chrono::steady_clock::time_point deadline) const {
    const auto fail = [&](const char* reason) { if (error) *error = reason; return false; };
    const auto expired = [&] { return std::chrono::steady_clock::now() >= deadline || (cancelled && cancelled()); };
    if (!output) return fail("timeline-unknown");
    *output = {};
    if (expired()) return fail("seek-cancelled");
    RecordingLocationCandidate initial;
    if (!reader_.ResolveTimelineLocation(channel, utc, &initial, error)) return false;
    std::string detail;
    auto prepared = PrepareSourceImpl(channel, initial.segment_id, &detail, cancelled, deadline,
        nullptr, 0, nullptr, nullptr, nullptr, true);
    if (!prepared) {
        if (expired() || detail == "seek-cancelled") return fail("seek-cancelled");
        return fail(detail == "seek-unavailable-file-evidence" ? "timeline-frame-unavailable" : "timeline-source-changed");
    }
    const auto& proof = *prepared->impl_;
    TimelineSeekTarget result;
    // 파일 검증 중 추가된 원본이나 변경된 mapping까지 새 채널 snapshot에 대조한다.
    if (!reader_.ResolveTimelineLocation(channel, utc, &result.location, error, &proof.segment)) return false;
    const auto& location = result.location;
    const __int128 scaled = static_cast<__int128>(location.media_pts) * location.time_base_num * 1000000000;
    if (scaled % location.time_base_den || scaled / location.time_base_den > std::numeric_limits<std::int64_t>::max())
        return fail("timeline-inexact");
    const auto ns = static_cast<std::int64_t>(scaled / location.time_base_den);
    if (!SourceSeekPrepared(*prepared, location.media_pts, location.time_base_num, location.time_base_den,
                            &result.target, &detail, cancelled, deadline)) {
        if (expired() || detail == "seek-cancelled") return fail("seek-cancelled");
        return fail(detail == "seek-unavailable-source-changed" ? "timeline-source-changed" : "timeline-frame-unavailable");
    }
    if (!VisitFrameProof(*proof.binding, [&](const auto& file) {
        const auto radius = *location.mapping->uncertainty_ns;
        if (CoversTimelineFrame(file, location, ns, radius, result.target.sample_ordinal)) return true;
        if (radius && CoversTimelineFrame(file, location, ns, 0, result.target.sample_ordinal))
            return fail("timeline-uncertain");
        return fail("timeline-frame-unavailable");
    })) return false;
    if (expired()) return fail("seek-cancelled");
    result.source_id = proof.segment.source_id;
    result.checksum_sha256 = proof.segment.checksum_sha256;
    result.media = prepared->Hold();
    *output = std::move(result);
    if (error) error->clear();
    return true;
}
bool RecordingSearchReader::DerivedSeek(const std::string& channel,const std::string& job_id,
    const std::string& original_id,const std::string& output_id,std::int64_t original_ns,
    SearchSeekTarget* output,std::string* error) const {
    const auto unavailable=[&](const char* reason){if(error)*error=reason;return false;};
    if(!output||original_ns<0)return unavailable("seek-unavailable-invalid-time");
    std::optional<DerivedJobRecordV1> job;
    if(!catalog_.FindDerivedJob(job_id,&job,error)||!job||job->state!=DerivedJobState::Complete||
        !job->ready||!job->ready->verified_output||job->intent.reference.channel_id!=channel)
        return unavailable("seek-unavailable-derived-job");
    const DerivedJobReadyOutputV1* chosen=nullptr;
    for(const auto& candidate:job->ready->outputs)if(candidate.segment.segment_id==output_id){
        if(chosen)return unavailable("seek-unavailable-ambiguous-output");
        chosen=&candidate;
    }
    if(!chosen||chosen->source_index>=job->intent.sources.size()||chosen->segment.channel_id!=channel||
        chosen->segment.container!="mp4"||!chosen->provenance.verified_output)
        return unavailable("seek-unavailable-derived-output");
    const auto& source=job->intent.sources[chosen->source_index].segment;const auto& proof=chosen->provenance;
    if(source.segment_id!=original_id||source.channel_id!=channel||proof.segment_id!=source.segment_id||
        proof.source_id!=source.source_id||proof.store_id!=source.store_id||proof.media_epoch_id!=source.media_epoch_id)
        return unavailable("seek-unavailable-original-mismatch");
    const DerivedRemuxAu* selected=nullptr;
    for(const auto& au:proof.access_units)if(au.original_pts_ns==original_ns){
        if(selected)return unavailable("seek-unavailable-ambiguous-sample");
        selected=&au;
    }
    if(!selected)for(const auto& au:proof.access_units)if(au.original_pts_ns<=original_ns&&
        static_cast<__int128>(original_ns)<static_cast<__int128>(au.original_pts_ns)+au.file_duration_ns){
        if(selected)return unavailable("seek-unavailable-ambiguous-sample");
        selected=&au;
    }
    if(!selected)return unavailable("seek-unavailable-outside-file");
    auto media=reader_.ResolveMedia(channel,output_id);if(!media)return unavailable("seek-unavailable-media");
    std::int64_t stream=0,duration=0;std::string detail;
    if(!ResolveRecordingPresentationTime(media->fd(),chosen->segment.size_bytes,chosen->segment.checksum_sha256,
        selected->output_pts_ns,selected->output_vcl_sha256,&stream,&duration,&detail))
        return unavailable("seek-unavailable-output-presentation");
    SearchSeekTarget result;result.seconds=static_cast<double>(stream)/1000000000;
    result.frame_duration_seconds=static_cast<double>(duration)/1000000000;
    result.sample_ordinal=selected->ordinal;result.basis="verified-derived-file-presentation";
    *output=std::move(result);if(error)error->clear();return true;
}
bool RecordingSearchReader::WithPlayback(const RecordingSearchModel& model,const RecordingSearchQuery& query,
    std::shared_ptr<const RecordingSearchModel>* output,std::string* error,SearchModelLimits limits) const {
    return WithPlaybackImpl(model,query,output,error,std::move(limits),nullptr);
}
bool RecordingSearchReader::WithPlayback(const std::shared_ptr<const RecordingSearchModel>& model,const RecordingSearchQuery& query,
    std::shared_ptr<const RecordingSearchModel>* output,std::string* error,SearchModelLimits limits) const {
    if(!model){if(error)*error="search-invalid-output";return false;}
    return WithPlaybackImpl(*model,query,output,error,std::move(limits),&model);
}
bool RecordingSearchReader::WithPlaybackImpl(const RecordingSearchModel& model,const RecordingSearchQuery& query,
    std::shared_ptr<const RecordingSearchModel>* output,std::string* error,SearchModelLimits limits,
    const std::shared_ptr<const RecordingSearchModel>* shared_source) const {
    if(!output){if(error)*error="search-invalid-output";return false;}
    if(!limits.residency)limits.residency=model.residency()?model.residency():catalog_.SearchResidency();
    SearchSourceBatch proof;
    std::vector<SearchPlaybackCandidate> candidates;{SearchDiagnostic::Phase cost("PlaybackCandidates");if(!PlaybackCandidates(model,query,&candidates,error,&proof))return false;}
    if(candidates.empty())SearchDiagnostic::CostRow("PlaybackNoCandidates",SearchDiagnostic::Tick(),SearchDiagnostic::Tick());
    const bool metadata=!query.objects.empty()||!query.tracks.empty()||!query.events.empty()||
        !query.zones.empty()||!query.rules.empty()||!query.behaviours.empty();
    // 빈 playback target은 모든 snapshot 소비자가 원본 segment로 해석한다.
    // 그 외 DTO 값은 기존 무후보 분할 결과와 같아야 하므로 관측/비ns 축/이전
    // 이벤트 선택은 이 경로에서 제외한다. 새 질의마다 후보 및 현재성 검증은 수행한다.
    if(shared_source&&!metadata&&candidates.empty()&&limits.residency==model.residency()&&
       std::all_of(model.documents().begin(),model.documents().end(),[](const auto& d){
           return d.kind==SearchDocumentKind::Recording&&d.time_base_num==1&&d.time_base_den==1000000000&&
               (d.playback_segment_id.empty()||d.playback_segment_id==d.segment_id)&&
               d.playback_event_id.empty()&&d.playback_job_id.empty();
       })) {
        if(model.documents().size()>limits.max_documents||model.accounted_bytes()>limits.max_bytes){if(error)*error="search-capacity-exceeded";return false;}
        if(!catalog_.ValidateSearchSource(proof,error))return false;
        SearchDiagnostic::CostRow("PlaybackReuse",SearchDiagnostic::Tick(),SearchDiagnostic::Tick());
        *output=*shared_source;if(error)error->clear();return true;
    }
    auto workspace=limits.residency->Reserve(limits.max_bytes,SearchModelResidency::Category::Preparation);
    if(!workspace){if(error)*error="search-capacity-exceeded";return false;}
    SearchDiagnostic::Phase preparation_cost("PlaybackDocuments");
    try {
        std::vector<SearchDocument> documents;std::set<std::string> replaced_outputs;std::size_t bytes=0;
        const auto add=[&](SearchDocument document){
            return AppendOwnedSearchDocument(&documents,std::move(document),&bytes,limits);
        };
        const auto ns=[](std::int64_t pts,std::int32_t num,std::int32_t den)->std::optional<std::int64_t>{
            if(num<=0||den<=0)return {};
            const __int128 value=static_cast<__int128>(pts)*num*1000000000;
            if(value%den||value/den<0||value/den>std::numeric_limits<std::int64_t>::max())return {};
            return static_cast<std::int64_t>(value/den);
        };
        SearchModelResidency::Reservation positions_memory;
        std::vector<std::size_t> positions;
        if(metadata) {
            RecordingSearchMatches matches;if(!model.Query(query,&matches,error))return false;
            positions_memory=std::move(matches.memory);
            positions=std::move(matches.positions);
        } else for(std::size_t i=0;i<model.documents().size();++i)
            if(model.documents()[i].kind==SearchDocumentKind::Recording)positions.push_back(i);
        // 관측은 점 위치이고 우선 선택이 필터 값을 바꾸지 않는다. 페이지를 자르기 전에 모든 일치를 선택한다.
        // 녹화 구간은 partial 분할/출력 대체가 끝난 뒤 필터링하는 기존 순서를 유지한다.
        std::size_t candidate_text=0;
        for(const auto& candidate:candidates)candidate_text=std::max(candidate_text,
            candidate.output_segment_id.capacity()+candidate.event_id.capacity()+candidate.job_id.capacity());
        for(const auto position:positions) {
            const auto& input=model.documents()[position];
            std::size_t temporary_bytes=0;
            if(!AccountOwnedSearchDocument(input,&temporary_bytes,limits.max_bytes)||
                candidate_text>(SIZE_MAX-1024)/4||temporary_bytes>(SIZE_MAX-1024-4*candidate_text)/4){if(error)*error="search-capacity-exceeded";return false;}
            // document + part + 이동 전 인자: 준비 vector와 별도 수명.
            // SelectSearchPlayback의 slices/positions는 살아 있는 proof workspace도 유지한다.
            auto temporary=limits.residency->Reserve(4*temporary_bytes+4*candidate_text+1024,SearchModelResidency::Category::Preparation);
            if(!temporary){if(error)*error="search-capacity-exceeded";return false;}
            auto document=input;document.playback_segment_id=document.segment_id;
            document.playback_event_id.clear();document.playback_job_id.clear();
            const auto start=document.media_pts?ns(*document.media_pts,document.time_base_num,document.time_base_den):std::nullopt;
            const auto end=document.kind==SearchDocumentKind::Observation?
                (start&&*start<std::numeric_limits<std::int64_t>::max()?std::optional<std::int64_t>(*start+1):std::nullopt):
                (document.media_end_pts?ns(*document.media_end_pts,document.time_base_num,document.time_base_den):std::nullopt);
            // 시간 변환을 입증할 수 없는 행은 원본 참조를 보존한다.
            if(!start||!end||*start>=*end||document.segment_id.empty()||
                (document.kind==SearchDocumentKind::Recording&&document.start_ns&&*document.end_ns-*document.start_ns!=*end-*start)) {
                if(!add(std::move(document))){if(error)*error="search-capacity-exceeded";return false;}continue;
            }
            ConfirmedMediaInterval original{document.source_id,document.store_id,document.media_epoch_id,
                document.segment_id,1,1000000000,*start,*end};
            std::vector<SearchPlaybackSlice> slices;if(!SelectSearchPlayback(original,candidates,&slices,error))return false;
            for(const auto& slice:slices) {
                auto part=document;part.media_pts=slice.original.start_pts;part.media_end_pts=slice.original.end_pts;
                part.time_base_num=1;part.time_base_den=1000000000;
                part.playback_segment_id=slice.playback_segment_id;part.playback_event_id=slice.event_id;part.playback_job_id=slice.job_id;
                if(document.kind==SearchDocumentKind::Recording) {
                    if(!slice.event_id.empty())replaced_outputs.insert(slice.playback_segment_id);
                    if(slices.size()>1)part.id=document.id+":range:"+std::to_string(slice.original.start_pts)+":"+std::to_string(slice.original.end_pts);
                    if(document.start_ns){part.start_ns=*document.start_ns+(slice.original.start_pts-*start);part.end_ns=*document.start_ns+(slice.original.end_pts-*start);}
                }
                if(!add(std::move(part))){if(error)*error="search-capacity-exceeded";return false;}
            }
        }
        documents.erase(std::remove_if(documents.begin(),documents.end(),[&](const auto& document){
            return document.kind==SearchDocumentKind::Recording&&replaced_outputs.count(document.segment_id);
        }),documents.end());
        SearchDiagnostic::Stage("playback-model-build");
        std::shared_ptr<const RecordingSearchModel> next;
        SearchDiagnostic::Phase cost("PlaybackBuildOwned");
        if(!RecordingSearchModel::BuildOwned(std::move(documents),model.source_instance(),model.revision(),&next,error,limits)||
           !catalog_.ValidateSearchSource(proof,error))return false;
        *output=std::move(next);return true;
    }catch(const std::bad_alloc&){if(error)*error="search-capacity-exceeded";return false;}
     catch(const std::length_error&){if(error)*error="search-capacity-exceeded";return false;}
}
} // namespace recording
