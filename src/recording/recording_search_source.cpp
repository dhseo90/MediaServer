// 파일 용도: 카탈로그의 검증된 resident/cold 행에서 일관된 검색 snapshot/관측 변화분을 내보낸다.
#include "recording/recording_catalog.h"
#include "recording/recording_search_diagnostic.h"
#ifdef RECORDING_SEARCH_TESTING
#include "recording/recording_search_capture_test_hooks.h"
#endif
#include "recording/recording_latency_trace.h"
#include <algorithm>
#include "domain/strict_json.h"
#include <limits>
#include <new>
#include <stdexcept>
#if MEDIA_SERVER_USE_OPENSSL
#include <openssl/evp.h>
#endif

namespace recording {
namespace {
// 한정된 검증 기록이며 Catalog lock을 해제한 뒤에만 출력한다.
// 개수는 capture별 값이며 전체 HTTP 요청이나 추정 CPU 시간을 뜻하지 않는다.
// 이 계산 전에 채널 수와 식별자 길이를 검증한다.
std::size_t CaptureChannelBytes(const std::vector<std::string>& channels) {
    std::size_t bytes=channels.size()*sizeof(std::string);
    for(const auto& channel:channels) bytes+=2*(channel.size()+1);
    return bytes;
}
struct OptionalCaptureCapacity {};
struct CaptureCost {
    bool attribution=(latency::SearchAttributionEnabled()||SearchDiagnostic::Enabled())&&SearchDiagnostic::active;
    bool enabled=latency::SubcostEnabled()||attribution,complete=false;
    SearchDiagnostic* diagnostic=attribution?SearchDiagnostic::active:nullptr;
    unsigned slot=0,parent=0;
    latency::CaptureLockCost catalog_lock;
    std::array<std::uint64_t,latency::CaptureFields> history_cost=latency::capture_cost,history_calls=latency::capture_calls;
    std::uint64_t shared=0,materialized=0,captured=0,current=0;
    std::array<std::uint64_t,12> raw=latency::catalog_row_cost;
    explicit CaptureCost(std::mutex& mutex):catalog_lock(&mutex,enabled) {
        if(enabled)++latency::capture_depth;
        if(!diagnostic)return;
        parent=diagnostic->capture_parent;
        if(diagnostic->capture_count==diagnostic->captures.size()){diagnostic->capture_loss=true;return;}
        slot=++diagnostic->capture_count;diagnostic->capture_parent=slot;
        auto& c=diagnostic->captures[slot-1];c.begin=SearchDiagnostic::Tick();c.attempt=diagnostic->attempt;c.parent=parent;
        c.rejected_before=diagnostic->resources?diagnostic->resources->rejected():0;
    }
    std::uint64_t rows=0,excluded=0,memo=0,reused=0,begin=enabled?latency::Now():0;
    std::uint64_t vector_hint=0,growths=0,relocated=0;
    std::uint64_t cut_rows=0,raw_bytes=0,cut_charge=0,read_ns=0,outside_ns=0;
    bool read_observed=false,outside_observed=false;
    struct Interval {std::uint64_t& value;bool& observed;std::uint64_t start;
        Interval(std::uint64_t& v,bool& o,bool enabled):value(v),observed(o),start(enabled?latency::Now():0){if(start)observed=true;}
        ~Interval(){if(start)value+=latency::Now()-start;}
    };
    std::array<std::uint64_t,4> decode=latency::segment_decode_cost;
    ~CaptureCost() {
        if(enabled)--latency::capture_depth;
        if(diagnostic&&slot){
            auto& c=diagnostic->captures[slot-1];c.end=SearchDiagnostic::Tick();c.rows=rows;c.cut_rows=cut_rows;
            c.raw_bytes=raw_bytes;c.read_ns=read_ns;c.outside_ns=outside_ns;c.catalog_lock=catalog_lock.ns;
            c.observed=(catalog_lock.acquisitions?1:0)|(catalog_lock.acquisitions>1?2:0)|(read_observed?4:0)|(outside_observed?8:0);
            for(unsigned i=0;i<history_cost.size();++i){c.history_cost[i]=latency::capture_cost[i]-history_cost[i];if(latency::capture_calls[i]!=history_calls[i])c.observed|=1U<<(8+i);}
            c.decode_calls=latency::segment_decode_cost[0]-decode[0];c.decode_hits=latency::segment_decode_cost[1]-decode[1];
            c.parse_ns=latency::segment_decode_cost[2]-decode[2];
            for(unsigned i=1;i<raw.size();i+=2)c.raw_read_ns+=latency::catalog_row_cost[i]-raw[i];
            c.shared=shared;c.materialized=materialized;c.captured=captured;c.current=current;c.complete=complete;
            c.rejected_after=diagnostic->resources?diagnostic->resources->rejected():0;diagnostic->capture_parent=parent;
        }
        if(!latency::SubcostEnabled())return;
        static std::atomic<unsigned> records{0};if(records.fetch_add(1)>=12)return;
        char line[1024];const int n=std::snprintf(line,sizeof(line),
            "[search-capture-cost] {\"rows\":%llu,\"excluded\":%llu,\"memoExcluded\":%llu,\"reusedSegments\":%llu,\"decodeCalls\":%llu,\"decodeHits\":%llu,\"parseNs\":%llu,\"elapsedNs\":%llu,\"cutRows\":%llu,\"rawBytes\":%llu,\"cutCharge\":%llu,\"cutReadNs\":%llu,\"outsideNs\":%llu,\"vectorHint\":%llu,\"vectorGrowths\":%llu,\"relocatedDocuments\":%llu,\"complete\":%s}\n",
            (unsigned long long)rows,(unsigned long long)excluded,(unsigned long long)memo,(unsigned long long)reused,
            (unsigned long long)(latency::segment_decode_cost[0]-decode[0]),
            (unsigned long long)(latency::segment_decode_cost[1]-decode[1]),
            (unsigned long long)(latency::segment_decode_cost[2]-decode[2]),
            (unsigned long long)(latency::Now()-begin),
            (unsigned long long)cut_rows,(unsigned long long)raw_bytes,(unsigned long long)cut_charge,
            (unsigned long long)read_ns,(unsigned long long)outside_ns,(unsigned long long)vector_hint,(unsigned long long)growths,(unsigned long long)relocated,complete?"true":"false");
        if(n>0&&n<int(sizeof(line)))SearchDiagnostic::Write(line,static_cast<std::size_t>(n));
    }
};
bool Fail(std::string* error, const char* value) { if (error) *error = value; return false; }
std::string Key(const std::string& value) { return std::to_string(value.size()) + ":" + value; }
std::optional<std::int64_t> Ns(std::int64_t ms) {
    if (ms < 0 || ms > std::numeric_limits<std::int64_t>::max() / 1000000) return {};
    return ms * 1000000;
}
void Point(SearchDocument& d, std::optional<std::int64_t> value) {
    if (value && *value >= 0 && *value < std::numeric_limits<std::int64_t>::max()) {
        d.start_ns = value; d.end_ns = *value + 1;
    }
}
SearchDocument Observation(const AnalysisObservationV2& o, const std::string& prefix) {
    SearchDocument d; d.kind = SearchDocumentKind::Observation;
    d.id = prefix + Key(o.observation_id); d.observation_id = o.observation_id; d.channel_id = o.channel_id;
    d.analysis_namespace = o.analysis_namespace; d.stream_epoch_id = o.stream_epoch_id;
    d.track_id = o.track_id; d.object = o.class_label;d.source_id=o.source_id;
    d.zone_ids = o.zone_ids; d.rule_ids = o.rule_ids; d.event_ids = o.event_ids;
    d.media_pts = o.pts; d.unavailable_reason = o.locator_reason;
    return d;
}
const char* State(RecordingLifecycle state) {
    switch (state) {
    case RecordingLifecycle::Finalized: return "media-not-checked";
    case RecordingLifecycle::Deleted: return "deleted";
    case RecordingLifecycle::DeletionPending: return "deletion-pending";
    case RecordingLifecycle::Corrupt: return "corrupt";
    default: return "pending";
    }
}
}

std::string SearchSourceIdentity(std::uint64_t instance, std::vector<std::string> channels) {
    std::sort(channels.begin(), channels.end());
    channels.erase(std::unique(channels.begin(), channels.end()), channels.end());
    std::string result = "catalog-" + std::to_string(instance) + ":";
    for (const auto& channel : channels) result += Key(channel);
    return result;
}

bool RecordingCatalog::SearchChangedLocked(const std::vector<std::string>& channels,
    std::uint64_t since,bool structural_only,bool diagnose) const {
    if(!search_invalidations_)return diagnose?SearchDiagnostic::Reject(true,1,true):true;
    if(since<search_invalidations_->floor)return diagnose?SearchDiagnostic::Reject(true,2,true):true;
    if(since>source_snapshot_revision_)return diagnose?SearchDiagnostic::Reject(true,3,true):true;
    for(const auto& entry:search_invalidations_->entries) {
        if(entry.revision<=since || (structural_only&&!entry.structural))continue;
        if(!entry.channel[0] || std::find(channels.begin(),channels.end(),entry.channel)!=channels.end()) {
            if(diagnose){SearchDiagnostic::Entry(entry.revision,entry.mutation_kind,entry.channel[0]?1:2,entry.structural,entry.retention);
                SearchDiagnostic::Reject(true,entry.channel[0]?4:5,true);}
            return true;
        }
    }
    return false;
}

bool RecordingCatalog::ValidateSearchSource(const SearchSourceBatch& batch, std::string* error) const {
    SearchDiagnostic::Phase currentness("SourceCurrentness");
    latency::Lock lock(mu_,latency::Source::Catalog,__LINE__,false,__func__);
    SearchDiagnostic::Stage("validate-source");
    const bool readable=opened_&&CanReadLocked(error);
    SearchDiagnostic::Source(batch.catalog_instance,batch.resolution_revision,source_snapshot_revision_,search_instance_,readable,batch.rebuild,batch.delta.upserts.size()+batch.shared_documents_.size(),batch.pending.size());
    SearchDiagnostic::Context(SearchDiagnostic::Attributing()?SearchDiagnostic::active->attribution.validation_site:1,batch.resolution_revision,source_snapshot_revision_,batch.catalog_instance,search_instance_,search_invalidations_?search_invalidations_->floor:0,search_invalidations_?62:30);
    if (SearchDiagnostic::Reject(!readable,6,true) || SearchDiagnostic::Reject(!source_snapshot_revision_valid_,7,true) ||
        SearchDiagnostic::Reject(batch.catalog_instance != search_instance_,8,true) || SearchDiagnostic::Reject(batch.channels.empty(),9,true) ||
        SearchChangedLocked(batch.channels,batch.resolution_revision,false,true))
        return Fail(error, "search-source-changed");
    if (error) error->clear();
    return true;
}

// Publication과 runtime Finish는 Catalog를 통해 직렬화된다. 성공한 포인터
// 교환은 할당하지 않으며 교체된 model은 unlock 뒤에 해제한다.
void RecordingCatalog::StopSearchPublication() {
    latency::Lock lock(mu_,latency::Source::Catalog,__LINE__,false,__func__);
    source_snapshot_revision_valid_=false;
}
bool RecordingCatalog::PublishSearchMembership(const SearchSourceBatch& batch,
    std::shared_ptr<const RecordingSearchModel> next,std::shared_ptr<const RecordingSearchModel>* output,std::string* error) const {
    {
        latency::Lock lock(mu_,latency::Source::Catalog,__LINE__,false,__func__);
        SearchDiagnostic::Context(4,batch.resolution_revision,source_snapshot_revision_,batch.catalog_instance,search_instance_,search_invalidations_?search_invalidations_->floor:0,search_invalidations_?62:30);
        if(SearchDiagnostic::Reject(!output,10)||SearchDiagnostic::Reject(!next,11)||SearchDiagnostic::Reject(!opened_,12)||
           SearchDiagnostic::Reject(!CanReadLocked(error),6)||SearchDiagnostic::Reject(!source_snapshot_revision_valid_,7)||
           SearchDiagnostic::Reject(batch.catalog_instance!=search_instance_,8)||SearchChangedLocked(batch.channels,batch.resolution_revision,false,true))
            return Fail(error,"search-source-changed");
        if(SearchDiagnostic::Reject(next.use_count()!=1,13))return Fail(error,"search-source-changed");
        auto* owned=const_cast<RecordingSearchModel*>(next.get());
        if(batch.delta.source_instance.rfind("recordings:",0)==0&&search_invalidations_&&batch.membership_epoch_){
            bool certified=true;
            if(batch.membership_epoch_!=search_invalidations_->membership_epoch) {
                std::array<SearchInvalidations::Receipt,SearchInvalidations::receipt_capacity> tail{};std::size_t count=0;
                auto memory=SearchResidency()->ReserveOwned(sizeof(tail),SearchModelResidency::Category::Preparation);
                if(SearchDiagnostic::Reject(!memory,14))return Fail(error,"search-source-changed");
                certified=!search_invalidations_->Cover(batch.membership_epoch_,batch.resolution_revision,
                    source_snapshot_revision_,&tail,&count);
                // 증분 모델은 게시 직전까지 연속 증명이 필요하다. 전체 인증 모델은 아래 scope 검사를 따른다.
                if(batch.membership_append_ && SearchDiagnostic::Reject(!certified,62,true))
                    return Fail(error,"search-source-changed");
                // 요청 scope는 같은 lock 안에서 currentness 검사를 통과했다.
                // 무관한 channel의 barrier는 선택적 전역 certificate를 무효화할 뿐,
                // 완전히 인증한 이 불변 model을 무효화하지 않는다.
                // coverage가 없으면 다음 요청은 다시 strict capture를 수행해야 한다.
                for(std::size_t i=0;certified&&i<count;++i)
                    if(SearchDiagnostic::Reject(std::find(batch.channels.begin(),batch.channels.end(),tail[i].channel)!=batch.channels.end(),15))
                        return Fail(error,"search-source-changed");
            }
            owned->membership_instance_=certified?search_instance_:0;
            owned->membership_epoch_=certified?search_invalidations_->membership_epoch:0;
        }
        output->swap(next);
    }
    if(error)error->clear();return true;
}

bool RecordingCatalog::RebaseRetentionSearchSource(SearchSourceBatch* batch,SearchModelLimits limits,std::string* error) const {
#ifdef RECORDING_SEARCH_TESTING
    ++search_retention_delta_work_test[0];
    bool applied=false;
    struct Count {bool& applied;~Count(){++search_retention_delta_work_test[applied?1:2];}} count{applied};
#endif
    SearchDiagnostic::Context(3,batch?batch->resolution_revision:0,0,batch?batch->catalog_instance:0,0,0,batch?10:0);
    const auto refused=[&](std::uint8_t reason){if(reason)SearchDiagnostic::Reject(true,reason);SearchDiagnostic::Rebase(2,reason);return Fail(error,"search-source-changed");};
    // reader가 비공개로 소유한 완전한 recordings-only capture만 앞으로 진행할 수 있다.
    // 공개된 model·observation resolution·공유 document block은 불변으로 유지하며
    // 기존 recapture 경로를 따른다.
    if(SearchDiagnostic::Reject(!batch,16)||
       SearchDiagnostic::Reject(!batch->rebuild,17)||
       SearchDiagnostic::Reject(!batch->pending.empty(),18)||
       SearchDiagnostic::Reject(!batch->shared_documents_.empty(),19)||
       SearchDiagnostic::Reject(batch->sharing_memory_.bytes(),20)||
       SearchDiagnostic::Reject(bool(batch->retry_model_),21)||
       SearchDiagnostic::Reject(!batch->delta.removed_ids.empty(),22)||
       SearchDiagnostic::Reject(batch->delta.source_instance.rfind("recordings:",0)!=0,23)||
       SearchDiagnostic::Reject(!limits.residency,24)||
       SearchDiagnostic::Reject(batch->residency_!=limits.residency.get(),25)||
       SearchDiagnostic::Reject(batch->memory.bytes()<limits.max_bytes,26)||
       SearchDiagnostic::Reject(batch->delta.revision!=batch->resolution_revision,27))return refused(0);
    try {
        latency::Lock lock(mu_,latency::Source::Catalog,__LINE__,false,__func__);
        const auto first_revision=batch->resolution_revision;
        const auto apply_cut=[&](bool completion_tail) {
            SearchDiagnostic::Context(3,batch->resolution_revision,source_snapshot_revision_,batch->catalog_instance,search_instance_,search_invalidations_?search_invalidations_->floor:0,search_invalidations_?62:30);
            if(SearchDiagnostic::Reject(!opened_,28)||
               SearchDiagnostic::Reject(!generation_backend_,29)||
               SearchDiagnostic::Reject(!CanReadLocked(error),30)||
               SearchDiagnostic::Reject(!source_snapshot_revision_valid_,31)||
               SearchDiagnostic::Reject(recovery_report_.projection_error_count,32)||
               SearchDiagnostic::Reject(recovery_report_.corrupt_line_count,33)||
               SearchDiagnostic::Reject(batch->catalog_instance!=search_instance_,34)||
               SearchDiagnostic::Reject(!search_invalidations_,35)||
               SearchDiagnostic::Reject(first_revision<search_invalidations_->floor,36)||
               SearchDiagnostic::Reject(batch->resolution_revision>source_snapshot_revision_,37))return refused(0);
            // 고정 invalidation ring을 재사용하며 영속 delta 소유자나 log를 두지 않는다.
            // 서로 다른 짧은 identity를 최대 32개만 허용하며 초과하면 strict recapture를 한다.
            std::array<SearchInvalidations::Entry,32> changes{};std::size_t count_changes=0;
            const auto id=[](const auto& entry){return entry.channel+std::strlen(entry.channel)+1;};
            for(const auto& entry:search_invalidations_->entries) {
                if(entry.revision<=first_revision)continue;
                if(!entry.channel[0]){SearchDiagnostic::Entry(entry.revision,entry.mutation_kind,2,entry.structural,entry.retention);return refused(44);}
                if(std::find(batch->channels.begin(),batch->channels.end(),entry.channel)==batch->channels.end())continue;
                SearchDiagnostic::Entry(entry.revision,entry.mutation_kind,1,entry.structural,entry.retention);
                if(!entry.retention||(completion_tail&&entry.revision>batch->resolution_revision&&entry.retention!=2))return refused(45);
                std::size_t at=0;for(;at<count_changes;++at)if(!std::strcmp(id(changes[at]),id(entry)))break;
                if(at==count_changes){if(at==changes.size())return refused(46);++count_changes;}
                if(entry.revision>changes[at].revision)changes[at]=entry;
            }
            // 전체 revision 구간에서 32개 고유 ID 한도를 먼저 적용한다. 이미 반영한 변경은 제외한다.
            if(completion_tail){
                const auto end=std::remove_if(changes.begin(),changes.begin()+count_changes,
                    [&](const auto& entry){return entry.revision<=batch->resolution_revision;});
                count_changes=static_cast<std::size_t>(end-changes.begin());
            }
            if(!count_changes)return refused(47);
            for(std::size_t i=0;i<count_changes;++i) {
                const auto& change=changes[i];SearchDiagnostic::Entry(change.revision,change.mutation_kind,1,change.structural,change.retention);const std::string key=id(change);
                const auto retired=RetiredLocked(key);
                const auto tomb=tombstones_v2_.find(key);
                if(change.retention==2) {
                    // 전체 source capture와 동일한 인증된 receipt·domain을 사용한다.
                    if(retired){if(retired->channel_id!=change.channel)return refused(48);}
                    else if(tomb==tombstones_v2_.end()||tomb->second.segment.channel_id!=change.channel)return refused(49);
                } else {
                    const auto segment=segments_v2_.find(key);const auto state=states_v2_.find(key);
                    if(retired||tomb!=tombstones_v2_.end()||tombstones_.count(key)||segment==segments_v2_.end()||
                       segment->second.channel_id!=change.channel||state==states_v2_.end()||
                       state->second.lifecycle!=RecordingLifecycle::DeletionPending)return refused(50);
                }
            }
            const auto revision=source_snapshot_revision_;
            // 선택적 retry 증명은 동일한 capture envelope 안에서만 유지한다.
            // 이번 rebase가 성공해도 이후 Finalize가 Build를 무효화할 수 있다.
            {
                // 문서 순회·압축은 Catalog/History lock 보유 시간을 늘리지 않는다.
                // 소유한 변경 identity는 unlock 중 ring이 순환해도 유지된다.
                latency::Lock::Unlocked outside(lock);
                auto& docs=batch->delta.upserts;
                const auto change_for=[&](const SearchDocument& d)->std::size_t {
                    for(std::size_t i=0;i<count_changes;++i)if(d.segment_id==id(changes[i]))return i;
                    return count_changes;
                };
                std::array<bool,32> seen{};std::size_t removed=0,bytes=sizeof(SearchSourceBatch)+sizeof(changes)+1024;
                for(const auto& d:docs) {
                    if(!AccountOwnedSearchDocument(d,&bytes,limits.max_bytes))return refused(51);
                    const auto i=change_for(d);if(i==count_changes)continue;
                    SearchDiagnostic::Entry(changes[i].revision,changes[i].mutation_kind,1,changes[i].structural,changes[i].retention);
                    if(d.kind!=SearchDocumentKind::Recording||d.channel_id!=changes[i].channel)return refused(52);
                    seen[i]=true;
                    if(changes[i].retention==2)++removed;
                    else if((d.unavailable_reason!="media-not-checked"&&d.unavailable_reason!="deletion-pending")||
                            d.unavailable_reason.capacity()<std::strlen("deletion-pending"))return refused(53);
                }
                for(std::size_t i=0;i<count_changes;++i)if(!seen[i]){SearchDiagnostic::Entry(changes[i].revision,changes[i].mutation_kind,1,changes[i].structural,changes[i].retention);return refused(54);}
                // 두 vector buffer 모두 이미 허용된 capture envelope 안에 들어간다.
                // 정확한 압축으로 제거된 payload와 여유 공간을 Build 전에 해제한다.
                const auto extra=docs.capacity()-docs.size()+(removed?docs.size()-removed:0);
                if(bytes>limits.max_bytes||extra>(limits.max_bytes-bytes)/sizeof(SearchDocument))return refused(55);
                std::size_t span_bytes=0;
                const auto available=limits.max_bytes-bytes-extra*sizeof(SearchDocument);
                for(const auto& entry:batch->segment_spans_) {
                    const auto charge=sizeof(entry)+4*sizeof(void*)+2*(entry.first.size()+1);
                    if(charge>available-span_bytes){batch->segment_spans_.clear();break;}
                    span_bytes+=charge;
                }
                std::vector<SearchDocument> compact;
                if(removed){compact.reserve(docs.size()-removed);if(compact.capacity()!=docs.size()-removed)return refused(56);}
                for(auto& d:docs) {
                    const auto i=change_for(d);
                    if(i<count_changes&&changes[i].retention==2)continue;
                    if(i<count_changes)d.unavailable_reason="deletion-pending";
                    if(removed)compact.push_back(std::move(d));
#ifdef RECORDING_SEARCH_TESTING
                    if(search_retention_delta_apply_test)search_retention_delta_apply_test();
#endif
                }
                if(removed)docs.swap(compact);
                // 압축은 segment grouping을 유지한다. 할당 없이 offset을 재구축하며
                // digest는 계속 capture한 불변 Raw를 나타낸다.
                // 삭제된 span은 사라지고 pending span은 입증된 lifecycle을 전달한다.
                for(auto it=batch->segment_spans_.begin();it!=batch->segment_spans_.end();) {
                    std::size_t at=0;for(;at<count_changes;++at)if(it->first==id(changes[at]))break;
                    if(at<count_changes&&changes[at].retention==2){it=batch->segment_spans_.erase(it);continue;}
                    auto& span=it->second;span.begin=span.count=span.shared_begin=span.shared_count=0;
                    if(at<count_changes)span.lifecycle=RecordingLifecycle::DeletionPending;
                    ++it;
                }
                if(!batch->segment_spans_.empty())for(std::size_t i=0;i<docs.size();++i) {
                    auto found=batch->segment_spans_.find(docs[i].segment_id);
                    if(found==batch->segment_spans_.end()){batch->segment_spans_.clear();break;}
                    auto& span=found->second;
                    if(!span.count)span.begin=i;
                    else if(span.begin+span.count!=i){batch->segment_spans_.clear();break;}
                    ++span.count;
                }
                batch->retry_model_.reset();batch->append_order_hint=false;
                batch->resolution_revision=revision;batch->delta.revision=revision;
                // 기존 strict retention rebase는 현재 query 내용을 입증하며 전역 bound-Finalize
                // 구간을 입증하지 않는다. 해당 결과는 계속 사용할 수 있지만 이후 재사용을 위한
                // 선택적 membership certificate는 부여하지 않는다.
                batch->membership_epoch_=0;
            }
            return true;
        };
        if(!apply_cut(false))return false;
        // 최초 cut의 잠금 밖 적용과 겹친 확정 삭제만 한 번 결속한다. 두 cut 모두 같은
        // instance·연속 원장·현재 영수증을 요구하며 최종 현재성 및 게시 검사는 그대로다.
        if(search_invalidations_&&SearchChangedLocked(batch->channels,batch->resolution_revision,false)&&
           !apply_cut(true))return false;
        SearchDiagnostic::Context(3,batch->resolution_revision,source_snapshot_revision_,batch->catalog_instance,search_instance_,search_invalidations_?search_invalidations_->floor:0,search_invalidations_?62:30);
        if(SearchDiagnostic::Reject(!opened_,38)||
           SearchDiagnostic::Reject(!CanReadLocked(error),39)||
           SearchDiagnostic::Reject(batch->catalog_instance!=search_instance_,40)||
           SearchDiagnostic::Reject(!source_snapshot_revision_valid_,41)||
           SearchDiagnostic::Reject(recovery_report_.projection_error_count,42)||
           SearchDiagnostic::Reject(recovery_report_.corrupt_line_count,43)||
           SearchChangedLocked(batch->channels,batch->resolution_revision,false,true))return refused(0);
#ifdef RECORDING_SEARCH_TESTING
        applied=true;
#endif
        SearchDiagnostic::Rebase(1);if(error)error->clear();return true;
    } catch(const RecordingRetainedReadError&) {SearchDiagnostic::Reject(true,57);SearchDiagnostic::Rebase(3,57);*batch=SearchSourceBatch{};return Fail(error,"search-source-unavailable");}
      catch(const RecordingResourceUnavailable&) {SearchDiagnostic::Reject(true,58);SearchDiagnostic::Rebase(3,58);*batch=SearchSourceBatch{};return Fail(error,"search-capacity-exceeded");}
      catch(const std::bad_alloc&) {SearchDiagnostic::Reject(true,59);SearchDiagnostic::Rebase(3,59);*batch=SearchSourceBatch{};return Fail(error,"search-capacity-exceeded");}
      catch(const std::length_error&) {SearchDiagnostic::Reject(true,60);SearchDiagnostic::Rebase(3,60);*batch=SearchSourceBatch{};return Fail(error,"search-capacity-exceeded");}
}

bool RecordingCatalog::CaptureSearchSource(const std::vector<std::string>& channels,
    const RecordingSearchModel* previous, SearchSourceBatch* result, std::string* error, SearchModelLimits limits, bool include_observations, SearchSourceBatch* retry_capture) const {
    return CaptureSearchSourceImpl(channels,previous,result,error,limits,include_observations,retry_capture,true,false);
}
bool RecordingCatalog::CaptureSearchSourceImpl(const std::vector<std::string>& channels,
    const RecordingSearchModel* previous, SearchSourceBatch* result, std::string* error, SearchModelLimits limits, bool include_observations, SearchSourceBatch* retry_capture,bool allow_raw_cut,bool allow_document_sharing) const {
    if (!result || result==retry_capture || channels.empty() || channels.size() > 32) return Fail(error, "search-invalid-channels");
    // 예외·부분 move를 포함해 이전 시도를 한 번만 소비한다. 현재 namespace 순회가
    // 중단된 뒤에는 그 시도를 다시 제공할 수 없다.
    SearchSourceBatch prior_capture;
    if(retry_capture)prior_capture=std::move(*retry_capture);
    for (const auto& channel : channels)
        if (!ValidateRecordingReferenceId(channel, nullptr)) return Fail(error, "search-invalid-channels");
    SearchDiagnostic::Stage("capture-source");
    SearchCapacityBegin("capture-source",limits.max_documents,limits.max_bytes,0,0);
    CaptureCost costs(mu_);
    bool optional_cut_owned=false,optional_sharing_owned=false;
    try {
        latency::Lock lock(mu_,latency::Source::Catalog,__LINE__,false,__func__);
        if (!opened_ || !CanReadLocked(error) || !source_snapshot_revision_valid_ || !search_instance_ ||
            recovery_report_.projection_error_count || recovery_report_.corrupt_line_count)
            return Fail(error, "search-source-unavailable");
        if(!search_invalidations_) {
            auto reservation=SearchResidency()->ReserveOwned(sizeof(SearchInvalidations));
            if(!reservation)return Fail(error,"search-capacity-exceeded");
            auto log=std::make_unique<SearchInvalidations>();log->memory=std::move(*reservation);
            log->floor=source_snapshot_revision_;search_invalidations_=std::move(log);
        }
        SearchSourceBatch batch;
        if(!limits.residency)limits.residency=SearchResidency();
        // 검증된 채널 목록은 배치가 별도로 소유한다.
        // 그 저장소는 공유 Residency에 예약하고 기존 문서 예산을 보존한다.
        const auto channel_cost=CaptureChannelBytes(channels);
        if(channel_cost>SIZE_MAX-limits.max_bytes)return Fail(error,"search-capacity-exceeded");
        auto charge=limits.residency->ReserveOwned(limits.max_bytes+channel_cost,SearchModelResidency::Category::SourceBatch);
        if(!charge){SearchCapacityReject("shared-reservation",0,limits.max_bytes);return Fail(error,"search-capacity-exceeded");}
        batch.memory=std::move(*charge);
        // 재시도에서도 채널 키 사본은 이 배치가 소유한다.
        batch.channels.reserve(channels.size());
        for(const auto& channel : channels) batch.channels.emplace_back(channel);
        // Valid SearchDocument의17개4096-byte text, 세64-entry 목록,64개3-text facts.
        // source adapter의 단일 DTO/복사 임시값은 vector envelope와 별도 예약한다.
        constexpr std::size_t temporary_bound=2*(sizeof(SearchDocument)+17*8192+
            3*64*(sizeof(std::string)+8192)+64*(sizeof(SearchEventFact)+3*8192));
        auto temporary=limits.residency->Reserve(temporary_bound,SearchModelResidency::Category::Preparation);
        if(!temporary){SearchCapacityReject("shared-temporary",0,temporary_bound);return Fail(error,"search-capacity-exceeded");}
        batch.catalog_instance = search_instance_;batch.resolution_revision = source_snapshot_revision_;
        costs.captured=batch.resolution_revision;costs.current=source_snapshot_revision_;
        batch.delta.source_instance = SearchSourceIdentity(search_instance_, channels);
        if(!include_observations)batch.delta.source_instance="recordings:"+batch.delta.source_instance;
        batch.delta.revision = source_snapshot_revision_;
        batch.delta.previous_revision = previous ? previous->revision() : 0;
        batch.rebuild = !previous || previous->source_instance() != batch.delta.source_instance ||
            previous->revision() < search_rebuild_revision_ ||
            SearchChangedLocked(channels,previous->revision(),true);
        if(batch.rebuild&&!include_observations&&previous&&
           previous->source_instance()==batch.delta.source_instance&&
           previous->revision()>=search_rebuild_revision_&&
           previous->revision()>=search_invalidations_->floor&&previous->revision()<batch.resolution_revision) {
            bool additions=false,covered=true;
            for(const auto& entry:search_invalidations_->entries) {
                if(entry.revision<=previous->revision()||!entry.structural)continue;
                if(entry.channel[0]&&std::find(channels.begin(),channels.end(),entry.channel)==channels.end())continue;
                if(!entry.channel[0]||!entry.new_bound_segment){covered=false;break;}
                additions=true;
            }
            batch.append_order_hint=covered&&additions;
        }
        const auto selected = [&](const std::string& channel) {
            return std::find(channels.begin(), channels.end(), channel) != channels.end();
        };
        batch.membership_epoch_=search_invalidations_->membership_epoch;
        // 복사한 증명은 Owner 비용을 별도로 계산하며 Raw나 model을 pin하지 않는다.
        std::array<SearchInvalidations::Receipt,SearchInvalidations::receipt_capacity> receipts{};
        std::size_t receipt_count=0,selected_receipts=0;
        auto proof_memory=limits.residency->ReserveOwned(sizeof(receipts),SearchModelResidency::Category::Preparation);
        const char* receipt_reason="ineligible";
        bool membership_append=segments_v2_.cold()&&!include_observations&&allow_document_sharing&&previous&&
            previous->membership_instance_==search_instance_&&previous->membership_epoch_&&
            proof_memory&&batch.rebuild&&
            previous->source_instance()==batch.delta.source_instance&&previous->residency()==limits.residency&&
            !previous->shared_documents_.empty()&&previous->revision()<batch.resolution_revision&&
            previous->revision()>=search_invalidations_->floor&&previous->revision()>=search_rebuild_revision_;
        if(membership_append){
            receipt_reason=search_invalidations_->Cover(previous->membership_epoch_,previous->revision(),
                batch.resolution_revision,&receipts,&receipt_count);
            if(!receipt_reason) {
                for(std::size_t i=0;i<receipt_count;++i)if(selected(receipts[i].channel))++selected_receipts;
                if(!selected_receipts||selected_receipts>SearchInvalidations::raw_limit)receipt_reason="raw-limit";
            }
            membership_append=!receipt_reason;
        }
#ifdef RECORDING_SEARCH_TESTING
        if(!search_membership_test_enabled){membership_append=false;receipt_reason="test-strict";}
        search_membership_reason_test=membership_append?"selected":receipt_reason;
#endif
        if(membership_append)batch.append_order_hint=true;
        batch.residency_=limits.residency.get();batch.max_documents_=limits.max_documents;batch.max_bytes_=limits.max_bytes;
        const bool remember=retry_capture&&!include_observations&&batch.rebuild&&!membership_append;
        const bool reuse=remember&&prior_capture.rebuild&&prior_capture.pending.empty()&&
            prior_capture.catalog_instance==batch.catalog_instance&&
            prior_capture.delta.source_instance==batch.delta.source_instance&&
            prior_capture.resolution_revision<=batch.resolution_revision&&
            prior_capture.residency_==batch.residency_&&prior_capture.max_documents_==limits.max_documents&&
            prior_capture.max_bytes_==limits.max_bytes;
        std::array<unsigned char,32> raw_digest{};std::size_t raw_size=0;
        bool raw_valid=false;
        std::size_t bytes = sizeof(batch),span_bytes=0;
        bool remember_spans=remember,optional_vector=false;
        const RecordingSearchModel* shared_source=nullptr;
        // 공유는 선택적이며 append-only invalidation 범위에 한정한다. 문서를 생략하기 전에
        // 증가분을 포함한 reference 용량을 허용받아야 한다.
        if(allow_document_sharing&&!include_observations&&batch.append_order_hint&&previous&&
           previous->residency()==limits.residency&&
           !previous->shared_documents_.empty()&&limits.max_documents<=SIZE_MAX/(2*sizeof(std::shared_ptr<const SearchDocument>))) {
            const auto size=limits.max_documents*sizeof(std::shared_ptr<const SearchDocument>);
            if(limits.residency->used()<=limits.residency->limit()&&size<=limits.residency->limit()-limits.residency->used()) {
                auto reservation=limits.residency->ReserveOwned(size,SearchModelResidency::Category::Preparation);
                if(reservation){
                    // 한 번만 할당한다. max_documents가 2의 거듭제곱이 아니면 임의의 vector 용량
                    // 증가가 순간적으로 2N envelope를 넘을 수 있다.
                    try {batch.shared_documents_.reserve(limits.max_documents);}
                    catch(const std::bad_alloc&){}catch(const std::length_error&){}
                    if(batch.shared_documents_.capacity()!=limits.max_documents) {
                        std::vector<std::shared_ptr<const SearchDocument>>{}.swap(batch.shared_documents_);
                    } else {batch.sharing_memory_=std::move(*reservation);optional_sharing_owned=true;shared_source=previous;
                    if(reuse&&prior_capture.retry_model_)shared_source=prior_capture.retry_model_.get();
#ifdef RECORDING_SEARCH_TESTING
                    remember_spans=remember_spans&&search_retry_projection_test_enabled;
#endif
                    }
                }
            }
        }

        membership_append=membership_append&&shared_source==previous;
        // 로컬 smoke 진단만 수행한다. 선택적 stderr와 고정 상한을 사용하며 API 필드나
        // 경로 선택 스위치는 없다. 선택됐다는 사실이 publication 성공을 뜻하지 않는다.
        if(SearchDiagnostic::Enabled()&&SearchDiagnostic::active&&SearchDiagnostic::active->id) {
            static std::atomic<unsigned> reported{0};const auto number=reported.fetch_add(1);
            if(number<128) {
                char line[768];const int length=std::snprintf(line,sizeof(line),
                    "[membership-proof] {\"request\":%u,\"instance\":%llu,\"from\":%llu,\"through\":%llu,\"revision\":%llu,\"receipts\":%zu,\"selectedRaw\":%zu,\"fastSelected\":%s,\"reason\":\"%s\",\"stored\":%zu,\"receiptBytes\":%zu,\"capacity\":%zu}\n",
                    SearchDiagnostic::active->id,(unsigned long long)batch.catalog_instance,
                    (unsigned long long)(previous?previous->membership_epoch_:0),(unsigned long long)batch.membership_epoch_,
                    (unsigned long long)batch.resolution_revision,receipt_count,selected_receipts,membership_append?"true":"false",
                    membership_append?"selected":receipt_reason?receipt_reason:"sharing-admission",
                    search_invalidations_->receipt_count,sizeof(SearchInvalidations::Receipt),SearchInvalidations::receipt_capacity);
                if(length>0&&length<int(sizeof(line)))SearchDiagnostic::Write(line,static_cast<std::size_t>(length));
            } else if(number==128)SearchDiagnostic::Write("[membership-proof-cap]\n",23);
        }

        const auto drop_spans=[&] {batch.segment_spans_.clear();bytes-=span_bytes;span_bytes=0;remember_spans=false;};
        const auto remember_span=[&](const std::string& id,RecordingLifecycle lifecycle,std::size_t begin,std::size_t shared_begin) {
            if(!remember_spans||!raw_valid)return true;
            const auto charge=sizeof(std::pair<const std::string,SearchSourceBatch::SegmentSpan>)+4*sizeof(void*)+2*(id.size()+1);
            const auto slack=(batch.delta.upserts.capacity()-batch.delta.upserts.size())*sizeof(SearchDocument);
            if(bytes>limits.max_bytes||slack>limits.max_bytes-bytes||charge>limits.max_bytes-bytes-slack){drop_spans();return true;}
            bytes+=charge;span_bytes+=charge;
            batch.segment_spans_.emplace(id,SearchSourceBatch::SegmentSpan{raw_digest,raw_size,begin,batch.delta.upserts.size()-begin,lifecycle,
                shared_begin,batch.shared_documents_.size()-shared_begin});
            return true;
        };
        const auto add = [&](SearchDocument d) {
            // 한 번 검증·비용 계산한 뒤, 유효한 문서를 밀어내게 된다면 할당 전에 선택적 span
            // 소유권을 버린다. 이전 구현은 span이 존재하는 동안 모든 필드를 두 번씩
            // 검증했다.
            auto& documents=batch.delta.upserts;
            search_capacity_diagnostic.documents=documents.size();
            search_capacity_diagnostic.capacity=documents.capacity();
            search_capacity_diagnostic.index=documents.size();
            const auto refused=[&](){if(optional_vector||optional_sharing_owned)throw OptionalCaptureCapacity{};return false;};
            if(documents.size()+batch.shared_documents_.size()>=limits.max_documents){SearchCapacityReject("document-count",documents.size(),1);return refused();}
            auto next=bytes;
            if(!AccountOwnedSearchDocument(d,&next,SIZE_MAX))return refused();
            const auto required=documents.size()+1;
            const auto capacity=documents.capacity()<required?
                required+std::min({documents.capacity()?documents.capacity()-1:std::size_t{0},
                    std::size_t{1023},limits.max_documents-required}):documents.capacity();
            const auto extra=capacity-required+(documents.capacity()<required?documents.capacity():0);
            if(span_bytes&&(next>limits.max_bytes||extra>(limits.max_bytes-next)/sizeof(SearchDocument))){
                next-=span_bytes;drop_spans();
            }
            if(next>limits.max_bytes||extra>(limits.max_bytes-next)/sizeof(SearchDocument)){
                SearchCapacityReject("vector-relocation",next,extra>SIZE_MAX/sizeof(SearchDocument)?SIZE_MAX:extra*sizeof(SearchDocument));return refused();
            }
            if(documents.capacity()<required){
                if(costs.enabled){++costs.growths;costs.relocated+=documents.size();}
                documents.reserve(capacity);
            }
            if(documents.capacity()-required>(limits.max_bytes-next)/sizeof(SearchDocument)){
                SearchCapacityReject("vector-capacity",next,(documents.capacity()-required)*sizeof(SearchDocument));return refused();
            }
            documents.push_back(std::move(d));bytes=next;return true;
        };
        // 저장된 locator의 시각만 소비한다. 여기서 미확정 관측의 epoch/시각을 새로 추정하지 않는다.
        const auto locate = [&](SearchDocument& d, const FrameLocatorV1& locator) {
            d.segment_id = locator.segment_id;d.media_pts = locator.frame.pts;
            d.time_base_num = locator.frame.time_base_num;d.time_base_den = locator.frame.time_base_den;
            const auto found = segments_.find(locator.segment_id);
            if (found == segments_.end() || found->second.channel_id != d.channel_id) {
                d.unavailable_reason = "missing-original";return;
            }
            d.source_id=found->second.source_id;d.media_epoch_id=found->second.stream_epoch_id;
            d.unavailable_reason = State(found->second.lifecycle);
            Point(d, Ns(locator.frame.utc_ms));d.time_provenance = "legacy-locator";
        };
        const auto v1 = [&](const AnalysisObservationV1& o) {
            if (!selected(o.channel_id)) return true;
            SearchDocument d;d.id = "o1:" + Key(o.observation_id);d.kind = SearchDocumentKind::Observation;
            d.channel_id=o.channel_id;d.observation_id=o.observation_id;d.track_id=o.track_id;d.object=o.class_label;
            d.event_ids=o.event_ids;d.zone_ids=o.zone_ids;d.rule_ids=o.rule_ids;
            locate(d,o.frame_locator);return add(std::move(d));
        };
        const auto v2 = [&](const AnalysisObservationV2& o) {
            if (!selected(o.channel_id)) return true;
            auto d=Observation(o,"o2:");if(o.frame_locator)locate(d,*o.frame_locator);
            return add(std::move(d));
        };
        const auto referenced = [&](const ReferencedObservationV1& pair) {
            if (!selected(pair.observation.channel_id)) return true;
            auto d=Observation(pair.observation,"or:");d.reference_id=pair.reference.reference_id;
            // 참조는 고정 크기 필드/문자열 계약이다. 사본과 임시값의 비용을 먼저 계상한다.
            const auto size=SerializeRecordingConsumerReferenceV1(pair.reference).size();
            if (size > limits.max_bytes/4 || bytes > limits.max_bytes-size*4) return false;
            bytes+=size*4;
            const auto index=batch.delta.upserts.size();
            if(!add(std::move(d)))return false;
            batch.pending.push_back({index,pair.reference});return true;
        };
        if (batch.rebuild) {
            for (const auto& [id,s] : segments_) {
                if(membership_append)break; // The certified base already contains these unchanged legacy rows.
                if (!selected(s.channel_id) || s.lifecycle == RecordingLifecycle::Deleted || tombstones_.count(id)) continue;
                SearchDocument d;d.id="s1:"+Key(id);d.channel_id=s.channel_id;d.segment_id=id;
                d.source_id=s.source_id;d.media_epoch_id=s.stream_epoch_id;d.stream_epoch_id=s.stream_epoch_id;d.media_end_pts=s.end.pts;d.start_ns=Ns(s.start.utc_ms);d.end_ns=Ns(s.end.utc_ms);
                if (!d.start_ns || !d.end_ns || *d.start_ns>=*d.end_ns) {d.start_ns.reset();d.end_ns.reset();}
                d.media_pts=s.start.pts;d.time_base_num=s.start.time_base_num;d.time_base_den=s.start.time_base_den;
                d.time_provenance="legacy-segment";d.unavailable_reason=State(s.lifecycle);
                if(!add(std::move(d)))return Fail(error,"search-capacity-exceeded");
            }
            // 동일한 Catalog cut이 인증된 cursor와 비용을 계산한 각 row를 보호한다.
            // iterator++마다 root·chunk 순회를 반복하거나 방금 관측한 존재를 다시 입증하려고
            // segment를 재획득하지 않는다.
            // 제한된 cut은 이미 인증한 raw row를 move로 유지한다.
            // history clone이나 두 번째 raw 사본은 없으며 각 row는 보관하기 전에 자신의
            // 64KiB 읽기 workspace를 해제한다. 선택적 cut이 한도에 들어오지 않으면
            // 기존 lock 안의 순회와 변경 없는 admission 조건을 사용한다.
            struct CutRow {SearchModelResidency::Reservation key_memory;std::string id;RecordingColdRow raw;RecordingLifecycle lifecycle;};
            SearchModelResidency::Reservation cut_memory;
            memory_diagnostic::Gauge diagnostic_cut_rows(memory_diagnostic::SourceCutRows);
            std::vector<CutRow> cut;
            std::optional<decltype(segments_v2_)> view;
            std::size_t cut_bytes=0;
            bool detached=false;
            if(!membership_append&&allow_raw_cut&&!include_observations&&segments_v2_.cold()){
                const auto count=segments_v2_.size();
                if(count<=limits.max_bytes/sizeof(CutRow)){
                    const auto meta=count*sizeof(CutRow);
                    const auto used=limits.residency->used();
                    if(used<=limits.residency->limit()&&meta<=limits.residency->limit()-used){
                        auto ticket=limits.residency->ReserveOwned(meta,SearchModelResidency::Category::SourceCut);
                        if(ticket){
                            cut_memory=std::move(*ticket);cut.reserve(count);cut_bytes=meta;
                            { CaptureCost::Interval read(costs.read_ns,costs.read_observed,costs.enabled);
                            try { detached=segments_v2_.VisitRawOwned([&](const auto& id,RecordingColdRow& row){
                                latency::CaptureSubcost consumer_cost(latency::CutConsumer);
                                const auto retained=row.bytes.capacity()+1;
                                const auto key=2*(id.size()+1);
                                if(cut.size()==count||retained>limits.max_bytes-cut_bytes||key>limits.max_bytes-cut_bytes-retained)return false;
#ifdef RECORDING_SEARCH_TESTING
                                ++search_projection_work_test[0];
#endif
                                // key·control 저장 공간은 raw workspace와 별도로 비용을 계산한다.
                                // row workspace는 이미 raw와 제한된 ID를 합한 크기보다 크다.
                                auto key_owner=row.memory.Split(key);
                                auto owned=row.memory.Split(retained);
                                key_owner.DiagnosticCategory(SearchModelResidency::Category::SourceCut);owned.DiagnosticCategory(SearchModelResidency::Category::SourceCut);
                                row.memory=std::move(owned);
                                cut_bytes+=retained+key;costs.raw_bytes+=row.bytes.size();
                                const auto lifecycle=EffectiveLifecycleV2Locked(id,true);
                                cut.push_back({std::move(key_owner),id,std::move(row),lifecycle});diagnostic_cut_rows.Set(cut.size());
                                return true;
                            }); } catch(const RecordingResourceUnavailable&) { detached=false; }
                            }
                            if(detached){optional_cut_owned=true;view.emplace(segments_v2_.ColdReadView());costs.cut_rows=cut.size();costs.cut_charge=cut_bytes;}
                            else {std::vector<CutRow>{}.swap(cut);diagnostic_cut_rows.Set(0);cut_memory={};cut_bytes=0;}
                        }
                    }
                }
            }
            RecordingLifecycle cut_lifecycle=RecordingLifecycle::Unknown;
            const auto current_lifecycle=[&](const auto& id){return detached||membership_append?cut_lifecycle:EffectiveLifecycleV2Locked(id,true);};
            const auto add_shared=[&](std::shared_ptr<const SearchDocument> document) {
                if(batch.delta.upserts.size()+batch.shared_documents_.size()>=limits.max_documents)return false;
                auto next=bytes;if(!AccountOwnedSearchDocument(*document,&next,limits.max_bytes))return false;
                batch.shared_documents_.push_back(std::move(document));bytes=next;if(costs.attribution)++costs.shared;
#ifdef RECORDING_SEARCH_TESTING
                ++search_projection_work_test[2];
#endif
                return true;
            };
            bool counted_current_raw=false;
            const auto consume=[&](const auto& id,const auto& s) {
                counted_current_raw=false;
                ++costs.rows;
                const auto lifecycle=current_lifecycle(id);
                const auto begin=batch.delta.upserts.size(),shared_begin=batch.shared_documents_.size();
                if (lifecycle==RecordingLifecycle::Deleted) return remember_span(id,lifecycle,begin,shared_begin);
                const auto segment = [&](const RecordingUtcMappingV1* m) {

                    const auto document_id="s2:"+Key(id)+Key(m?m->mapping_id:"");
                    if(shared_source) {
                        auto old=shared_source->SharedDocument(document_id);
                        const auto known=m&&m->provenance!="unknown"&&m->utc_start_ns&&m->utc_end_ns&&*m->utc_start_ns<*m->utc_end_ns;
                        // 완전한 projection을 현재 인증된 DTO 및 별도로 판정한 lifecycle과
                        // 직접 비교한다.
                        // SourceBinding을 획득하거나 새 authority 경계를 만들지 않는다.
                        if(old&&old->kind==SearchDocumentKind::Recording&&old->id==document_id&&old->channel_id==s.channel_id&&old->segment_id==id&&
                           old->source_id==s.source_id&&old->store_id==s.store_id&&old->media_epoch_id==s.media_epoch_id&&old->stream_epoch_id==s.media_epoch_id&&
                           old->media_pts==std::optional<std::int64_t>(m?m->start_pts:s.media_start_pts)&&old->media_end_pts==(m?std::optional<std::int64_t>(m->end_pts):s.media_end_pts)&&
                           old->time_base_num==s.time_base_num&&old->time_base_den==s.time_base_den&&old->unavailable_reason==State(lifecycle)&&
                           old->start_ns==(known?m->utc_start_ns:std::nullopt)&&old->end_ns==(known?m->utc_end_ns:std::nullopt)&&
                           old->time_provenance==(m?m->provenance:std::string{})&&old->uncertainty_ns==(m?m->uncertainty_ns:std::nullopt)&&
                           old->playback_segment_id.empty()&&old->playback_event_id.empty()&&old->playback_job_id.empty()&&old->observation_id.empty()&&
                           old->reference_id.empty()&&old->analysis_namespace.empty()&&old->track_id.empty()&&old->object.empty()&&
                           old->event_ids.empty()&&old->zone_ids.empty()&&old->rule_ids.empty()&&old->event_facts.empty()) {
                            return add_shared(std::move(old));
                        }
                    }
#ifdef RECORDING_SEARCH_TESTING
                    ++search_projection_work_test[1];
#endif
                    if(costs.attribution)++costs.materialized;
                    SearchDocument d;d.id="s2:"+Key(id)+Key(m?m->mapping_id:"");d.channel_id=s.channel_id;d.segment_id=id;
                    d.source_id=s.source_id;d.store_id=s.store_id;d.media_epoch_id=s.media_epoch_id;d.stream_epoch_id=s.media_epoch_id;d.media_end_pts=m?m->end_pts:s.media_end_pts;d.media_pts=m?m->start_pts:s.media_start_pts;
                    d.time_base_num=s.time_base_num;d.time_base_den=s.time_base_den;d.unavailable_reason=State(lifecycle);
                    if(m){d.time_provenance=m->provenance;d.uncertainty_ns=m->uncertainty_ns;
                        if(m->provenance!="unknown"&&m->utc_start_ns&&m->utc_end_ns&&*m->utc_start_ns<*m->utc_end_ns){
                            d.start_ns=m->utc_start_ns;d.end_ns=m->utc_end_ns;}}
                    return add(std::move(d));
                };
                if (s.mappings.empty()) {if(!segment(nullptr))return false;}
                else for(const auto& mapping:s.mappings)if(!segment(&mapping))return false;
                return remember_span(id,lifecycle,begin,shared_begin);
            };
            const auto excluded=[&](const auto& id){
                // channel 제외 조건이 현재 lifecycle 오류를 숨기지 않는다.
                ++costs.rows;++costs.excluded;
#ifdef RECORDING_SEARCH_TESTING
                if(!detached&&segments_v2_.cold()&&!counted_current_raw)++search_projection_work_test[0];
#endif
                counted_current_raw=false;
                (void)current_lifecycle(id);return true;
            };
            const auto raw_consumer=[&](const std::string& id,const std::string& raw)->std::optional<bool>{
#ifdef RECORDING_SEARCH_TESTING
                if(!detached&&segments_v2_.cold())++search_projection_work_test[0];
#endif
                counted_current_raw=true;
                raw_valid=false;
                if(!remember||(shared_source&&!remember_spans))return {};
#if MEDIA_SERVER_USE_OPENSSL
                unsigned digest_size=0;
                raw_valid=EVP_Digest(raw.data(),raw.size(),raw_digest.data(),&digest_size,EVP_sha256(),nullptr)==1&&digest_size==raw_digest.size();
#endif
                raw_size=raw.size();
                if(!raw_valid||!reuse)return {};
                const auto prior=prior_capture.segment_spans_.find(id);
                if(prior==prior_capture.segment_spans_.end())return {};
                const auto span=prior->second;
                if(span.raw_bytes!=raw_size||span.digest!=raw_digest)return {};
                const auto lifecycle=current_lifecycle(id);
                // state는 segment raw와 별개다. lifecycle이 바뀌면 strict 경로를 사용하며
                // 삭제된 row를 결과로 move하지 않는다.
                if(lifecycle!=span.lifecycle)return {};
                if(span.begin>prior_capture.delta.upserts.size()||span.count>prior_capture.delta.upserts.size()-span.begin)return {};
                // 현재 raw row는 위에서 인증했다. 공유 span은 소비한 비공개 pre-Build batch에만
                // 속하며 model revision이나 과거 DTO를
                // 그 인증의 증거로 취급하지 않는다.
                if(span.shared_count&&(!shared_source||span.shared_begin>prior_capture.shared_documents_.size()||
                   span.shared_count>prior_capture.shared_documents_.size()-span.shared_begin))return {};
                const auto begin=batch.delta.upserts.size(),shared_begin=batch.shared_documents_.size();
                for(std::size_t i=span.begin;i<span.begin+span.count;++i){
                    const auto& d=prior_capture.delta.upserts[i];
                    if(d.segment_id!=id||d.kind!=SearchDocumentKind::Recording||!selected(d.channel_id))return {};
                }
                for(std::size_t i=span.shared_begin;i<span.shared_begin+span.shared_count;++i){
                    const auto& d=prior_capture.shared_documents_[i];
                    if(!d||d->segment_id!=id||d->kind!=SearchDocumentKind::Recording||!selected(d->channel_id))return {};
                }
                for(std::size_t i=span.begin;i<span.begin+span.count;++i)
                    if(!add(std::move(prior_capture.delta.upserts[i])))return false;
                for(std::size_t i=span.shared_begin;i<span.shared_begin+span.shared_count;++i)
                    if(!add_shared(std::move(prior_capture.shared_documents_[i])))return false;
                prior_capture.segment_spans_.erase(prior);++costs.rows;++costs.reused;++batch.reused_segments_;
                return remember_span(id,lifecycle,begin,shared_begin);
            };
            bool complete=true;
            if(membership_append){
                {
                    latency::Lock::Unlocked outside(lock);
                    CaptureCost::Interval outside_cost(costs.outside_ns,costs.outside_observed,costs.enabled);
                    for(const auto& document:previous->shared_documents_){
                        for(std::size_t i=0;i<receipt_count;++i)
                            if(document->segment_id==receipts[i].id){SearchDiagnostic::Context(5,batch.resolution_revision,0,batch.catalog_instance,0,0,10);SearchDiagnostic::Reject(true,61,true);return Fail(error,"search-source-changed");}
                        if(!add_shared(document))throw OptionalCaptureCapacity{};
                    }
                }
                for(std::size_t i=0;i<receipt_count&&complete;++i) {
                    if(!selected(receipts[i].channel))continue;
                    // 선택한 모든 receipt는 Catalog 안에서 현재 Raw와 허용된 binding envelope를
                    // 다시 획득한다. Catalog 밖에서 준비하는 동안 cold row 하나와
                    // binding 하나를 보유한다.
                    SearchDiagnostic::Context(5,batch.resolution_revision,source_snapshot_revision_,batch.catalog_instance,search_instance_,search_invalidations_?search_invalidations_->floor:0,search_invalidations_?62:30);
                    if(SearchDiagnostic::Reject(!CanReadLocked(error),6,true)||SearchDiagnostic::Reject(!source_snapshot_revision_valid_,7,true)||SearchDiagnostic::Reject(batch.catalog_instance!=search_instance_,8,true)||
                       SearchChangedLocked(channels,batch.resolution_revision,false,true))return Fail(error,"search-source-changed");
                    const std::string id=receipts[i].id;
                    const auto current=segments_v2_.find(id);SourceBindingHandle binding;
                    if(current==segments_v2_.end()||current->second.channel_id!=receipts[i].channel||
                       EffectiveLifecycleV2Locked(id)!=RecordingLifecycle::Finalized||
                       !AcquireSourceBindingOwnedLocked(id,&binding,error)||!binding)
                        return Fail(error,"search-source-unavailable");
                    const auto& segment=current->second;cut_lifecycle=RecordingLifecycle::Finalized;
                    latency::Lock::Unlocked outside(lock);
                    CaptureCost::Interval outside_cost(costs.outside_ns,costs.outside_observed,costs.enabled);
#ifdef RECORDING_SEARCH_TESTING
                    if(search_outside_raw_cut_test)search_outside_raw_cut_test();
#endif
                    complete=consume(id,segment);
#ifdef RECORDING_SEARCH_TESTING
                    ++search_projection_work_test[0];
#endif
                }
                batch.membership_append_=true;
#ifdef RECORDING_SEARCH_TESTING
                ++search_membership_work_test;
#endif
            } else if(detached){
                latency::Lock::Unlocked outside(lock);
                CaptureCost::Interval outside_cost(costs.outside_ns,costs.outside_observed,costs.enabled);
#ifdef RECORDING_SEARCH_TESTING
                if(search_outside_raw_cut_test)search_outside_raw_cut_test();
#endif
                // 모든 배열에 mapping과 codec metadata가 포함된다. 이는 할당 크기의 상한 힌트일 뿐
                // parser 개수나 document 개수가 아니다.
                // 전체 document vector를 반복해서 재배치하지 않도록 한다.
                std::size_t hint=reuse?prior_capture.delta.upserts.size():batch.delta.upserts.size();
                // retry는 이미 인증된 이전 vector 크기를 보유한다.
                // 할당 힌트로만 사용하며 새 row·변경된 row·삭제된 row는 아래에서 동일한
                // 전체 raw·lifecycle 검사를 계속 수행한다.
                if(!reuse)for(const auto& row:cut){
                    const auto choice=view->RawChannelSelection(row.id,row.raw.bytes,channels);
                    if(choice&&!*choice)continue;
                    const auto n=std::max(std::size_t{1},ingress::InspectStrictJsonStorageShape(row.raw.bytes).array_elements);
                    if(n>limits.max_documents-hint){hint=0;break;}
                    hint+=n;
                }
                const auto old_capacity=batch.delta.upserts.capacity();
                if(!shared_source&&hint>old_capacity&&bytes<=limits.max_bytes&&
                   old_capacity<=(limits.max_bytes-bytes)/sizeof(SearchDocument)&&
                   hint<=(limits.max_bytes-bytes)/sizeof(SearchDocument)-old_capacity){
                    optional_vector=true;
                    batch.delta.upserts.reserve(hint);
                    if(batch.delta.upserts.capacity()>(limits.max_bytes-bytes)/sizeof(SearchDocument))
                        throw OptionalCaptureCapacity{};
                    costs.vector_hint=hint;
                }
                for(auto& row:cut){
                    cut_lifecycle=row.lifecycle;
                    if(!view->ConsumeOwnedChannelEntry(row.id,std::move(row.raw),channels,consume,excluded,&costs.memo,raw_consumer)){
                        complete=false;break;
                    }
                }
                if(complete&&optional_vector){
                    // 힌트의 여유 공간을 BuildOwned의 별도 index admission으로 넘기지 않는다.
                    // 두 buffer 비용을 이 batch에 계산하며 압축한다. 한도를 충족하지 못하면
                    // 정리한 뒤 기존 streaming 경로로 돌아간다.
                    auto& documents=batch.delta.upserts;
                    if(documents.capacity()>documents.size()){
                        if(bytes>limits.max_bytes||documents.capacity()>(limits.max_bytes-bytes)/sizeof(SearchDocument))
                            throw OptionalCaptureCapacity{};
                        std::vector<SearchDocument> compact;
                        compact.reserve(documents.size());
                        if(compact.capacity()!=documents.size())throw OptionalCaptureCapacity{};
                        for(auto& document:documents)compact.push_back(std::move(document));
                        documents.swap(compact);
                        if(costs.enabled){++costs.growths;costs.relocated+=documents.size();}
                    }
                }
            }else complete=segments_v2_.ForEachChannelEntry(channels,consume,excluded,&costs.memo,raw_consumer);
            if(!complete){if(optional_sharing_owned)throw OptionalCaptureCapacity{};return Fail(error,"search-capacity-exceeded");}
            if(include_observations&&(!observations_.ForEach(v1)||!observations_v2_.ForEach(v2)||!referenced_observations_.ForEach(referenced)))
                return Fail(error,"search-capacity-exceeded");
        } else if(include_observations) {
            std::set<std::pair<RecordingMutationType,std::string>> changed;
            for(const auto& change:search_changes_)if(change.revision>previous->revision())changed.emplace(change.type,change.id);
            for(const auto& [type,id]:changed) {
                if(type==RecordingMutationType::ObservationPut){const auto it=observations_.find(id);
                    if(it!=observations_.end()&&!v1(it->second))return Fail(error,"search-capacity-exceeded");}
                else if(type==RecordingMutationType::ObservationV2Put){const auto it=observations_v2_.find(id);
                    if(it!=observations_v2_.end()&&!v2(it->second))return Fail(error,"search-capacity-exceeded");}
                else {const auto it=referenced_observations_.find(id);
                    if(it!=referenced_observations_.end()&&!referenced(it->second))return Fail(error,"search-capacity-exceeded");}
            }
        }
        SearchDiagnostic::Source(batch.catalog_instance,batch.resolution_revision,source_snapshot_revision_,search_instance_,true,batch.rebuild,batch.delta.upserts.size()+batch.shared_documents_.size(),batch.pending.size());
        if(batch.shared_documents_.empty()) {
            std::vector<std::shared_ptr<const SearchDocument>>{}.swap(batch.shared_documents_);
            batch.sharing_memory_={};
        }
        costs.current=source_snapshot_revision_;
        *result=std::move(batch);costs.complete=true;if(error)error->clear();return true;
    } catch(const OptionalCaptureCapacity&) {
        prior_capture=SearchSourceBatch{};
#ifdef RECORDING_SEARCH_TESTING
        if(optional_sharing_owned)++search_projection_work_test[3];
#endif
        return CaptureSearchSourceImpl(channels,previous,result,error,limits,include_observations,nullptr,false,allow_document_sharing&&!optional_sharing_owned);
    } catch(const RecordingResourceUnavailable&) {
        if(!optional_cut_owned&&!optional_sharing_owned)throw;
        // 모든 cut·batch 소유자와 Catalog lock의 정리가 끝났다. 선택적으로 보관한 raw가
        // streaming 여유 공간을 차지해 새로운 거부를 일으키면 안 된다.
        // 일부만 소비한 retry는 버리고 lock 안에서 strict 시도를 한 번 수행한다.
        prior_capture=SearchSourceBatch{};
#ifdef RECORDING_SEARCH_TESTING
        if(optional_sharing_owned)++search_projection_work_test[3];
#endif
        return CaptureSearchSourceImpl(channels,previous,result,error,limits,include_observations,nullptr,false,allow_document_sharing&&!optional_sharing_owned);
    } catch(const RecordingRetainedReadError&) {return Fail(error,"search-source-unavailable");}
      catch(const std::bad_alloc&) {SearchCapacityReject("allocation-exception",0,0);return Fail(error,"search-capacity-exceeded");}
      catch(const std::length_error&) {SearchCapacityReject("length-exception",0,0);return Fail(error,"search-capacity-exceeded");}
}
} // namespace recording
