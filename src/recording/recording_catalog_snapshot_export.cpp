#include "recording/recording_latency_trace.h"
// 파일 용도: 녹화 카탈로그 snapshot의 export와 직렬화 로직을 구현한다.
#include "recording/recording_catalog.h"
#include "recording/recording_catalog_snapshot.h"
#include <algorithm>
#include <map>
#include <set>
#include <tuple>
#include <stdexcept>
#include "recording_history_index.h"
#include "recording_catalog_history.h"

namespace recording {
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
thread_local std::uint64_t snapshot_export_calls=0,snapshot_spool_serializations=0,checkpoint_spool_logical=0,checkpoint_spool_allocated=0;
#endif
namespace {
bool Fail(std::string* error, const char* message) {
    if (error) *error = message;
    return false;
}
std::string Quote(const std::string& value) {
    std::string result = "\"";
    for (const unsigned char c : value) {
        switch (c) {
            case '"': result += "\\\""; break;
            case '\\': result += "\\\\"; break;
            case '\n': result += "\\n"; break;
            case '\r': result += "\\r"; break;
            case '\t': result += "\\t"; break;
            default:
                if (c < 32) {
                    const char* hex = "0123456789abcdef";
                    result += "\\u00"; result += hex[c >> 4]; result += hex[c & 15];
                } else result += static_cast<char>(c);
        }
    }
    return result + '"';
}
// ordinal 순서의 완전한 cursor 두 개가 기존 ID별 비교와 정확히 같은 필드를 결속한다.
// 잠긴 export 하나에만 속하며 영속화하거나 cut·owner를 넘어 재사용하지 않는다.
class AppliedPrefixDigest {
public:
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
    AppliedPrefixDigest():context_(EVP_MD_CTX_new(),EVP_MD_CTX_free) {
        if(!context_||EVP_DigestInit_ex(context_.get(),EVP_sha256(),nullptr)!=1)throw std::runtime_error("prefix digest init");
    }
    void Add(const RecordingIdentityFirstAcceptance& first) {
        const auto& r=first.first_row;
        for(const auto& value:{first.mutation_id,std::to_string(first.first_global_ordinal),RecordingMutationTypeName(r.type),
            r.entity_id,std::to_string(r.occurred_at_ms),r.identity,r.reservation?std::string("1"):std::string("0")})Field(value);
        if(r.reservation){const auto& o=*r.reservation;for(const auto& value:{o.schema,o.store_id,o.request_id,o.segment_id,o.channel_id,std::to_string(o.sequence)})Field(value);}
    }
    void Field(const std::string& value) {
            std::array<unsigned char,8> size{};auto n=static_cast<std::uint64_t>(value.size());
            for(unsigned i=0;i<8;++i){size[i]=n&255;n>>=8;}
            if(EVP_DigestUpdate(context_.get(),size.data(),size.size())!=1||
               EVP_DigestUpdate(context_.get(),value.data(),value.size())!=1)throw std::runtime_error("prefix digest update");
    }
    std::array<unsigned char,32> Finish(){std::array<unsigned char,32> result{};unsigned size=0;
        if(EVP_DigestFinal_ex(context_.get(),result.data(),&size)!=1||size!=result.size())throw std::runtime_error("prefix digest finish");
        return result;}
private:
    std::unique_ptr<EVP_MD_CTX,decltype(&EVP_MD_CTX_free)> context_;
#else
    void Add(const RecordingIdentityFirstAcceptance&){throw std::runtime_error("prefix digest unsupported");}
    std::array<unsigned char,32> Finish(){throw std::runtime_error("prefix digest unsupported");}
#endif
};
bool SameOrder(const RecordingOrderReservationV1& a, const RecordingOrderReservationV1& b) {
    return std::tie(a.schema,a.store_id,a.request_id,a.segment_id,a.channel_id,a.sequence) ==
           std::tie(b.schema,b.store_id,b.request_id,b.segment_id,b.channel_id,b.sequence);
}
bool JobType(RecordingMutationType type) {
    return type == RecordingMutationType::DerivedJobIntent || type == RecordingMutationType::DerivedJobFiles ||
        type == RecordingMutationType::DerivedJobReady || type == RecordingMutationType::DerivedJobCommitted ||
        type == RecordingMutationType::DerivedJobComplete || type == RecordingMutationType::DerivedJobFailed;
}
}

bool RecordingCatalog::ExportGenerationSnapshot(const RecordingIdentityChainResult& chain,
    std::uint64_t generation, std::uint64_t cut, RecordingCatalogSnapshot* output, std::string* error) const {
    recording::latency::Lock lock(mu_,recording::latency::Source::Catalog,__LINE__,false,__func__);
    return ExportGenerationSnapshotLocked(chain,generation,cut,output,error);
}
bool RecordingCatalog::ExportGenerationSnapshotLocked(const RecordingIdentityChainResult& chain,
    std::uint64_t generation,std::uint64_t cut,RecordingCatalogSnapshot* output,std::string* error) const {
    try {
        if (!output || !opened_ || !derived_job_state_authoritative_ || !journal_.managed_ ||
            !CanWriteLocked(error)) return Fail(error,"snapshot export authority unavailable");
        return ExportGenerationValuesLocked(journal_.ManagedStoreId(),chain,generation,cut,output,error);
    } catch (...) { return Fail(error,"snapshot export authority failure"); }
}
bool RecordingCatalog::ExportGenerationValuesLocked(const std::string& store,
    const RecordingIdentityChainResult& chain,std::uint64_t generation,std::uint64_t cut,
    RecordingCatalogSnapshot* output,std::string* error,const RecordingCatalogSnapshotRowVisitor& visitor) const {
    try {
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
        ++snapshot_export_calls;
#endif
        if (!output || !ValidateOpaqueId(store,error)) return Fail(error,"snapshot value store/output invalid");
        RecordingCatalogSnapshot result;
        result.store_id = store; result.generation = generation;
        result.cut_ordinal = cut; result.identity_head = chain.head;
        if (chain.store_id != result.store_id || !chain.shards ||
            (!chain.order_history.bound_store.empty() && chain.order_history.bound_store != result.store_id))
            return Fail(error,"snapshot chain store mismatch");
        std::string validated;
        if(!chain.history&&!SerializeRecordingOrderHistorySnapshot(chain.order_history,&validated,error))return false;
        std::map<std::string,const RecordingIdentityFirstAcceptance*> dto_first;
        std::map<std::string,const RecordingOrderHistoryReservation*> dto_orders;
        if(!chain.history){
            for(const auto& entry:chain.first_acceptances)
                if(!dto_first.emplace(entry.mutation_id,&entry).second)return Fail(error,"snapshot first identity duplicate");
            for(const auto& item:chain.order_history.reservations)dto_orders.emplace(item.order.request_id,&item);
        }
        const auto first=[&](const std::string& id){
            std::optional<RecordingIdentityFirstAcceptance> value;
            if(!chain.history){const auto found=dto_first.find(id);if(found!=dto_first.end())value=*found->second;return value;}
            if(!FindRecordingIdentityFirst(chain,id,&value,error))throw std::runtime_error("snapshot first lookup failed");
            return value;
        };
        const auto order=[&](const std::string& id)->std::optional<RecordingOrderHistoryReservation>{
            const auto value=first(id);
            if(!value||value->first_row.type!=RecordingMutationType::RecordingOrderReserved||!value->first_row.reservation)return {};
            return RecordingOrderHistoryReservation{*value->first_row.reservation,value->first_row.occurred_at_ms};
        };
        if((chain.physical_rows==0)!=!chain.maximum_global_ordinal.has_value()||
           (chain.maximum_global_ordinal&&*chain.maximum_global_ordinal>=cut))return Fail(error,"snapshot identity physical ordinal/cut mismatch");
        std::uint64_t physical=0;std::size_t required_accepted=0,first_count=0;
        // 제품은 아래 Journal cursor 한 번으로 봉인된 후보와 현재 적용 prefix를 교차 검사한다.
        // DTO·oracle 호출자는 독립적인 map 검사를 유지한다.
        const bool applied_cursor=completed_history_&&chain.history;
        AppliedPrefixDigest candidate_digest,current_digest;
        if(!VisitRecordingIdentityFirst(chain,[&](const auto& entry,std::string*){
            if(entry.mutation_id!=entry.first_row.mutation_id||entry.first_global_ordinal!=entry.first_row.global_ordinal||
               entry.first_global_ordinal>=cut||!entry.occurrences||entry.occurrences>chain.physical_rows-physical)
                return Fail(error,"snapshot first identity mismatch");
            physical+=entry.occurrences;++first_count;if(applied_cursor)candidate_digest.Add(entry);
            if(RecordingSnapshotRequiresAcceptedState(entry.first_row.type))++required_accepted;
            if(entry.first_row.type==RecordingMutationType::RecordingOrderReserved){
                const auto found=applied_cursor&&entry.first_row.reservation?
                    std::optional<RecordingOrderHistoryReservation>({*entry.first_row.reservation,entry.first_row.occurred_at_ms}):order(entry.mutation_id);
                if(!found||entry.first_row.entity_id!=found->order.segment_id)return Fail(error,"snapshot reservation identity mismatch");
                if(!chain.history){const auto original=dto_orders.find(entry.mutation_id);
                    if(original==dto_orders.end()||!SameOrder(found->order,original->second->order)||
                       found->occurred_at_ms!=original->second->occurred_at_ms)return Fail(error,"snapshot reservation identity mismatch");}

            }else if((!applied_cursor&&!MutationSeenLocked(entry.mutation_id))||entry.first_row.reservation)
                return Fail(error,"snapshot ordinary identity missing");
            return true;
        },error))return false;
        if(physical!=chain.physical_rows)return Fail(error,"snapshot physical count mismatch");
        for(const auto& id:mutation_ids_)if(!first(id))return Fail(error,"snapshot catalog ID missing");
        // DTO 호출자는 정확한 order-history 교차 검사를 유지하며 제품 history는 Journal이 봉인했다.
        if(!chain.history)for(const auto& item:chain.order_history.reservations){
            const auto found=order(item.order.request_id);
            if(!found||!SameOrder(found->order,item.order)||found->occurred_at_ms!=item.occurred_at_ms)
                return Fail(error,"snapshot reservation first ID missing");
        }
        if(!applied_cursor&&!VisitOrdersLocked([&](const RecordingOrderReservationV1& value,std::string*) {
            const auto found=order(value.request_id);
            return (found&&SameOrder(value,found->order))||Fail(error,"snapshot catalog order mismatch");
        },error))return false;
        for (const auto& item : segments_v2_) {
            const auto& segment = item.second;
            const auto found = order(segment.order_request_id);
            if (!found || segment.store_id != result.store_id ||
                found->order.segment_id != item.first || found->order.channel_id != segment.channel_id ||
                found->order.sequence != segment.order_sequence)
                return Fail(error,"snapshot finalized order mismatch");
        }
        const auto add = [&](const char* kind,const std::string& key,std::string bytes,std::shared_ptr<const RecordingTextSource> reason={}) {
            RecordingCatalogSnapshotRow row{kind,key,std::move(bytes),std::move(reason)};
            if(visitor){if(!visitor(row,error))throw std::runtime_error("snapshot row consumer failed");}
            else result.rows.push_back(std::move(row));
        };
        for (const auto& v : segments_) add("segment-v1",v.first,SerializeRecordingSegmentV1(v.second));
        for (const auto& v : segments_v2_) add("segment-v2",v.first,SerializeRecordingSegmentV2(v.second));
        for (const auto& v : states_v2_) add("state-v2",v.first,SerializeRecordingSegmentStateV2(v.second));
        for (const auto& v : tombstones_) add("tombstone-v1",v.first,SerializeRecordingTombstoneV1(v.second));
        for (const auto& v : tombstones_v2_) add("tombstone-v2",v.first,SerializeRecordingTombstoneV2(v.second));
        if(!VisitRetiredLocked([&](const std::string& id,const RecordingRetiredV2Receipt& value,std::string*) {
            const auto origin=first(value.deletion_mutation_id);const auto reserved=order(value.order_request_id);
            if(!origin||origin->first_row.type!=RecordingMutationType::SegmentV2Deleted||origin->first_row.entity_id!=id||
               (!completed_history_&&retired_v2_links_.find(id)==retired_v2_links_.end())||
               !reserved||value.store_id!=result.store_id||reserved->order.segment_id!=id||
               reserved->order.channel_id!=value.channel_id||reserved->order.sequence!=value.order_sequence||
               !SerializeRecordingRetiredV2Receipt(value,&validated,error))return Fail(error,"snapshot retired V2 provenance mismatch");
            add("retired-v2",id,validated);return true;
        },error))return false;
        for (const auto& v : media_relpaths_) add("media-path",v.first,Quote(v.second));
        for (const auto& v : deletion_reasons_) add("deletion-reason",v.first,Quote(v.second));
        for (const auto& v : event_links_) {
            if(v.second.completeness_reason.lazy()){auto compact=v.second;compact.completeness_reason=std::string("x");
                add("event-link",v.first,SerializeEventRecordingLinkV1(compact),v.second.completeness_reason.source());}
            else add("event-link",v.first,SerializeEventRecordingLinkV1(v.second));
        }
        for (const auto& v : observations_) add("observation-v1",v.first,SerializeAnalysisObservationV1(v.second));
        for (const auto& v : observations_v2_) add("observation-v2",v.first,SerializeAnalysisObservationV2(v.second));
        for (const auto& v : consumer_references_) add("consumer-reference",v.first,SerializeRecordingConsumerReferenceV1(v.second));
        for (const auto& v : referenced_observations_) add("referenced-observation",v.first,SerializeReferencedObservationV1(v.second));
        for (const auto& id : derived_accepted_references_) add("derived-reference-accepted",id,"true");
        if(!VisitSourcesLocked([&](const std::string& id,const SourceBindingEntry& v,std::string*) {
            const auto found=first(v.latest_mutation_id);
            if(id!=v.id||!found||found->first_row.entity_id!=v.id||found->first_row.type!=RecordingMutationType::SegmentV2BoundFinalized)
                return Fail(error,"snapshot source provenance mismatch");
            RecordingCatalogSourceSummary summary{v.id,v.channel,v.source,v.generation,v.track,v.order,v.sample_count,v.latest_mutation_id};
            if(!SerializeRecordingCatalogSourceSummary(summary,&validated,error))return false;
            add("source-binding",id,validated);return true;
        },error))return false;
        if(!VisitJobsLocked([&](const std::string& id,const DerivedJobEntry& v,std::string*) {
            const auto found = first(v.latest_mutation_id);
            if (id != v.id || !found || found->first_row.entity_id != v.id ||
                !JobType(found->first_row.type)) return Fail(error,"snapshot job provenance mismatch");
            RecordingCatalogJobSummary summary{v.id,v.channel,v.reference,v.state,v.files,v.reserved_bytes,v.output_ids,v.source_ids,v.latest_mutation_id};
            if (!SerializeRecordingCatalogJobSummary(summary,&validated,error)) return false;
            add("derived-job",id,validated);return true;
        },error))return false;
        // 수락 상태는 Journal이 parsing한 전체 active row가 아닌 Catalog의 적용 prefix에서 얻는다.
        const auto accepted=[&](const RecordingIdentityFirstAcceptance& entry,std::string*) {
            if(!RecordingSnapshotRequiresAcceptedState(entry.first_row.type)||!required_accepted||entry.first_global_ordinal>=cut)
                return Fail(error,"snapshot accepted type/count mismatch");
            --required_accepted;
            add("accepted-state",entry.mutation_id,"{\"mutationId\":"+Quote(entry.mutation_id)+",\"globalOrdinal\":"+
                std::to_string(entry.first_global_ordinal)+",\"type\":"+Quote(RecordingMutationTypeName(entry.first_row.type))+"}");
            return true;
        };
        if(applied_cursor){
            std::size_t visible_count=0;
            if(!journal_.VisitGenerationFirst([&](const auto& current,std::string* detail){
                if(!generation_visible_ordinal_||current.first_global_ordinal>*generation_visible_ordinal_)return true;
                current_digest.Add(current);++visible_count;
                return !RecordingSnapshotRequiresAcceptedState(current.first_row.type)||accepted(current,detail);
            },error))return false;
            // 후보 누락이나 추가 후보를 정상적인 부재 조회로 취급해서는 안 된다.
            if(visible_count!=first_count||current_digest.Finish()!=candidate_digest.Finish())return Fail(error,"snapshot candidate/applied coverage mismatch");
        }else if(completed_history_){if(!VisitAcceptedLocked(accepted,error))return false;}
        else for(const auto& item:accepted_segment_state_mutations_){
            const auto found=first(item.first);
            if(!found||!mutation_ids_.count(item.first))return Fail(error,"snapshot accepted ID missing");
            if(!accepted(*found,error))return false;
        }
        if(required_accepted)return Fail(error,"snapshot accepted-state first identity missing");
        std::sort(result.rows.begin(),result.rows.end(),[](const auto& a,const auto& b) {
            return std::tie(a.kind,a.key) < std::tie(b.kind,b.key);
        });
        if (!visitor&&!ValidateRecordingCatalogSnapshotAcceptedStates(result,chain,error)) return false;
        *output = std::move(result);
        if (error) error->clear();
        return true;
    } catch (...) { if(error&&error->empty())*error="snapshot export allocation/serialization failure";return false; }
}
bool RecordingCatalog::CaptureGenerationSnapshotViewLocked(GenerationSnapshotView* output,std::string* error) const {
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
    RecordingScratchResidency::Scope resources(journal_.ScratchOwner());
    if(!output||!completed_history_||!opened_||!CanWriteLocked(error))return Fail(error,"snapshot fixed view authority unavailable");
    auto cold=std::make_shared<RecordingCatalogHistoryRows>();
    auto rows=std::make_shared<RecordingHistoryIndex>();
    output->finish=[cold,rows](std::string* detail){bool ok=rows->Close(detail);std::string cleanup;
        if(!cold->Finish(&cleanup)){if(detail)*detail+="; fixed history cleanup: "+cleanup;ok=false;}return ok;};
    if(!cold->CloneCheckpointFrom(*completed_history_,error)||!rows->Create(std::filesystem::canonical(std::filesystem::temp_directory_path()).string(),
        RecordingHistoryIndex::BytesForRows(0),error)||!rows->BeginBufferedBuild(error))return false;
    std::uint64_t chunks=0,total=0,row_count=0;
    const auto add=[&](const char* kind,const std::string& key,std::string value){
        std::string bytes;
        if(!SerializeRecordingCatalogSnapshotRow({kind,key,std::move(value)},&bytes,error)||bytes.size()>kRecordingCatalogSnapshotMaxBytes-total)
            throw std::runtime_error("fixed snapshot row admission");
        const auto added=bytes.size()/RecordingHistoryIndex::kValueBytes+(bytes.size()%RecordingHistoryIndex::kValueBytes!=0);
        if(added>UINT64_MAX-chunks||!rows->ReserveRows(chunks+added,error))throw std::runtime_error("fixed snapshot scratch admission");
        for(std::size_t offset=0,part=0;offset<bytes.size();offset+=RecordingHistoryIndex::kValueBytes,++part){
            const auto digits=std::to_string(part);
            // capture 순서는 비공개이며 잠금 밖 spool에서 canonical kind·key 정렬을 한 번 수행한다.
            if(!rows->Put(std::string(kind)+std::string(1,'\0')+key+std::string(1,'\0')+std::string(20-digits.size(),'0')+digits,
                bytes.substr(offset,RecordingHistoryIndex::kValueBytes),false,error))throw std::runtime_error("fixed snapshot write");
        }
        chunks+=added;total+=bytes.size();++row_count;
    };
    try {
        if(!segments_.cold())for(const auto& v:segments_)add("segment-v1",v.first,SerializeRecordingSegmentV1(v.second));
        if(!segments_v2_.cold())for(const auto& v:segments_v2_)add("segment-v2",v.first,SerializeRecordingSegmentV2(v.second));
        if(!states_v2_.cold())for(const auto& v:states_v2_)add("state-v2",v.first,SerializeRecordingSegmentStateV2(v.second));
        if(!tombstones_.cold())for(const auto& v:tombstones_)add("tombstone-v1",v.first,SerializeRecordingTombstoneV1(v.second));
        if(!tombstones_v2_.cold())for(const auto& v:tombstones_v2_)add("tombstone-v2",v.first,SerializeRecordingTombstoneV2(v.second));
        if(!media_relpaths_.cold())for(const auto& v:media_relpaths_)add("media-path",v.first,Quote(v.second));
        if(!deletion_reasons_.cold())for(const auto& v:deletion_reasons_)add("deletion-reason",v.first,Quote(v.second));
        if(!event_links_.cold())for(const auto& v:event_links_)add("event-link",v.first,SerializeEventRecordingLinkV1(v.second));
        if(!observations_.cold())for(const auto& v:observations_)add("observation-v1",v.first,SerializeAnalysisObservationV1(v.second));
        if(!observations_v2_.cold())for(const auto& v:observations_v2_)add("observation-v2",v.first,SerializeAnalysisObservationV2(v.second));
        if(!consumer_references_.cold())for(const auto& v:consumer_references_)add("consumer-reference",v.first,SerializeRecordingConsumerReferenceV1(v.second));
        if(!referenced_observations_.cold())for(const auto& v:referenced_observations_)add("referenced-observation",v.first,SerializeReferencedObservationV1(v.second));
        if(!derived_accepted_references_.cold())for(const auto& id:derived_accepted_references_)add("derived-reference-accepted",id,"true");
        for(const auto& item:derived_jobs_){const auto& v=item.second;std::string bytes;
            if(!SerializeRecordingCatalogJobSummary({v.id,v.channel,v.reference,v.state,v.files,v.reserved_bytes,v.output_ids,v.source_ids,v.latest_mutation_id},&bytes,error))return false;
            add("derived-job",item.first,std::move(bytes));}
        if(!rows->SealBufferedBuild(error))return false;
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
        rows->ProbeCheckpointCapture();
#endif
        AppliedPrefixDigest digest;const auto visible=generation_visible_ordinal_;
        if(!journal_.VisitGenerationFirst([&](const auto& first,std::string*){
            if(!visible||first.first_global_ordinal>*visible)return true;
            digest.Add(first);++output->applied_count;return true;
        },error))return false;
        output->applied_digest=digest.Finish();
        output->visit=[rows,cold,total,chunks,row_count](const RecordingCatalogSnapshotRowVisitor& visit,std::string* detail){
            std::string current,raw;std::uint64_t seen=0,bytes=0,emitted=0,part=0;
            const auto emit=[&](){if(raw.empty())return true;RecordingCatalogSnapshotRow row;
                if(!ParseRecordingCatalogSnapshotRow(raw,&row,detail)||current!=row.kind+std::string(1,'\0')+row.key)return false;
                raw.clear();++emitted;return visit(row,detail);};
            if(!rows->Visit([&](const std::string& key,const std::string& value,std::string*){
                const auto end=key.rfind('\0');if(end==std::string::npos)return false;
                const auto prefix=key.substr(0,end);
                if(current!=prefix){if(!emit())return false;current=prefix;part=0;}
                const auto chunk=std::to_string(part++);
                if(key.substr(end+1)!=std::string(20-chunk.size(),'0')+chunk)return Fail(detail,"fixed snapshot sequence coverage mismatch");
                if(value.size()>kRecordingCatalogSnapshotMaxBytes-raw.size()||value.size()>total-bytes)return false;
                raw+=value;bytes+=value.size();++seen;return true;
            },detail)||!emit()||seen!=chunks||bytes!=total||emitted!=row_count)return Fail(detail,"fixed snapshot row coverage mismatch");
            for(const std::string kind:{"segment-v1","segment-v2","state-v2","tombstone-v1","tombstone-v2","media-path","deletion-reason","retired-v2","source-binding","derived-job","event-link","observation-v1","observation-v2","consumer-reference","referenced-observation","derived-reference-accepted"})
                if(kind=="event-link"){
                    if(!cold->VisitOwned(kind,[&](const auto& id,RecordingColdRow& value,std::string* e){return visit({kind,id,value.bytes,value.event_reason},e);},detail))return false;
                }else if(!cold->Visit(kind,[&](const auto& id,const auto& value,std::string* e){return visit({kind,id,value},e);},detail))return false;
            return true;
        };
        output->find=[rows,cold](const std::string& kind,const std::string& key,RecordingCatalogSnapshotRow* out,std::string* detail){
            if(!out)return Fail(detail,"fixed snapshot lookup output missing");
            RecordingColdRow value;bool found=false;
            if(!cold->GetOwned(kind,key,&value,&found,detail))return false;
            if(found){*out={kind,key,std::move(value.bytes),std::move(value.event_reason)};return true;}
            const auto prefix=kind+std::string(1,'\0')+key+std::string(1,'\0');
            std::string raw;std::uint64_t part=0;
            if(!rows->VisitRange(prefix,prefix+char(127),[&](const std::string& id,const std::string& bytes,std::string*){
                const auto digits=std::to_string(part++);
                if(id!=prefix+std::string(20-digits.size(),'0')+digits||bytes.size()>kRecordingCatalogSnapshotMaxBytes-raw.size())return false;
                raw+=bytes;return true;
            },detail)||!part||!ParseRecordingCatalogSnapshotRow(raw,out,detail)||out->kind!=kind||out->key!=key)
                return Fail(detail,"fixed snapshot lookup coverage mismatch");
            return true;
        };
        output->scratch_usage=[rows,cold]{return std::make_pair(rows->usage().file_bytes+cold->Bytes(),rows->usage().allocated_bytes+cold->Bytes(true));};
        const auto usage=output->scratch_usage();output->bytes=usage.first;output->allocated=usage.second;
        return true;
    }catch(...){return Fail(error,"fixed snapshot capture exception");}
#else
    (void)output;return Fail(error,"fixed snapshot unsupported");
#endif
}

bool RecordingCatalog::ExportFrozenGenerationValues(const RecordingIdentityChainResult& chain,std::uint64_t generation,
    std::uint64_t cut,const GenerationSnapshotView& view,RecordingCatalogSnapshot* output,
    const RecordingCatalogSnapshotRowVisitor& add,std::string* error) const {
    if(!output||!view.visit||!add||!chain.history||!chain.shards||
       (chain.physical_rows==0)!=!chain.maximum_global_ordinal.has_value()||
       (chain.maximum_global_ordinal&&*chain.maximum_global_ordinal>=cut))return Fail(error,"fixed snapshot candidate unavailable");
    std::uint64_t physical=0,count=0;AppliedPrefixDigest digest;
    if(!VisitRecordingIdentityFirst(chain,[&](const auto& first,std::string* detail){
        const auto& row=first.first_row;
        if(first.mutation_id!=row.mutation_id||first.first_global_ordinal!=row.global_ordinal||row.global_ordinal>=cut||
           !first.occurrences||first.occurrences>chain.physical_rows-physical)return Fail(detail,"fixed snapshot identity/physical mismatch");
        if(row.type==RecordingMutationType::RecordingOrderReserved){
            if(!row.reservation||row.entity_id!=row.reservation->segment_id)return Fail(detail,"fixed reservation identity mismatch");
        }else if(row.reservation)return Fail(detail,"fixed ordinary reservation mismatch");
        physical+=first.occurrences;++count;digest.Add(first);
        if(RecordingSnapshotRequiresAcceptedState(row.type))return add({"accepted-state",first.mutation_id,
            "{\"mutationId\":"+Quote(first.mutation_id)+",\"globalOrdinal\":"+std::to_string(first.first_global_ordinal)+
            ",\"type\":"+Quote(RecordingMutationTypeName(row.type))+"}"},detail);
        return true;
    },error)||physical!=chain.physical_rows||count!=view.applied_count||digest.Finish()!=view.applied_digest)
        return Fail(error,"fixed snapshot applied prefix coverage mismatch");
    const auto first=[&](const std::string& id){std::optional<RecordingIdentityFirstAcceptance> value;
        if(!FindRecordingIdentityFirst(chain,id,&value,error))throw std::runtime_error("fixed first lookup");
        return value;};
    try {
        if(!view.visit([&](const RecordingCatalogSnapshotRow& row,std::string* detail){
            if(row.kind=="segment-v2"){
                RecordingSegmentV2 s;if(!ParseRecordingSegmentV2(row.value_json,&s,detail))return false;
                const auto r=first(s.order_request_id);
                if(!r||!r->first_row.reservation||s.segment_id!=row.key||s.store_id!=chain.store_id||
                   r->first_row.reservation->segment_id!=s.segment_id||r->first_row.reservation->channel_id!=s.channel_id||
                   r->first_row.reservation->sequence!=s.order_sequence)return Fail(detail,"fixed segment order mismatch");
            }else if(row.kind=="retired-v2"){
                RecordingRetiredV2Receipt r;if(!ParseRecordingRetiredV2Receipt(row.value_json,&r,detail))return false;
                const auto origin=first(r.deletion_mutation_id),order=first(r.order_request_id);
                if(r.segment_id!=row.key||r.store_id!=chain.store_id||!origin||origin->first_row.type!=RecordingMutationType::SegmentV2Deleted||
                   origin->first_row.entity_id!=row.key||!order||!order->first_row.reservation||
                   order->first_row.reservation->segment_id!=row.key||order->first_row.reservation->channel_id!=r.channel_id||
                   order->first_row.reservation->sequence!=r.order_sequence)return Fail(detail,"fixed retired provenance mismatch");
            }else if(row.kind=="source-binding"){
                RecordingCatalogSourceSummary r;if(!ParseRecordingCatalogSourceSummary(row.value_json,&r,detail))return false;
                const auto origin=first(r.latest_mutation_id);
                if(r.id!=row.key||!origin||origin->first_row.entity_id!=r.id||origin->first_row.type!=RecordingMutationType::SegmentV2BoundFinalized)
                    return Fail(detail,"fixed source provenance mismatch");
            }else if(row.kind=="derived-job"){
                RecordingCatalogJobSummary r;if(!ParseRecordingCatalogJobSummary(row.value_json,&r,detail))return false;
                const auto origin=first(r.latest_mutation_id);
                if(r.id!=row.key||!origin||origin->first_row.entity_id!=r.id||!JobType(origin->first_row.type))return Fail(detail,"fixed job provenance mismatch");
            }
            return add(row,detail);
        },error))return false;
        output->store_id=chain.store_id;output->generation=generation;output->cut_ordinal=cut;output->identity_head=chain.head;return true;
    }catch(...){return Fail(error,"fixed snapshot validation exception");}
}

// 호출자의 Catalog 잠금 안에서 검증된 export 한 번을 수행하며 scratch key가 canonical kind·key·chunk 순서를 제공한다.
// 동시에 유지하는 값은 canonical row 하나와 고정 index 값 하나이며 row vector·전체 snapshot 문자열은 없다.
bool RecordingCatalog::PrepareGenerationSnapshotStreamLocked(const RecordingIdentityChainResult& chain,
    std::uint64_t generation,std::uint64_t cut,GenerationSnapshotStream* output,std::string* error,const GenerationSnapshotView* frozen) const {
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
    RecordingScratchResidency::Scope resources(journal_.ScratchOwner());
    if(!output||(!frozen&&(!opened_||!derived_job_state_authoritative_||!journal_.managed_)))return Fail(error,"snapshot stream authority unavailable");
    auto sorted=std::make_shared<RecordingHistoryIndex>();
    auto payload=std::make_shared<RecordingHistoryIndex>();
    output->finish=[sorted,payload](std::string* detail){bool ok=sorted->Close(detail);std::string cleanup;
        if(!payload->Close(&cleanup)){if(detail)*detail+="; snapshot payload cleanup: "+cleanup;ok=false;}return ok;};
    bool ok=false;
    try {ok=[&](){
        RecordingCatalogSnapshot header;std::uint64_t rows=0,total=0;
        const auto directory=std::filesystem::canonical(std::filesystem::temp_directory_path()).string();
        if(!sorted->Create(directory,RecordingHistoryIndex::BytesForRows(0),error)||!sorted->BeginBufferedBuild(error)||
           (!frozen&&!payload->Create(directory,RecordingHistoryIndex::BytesForRows(0),error)))return false;
        if(frozen&&!frozen->find)return Fail(error,"fixed snapshot row lookup missing");
        const auto spool=[&](const RecordingCatalogSnapshotRow& row,std::string* detail){
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
            ++snapshot_spool_serializations;
#endif
            std::unique_ptr<EVP_MD_CTX,decltype(&EVP_MD_CTX_free)> hash(EVP_MD_CTX_new(),EVP_MD_CTX_free);
            if(!hash||EVP_DigestInit_ex(hash.get(),EVP_sha256(),nullptr)!=1)return Fail(detail,"snapshot spool digest init");
            const auto begin=payload->usage().file_bytes;std::uint64_t row_bytes=0;
            if(!VisitRecordingCatalogSnapshotRow(row,[&](std::string_view bytes,std::string*){
                if(bytes.size()>kRecordingCatalogSnapshotMaxBytes-total-row_bytes)return false;
                std::uint64_t offset=0;
                if((!frozen&&(!payload->AppendSnapshotBytes(bytes,&offset,detail)||offset!=begin+row_bytes))||
                   EVP_DigestUpdate(hash.get(),bytes.data(),bytes.size())!=1)return false;
                row_bytes+=bytes.size();return true;
            },detail))return false;
            std::string reference(48,'\0');
            for(unsigned i=0;i<8;++i){reference[i]=static_cast<char>((begin>>(8*i))&255);reference[8+i]=static_cast<char>((row_bytes>>(8*i))&255);}
            unsigned digest_bytes=0;
            if(EVP_DigestFinal_ex(hash.get(),reinterpret_cast<unsigned char*>(reference.data()+16),&digest_bytes)!=1||digest_bytes!=32||
               !sorted->ReserveRows(rows+1,detail)||!sorted->Put(row.kind+std::string(1,'\0')+row.key,reference,false,detail))return false;
            ++rows;total+=row_bytes;return true;
        };
        if(!(frozen?ExportFrozenGenerationValues(chain,generation,cut,*frozen,&header,spool,error):
            ExportGenerationValuesLocked(chain.store_id,chain,generation,cut,&header,error,spool))||sorted->usage().rows!=rows||
           !sorted->SealBufferedBuild(error))return Fail(error,"snapshot stream coverage mismatch");
        std::string prefix;if(!SerializeRecordingCatalogSnapshotHeader(header,&prefix,error)||prefix.size()>kRecordingCatalogSnapshotMaxBytes-total)return false;
        const auto find=frozen?frozen->find:decltype(frozen->find){};
        output->produce=[sorted,payload,prefix,total,find,chain](const RecordingGenerationByteSink& sink,std::string* detail){
            if(!sink||!sink(prefix,detail))return false;
            std::uint64_t emitted=0;std::array<unsigned char,RecordingHistoryIndex::kValueBytes> buffer{};
            if(!sorted->Visit([&](const std::string& key,const std::string& reference,std::string* row_error){
                if(reference.size()!=48)return Fail(row_error,"snapshot spool reference invalid");
                std::uint64_t offset=0,length=0;
                for(unsigned i=0;i<8;++i){offset|=std::uint64_t(static_cast<unsigned char>(reference[i]))<<(8*i);length|=std::uint64_t(static_cast<unsigned char>(reference[8+i]))<<(8*i);}
                if(!length||length>total-emitted)return Fail(row_error,"snapshot stream output overflow");
                std::unique_ptr<EVP_MD_CTX,decltype(&EVP_MD_CTX_free)> hash(EVP_MD_CTX_new(),EVP_MD_CTX_free);
                if(!hash||EVP_DigestInit_ex(hash.get(),EVP_sha256(),nullptr)!=1)return Fail(row_error,"snapshot output digest init");
                if(find){
                    const auto split=key.find('\0');if(split==std::string::npos)return Fail(row_error,"snapshot row key invalid");
                    const auto kind=key.substr(0,split),id=key.substr(split+1);RecordingCatalogSnapshotRow row;
                    if(kind=="accepted-state"){
                        std::optional<RecordingIdentityFirstAcceptance> first;
                        if(!FindRecordingIdentityFirst(chain,id,&first,row_error)||!first||!RecordingSnapshotRequiresAcceptedState(first->first_row.type))
                            return Fail(row_error,"fixed accepted-state lookup mismatch");
                        row={kind,id,"{\"mutationId\":"+Quote(first->mutation_id)+",\"globalOrdinal\":"+std::to_string(first->first_global_ordinal)+
                            ",\"type\":"+Quote(RecordingMutationTypeName(first->first_row.type))+"}"};
                    }else if(!find(kind,id,&row,row_error))return false;
                    std::uint64_t produced=0;
                    if(!VisitRecordingCatalogSnapshotRow(row,[&](std::string_view bytes,std::string*){
                        if(bytes.size()>length-produced||EVP_DigestUpdate(hash.get(),bytes.data(),bytes.size())!=1||!sink(bytes,row_error))return false;
                        produced+=bytes.size();return true;
                    },row_error)||produced!=length)return Fail(row_error,"fixed snapshot regenerated size mismatch");
                }else for(std::uint64_t done=0;done<length;){const auto n=static_cast<std::size_t>(std::min<std::uint64_t>(buffer.size(),length-done));
                    if(!payload->ReadSnapshotBytes(offset+done,buffer.data(),n,row_error)||
                       EVP_DigestUpdate(hash.get(),buffer.data(),n)!=1||!sink(std::string_view(reinterpret_cast<const char*>(buffer.data()),n),row_error))return false;
                    done+=n;
                }
                std::array<unsigned char,32> digest{};unsigned digest_bytes=0;
                if(EVP_DigestFinal_ex(hash.get(),digest.data(),&digest_bytes)!=1||digest_bytes!=digest.size()||
                   std::memcmp(digest.data(),reference.data()+16,digest.size()))return Fail(row_error,"snapshot payload hash mismatch");
                emitted+=length;return true;
            },detail))return false;
            return emitted==total||Fail(detail,"snapshot stream final size mismatch");
        };
        return true;
    }();}catch(...){Fail(error,"snapshot stream resource failure");}
    const auto usage=sorted->usage(),body=payload->usage();
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
    checkpoint_spool_logical=usage.file_bytes+body.file_bytes;checkpoint_spool_allocated=usage.allocated_bytes+body.allocated_bytes;
#endif
    const auto fixed=frozen?(frozen->scratch_usage?frozen->scratch_usage():std::make_pair(frozen->bytes,frozen->allocated)):std::make_pair(std::uint64_t(0),std::uint64_t(0));
    {std::lock_guard lock(journal_.mu_);journal_.AccountGenerationScratchLocked(chain.history,usage.file_bytes+body.file_bytes+chain.checkpoint_archive_bytes+fixed.first,
        usage.allocated_bytes+body.allocated_bytes+chain.checkpoint_archive_allocated+fixed.second);}
    return ok;
#else
    (void)chain;(void)generation;(void)cut;(void)output;(void)frozen;return Fail(error,"snapshot stream unsupported");
#endif
}
} // namespace recording
