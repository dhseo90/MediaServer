// 파일 용도: 검증된 Catalog 완료 행의 비영속·비상주 값 조회를 제공한다.
#pragma once
#include "recording_history_index.h"
#include "recording_event_reason_stream.h"
#include "recording/recording_retained_rows.h"
#include "recording/recording_catalog_snapshot.h"
#include <charconv>
#include <mutex>
#include <exception>

namespace recording {
// 원본 권위가 아니다. 검증 중인 projection/현재 Catalog만 소유하고 Journal이 명시적으로 마감한다.
// 고정 슬롯은 한 key의 최대 표현을 재사용한다. 과거 이력 개수에 비례하는 RAM cache는 없다.
class RecordingCatalogHistoryRows : public RecordingRetainedRowStore {
public:
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
    inline static thread_local bool probe_throw_after_chunk=false;
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
    int ProbeIndexFd()const{return index_.ProbeFd();}
    RecordingHistoryIndex::CheckpointUsage CheckpointPages()const{std::lock_guard<std::recursive_mutex> lock(mu_);return index_.checkpoint_usage();}
    inline static thread_local void (*probe_retention_copy_step)(std::uint64_t)=nullptr;
    bool ProbeRawPut(const std::string& key,const std::string& value,std::string* error){
        return index_.ReserveRows(index_.usage().rows+1,error)&&index_.Put(key,value,false,error);
    }
#endif
#endif
#if defined(RECORDING_SEARCH_TESTING) && !defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING) && MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
    int ProbeIndexFd()const{return index_.ProbeFd();}
#endif
    using Visitor=std::function<bool(const std::string&,const std::string&,std::string*)>;
    bool Create(std::string* error,std::uint64_t slot_limit=UINT64_MAX) {
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        slot_limit_=slot_limit;
        return index_.Create(std::filesystem::canonical(std::filesystem::temp_directory_path()).string(),
            RecordingHistoryIndex::BytesForRows(0),error);
#else
        (void)slot_limit;return Fail(error,"catalog history unsupported");
#endif
    }
    bool CloneFrom(RecordingCatalogHistoryRows& source,std::string* error) {
        std::scoped_lock lock(mu_,source.mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        if(!source.healthy_||!index_.Create(std::filesystem::canonical(std::filesystem::temp_directory_path()).string(),
            RecordingHistoryIndex::BytesForRows(source.index_.usage().rows),error,source.index_.resources())||!index_.CopyFrom(source.index_,error))return false;
        counts_=source.counts_;retired_continuous_only_=source.retired_continuous_only_;slot_limit_=source.slot_limit_;retention_cut_=source.retention_cut_;return true;
#else
        (void)error;return false;
#endif
    }
    // Checkpoint 고정 Cut만 원본 페이지와 쓰기 전 사본을 공유한다.
    bool CloneCheckpointFrom(RecordingCatalogHistoryRows& source,std::string* error) {
        if(this==&source)return Fail(error,"checkpoint history aliases source");
        std::scoped_lock lock(mu_,source.mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        if(!source.healthy_||!index_.CheckpointFrom(source.index_,error))return false;
        counts_=source.counts_;retired_continuous_only_=source.retired_continuous_only_;
        slot_limit_=source.slot_limit_;retention_cut_=source.retention_cut_;return true;
#else
        (void)error;return false;
#endif
    }
    std::uint64_t RetentionCloneUpperBytes()const {
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        return RecordingHistoryIndex::BytesForRows(index_.usage().rows);
#else
        throw RecordingResourceUnavailable();
#endif
    }
    // Retention/Visual 전용 불변 cut. 원본의 전체 인증 순회를 생략하지 않되,
    // 필요한 namespace의 metadata/chunk만 직접 새 index에 쓴다. 전체 임시 복제는 없다.
    // caller는 Catalog mu_를 보유한다. 두 store lock도 copy 완료까지 유지한다.
    bool CloneRetentionFrom(RecordingCatalogHistoryRows& source,std::string* error) {
        return CaptureRetentionFrom(source,error)&&SealRetentionCopy(source,error);
    }

private:
    friend class RecordingCatalog;
    // 실제 원본의 모든 행을 인증한다. 이 시점의 비공개 사본은 아직 조회할 수 없다.
    bool CaptureRetentionFrom(RecordingCatalogHistoryRows& source,std::string* error) {
        if(this==&source)return Fail(error,"retention clone aliases source");
        recorder_probe::Span p1_total("history-clone");
        const auto p1_wait=recorder_probe::Enabled()?recorder_probe::Now():0;
        std::scoped_lock lock(mu_,source.mu_);
        if(p1_wait)recorder_probe::Record("history-lock-wait",p1_wait,recorder_probe::Now());
        recorder_probe::Span p1_hold("history-clone-held");
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        [[maybe_unused]] RecordingHistoryIndex::DigestBatch digest_batch;
        bool ok=false;std::exception_ptr copy_exception;
        std::uint64_t p1_insert_ns=0,p1_rows=0;
        struct P1CopyCost {std::uint64_t& ns;std::uint64_t& rows;~P1CopyCost(){if(recorder_probe::Enabled())recorder_probe::Record("history-insert-total",0,ns,rows);}} p1_cost{p1_insert_ns,p1_rows};
        try {
            if(!source.healthy_||source.retention_cut_||!source.index_.Healthy(error))return Fail(error,"retention clone source unavailable");
            if(!index_.Create(std::filesystem::canonical(std::filesystem::temp_directory_path()).string(),
                RecordingHistoryIndex::BytesForRows(source.index_.usage().rows),error,source.index_.resources()))return Fail(error,"retention clone allocation failed");
            ok=index_.BeginOrderedBuild(error)&&source.index_.Visit([&](const std::string& key,const std::string& value,std::string* detail){
                try {
                const auto slash=key.find('/');
                if(slash==std::string::npos)return source.Fail(detail,"retention clone key namespace missing");
                const auto kind=key.substr(0,slash);const int selection=RetentionSelection(kind);
                if(selection<0)return source.Fail(detail,"retention clone unknown namespace");
                if(!selection)return true; // Value() has already authenticated even this excluded chunk.
                const auto rows=index_.row_count();
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
                if(!rows&&probe_retention_copy_step)probe_retention_copy_step(0);
#endif
                if(rows==UINT64_MAX||rows>=source.slot_limit_)return Fail(detail,"retention clone row capacity");
                const auto p1_insert=recorder_probe::Enabled()?recorder_probe::Now():0;
                if(!index_.Put(key,value,false,detail))return false;
                if(p1_insert){p1_insert_ns+=recorder_probe::Now()-p1_insert;++p1_rows;}
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
                if(probe_retention_copy_step)probe_retention_copy_step(rows+1);
#endif
                return true;
                }catch(...){copy_exception=std::current_exception();return false;}
            },error)&&source.index_.Healthy(error);
            // Visit(false)는 source를 오염 상태로 만들지 않고 실패한다. Read·Value 인증은
            // 이 callback 밖에서 계속 수행하며 index의 기존 오류 정책을 유지한다.
            if(copy_exception)std::rethrow_exception(copy_exception);
            if(ok){
                counts_={};
                for(const char* kind:{"segment-v1","segment-v2","state-v2","tombstone-v1","tombstone-v2","retired-v2","media-path","deletion-reason"})
                    counts_[Kind(kind)-1]=source.counts_[Kind(kind)-1];
                retired_continuous_only_=source.retired_continuous_only_;slot_limit_=source.slot_limit_;retention_cut_=true;

                return true;
            }
        }catch(const RecordingResourceUnavailable& e){if(error)*error=e.what();}
         catch(const std::exception& e){if(error)*error=e.what();}
         catch(...){if(error)*error="retention clone consumer exception";}
        // 부분 쓰기·허용 검사 실패는 정상 cut을 노출하거나 해당 FD를 유지하지 않는다.
        std::string cleanup;const bool closed=index_.Close(&cleanup);healthy_=false;
        if(!closed&&error)*error+="; retention clone cleanup: "+cleanup;
        return false;
#else
        (void)source;return Fail(error,"catalog history unsupported");
#endif
    }
    // 사본에만 쓰는 균형 트리 봉합과 재인증은 원본 Catalog 잠금 밖에서 끝낸다.
    bool SealRetentionCopy([[maybe_unused]] RecordingCatalogHistoryRows& source,std::string* error) {
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        std::lock_guard<std::recursive_mutex> lock(mu_);
        if(!index_.SealOrderedBuild(error)){
            healthy_=false;
            std::string cleanup;
            if(!index_.Close(&cleanup)&&error)*error+="; retention clone cleanup: "+cleanup;
            return false;
        }
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING) && defined(RECORDING_HISTORY_OWNER_DIAGNOSTIC)
                if(RecordingHistoryIndex::probe_owner_event)RecordingHistoryIndex::probe_owner_event("selective-copy",&index_,index_.ProbeFd(),&source.index_,__FILE__,__LINE__,__func__);
#endif
        return true;
#else
        return Fail(error,"catalog history unsupported");
#endif
    }

public:
    bool Get(const std::string& kind,const std::string& id,std::string* value,bool* found,std::string* error) override {
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        if(!healthy_||!ReadableKind(kind)||!value||!found)return Fail(error,"catalog history unavailable");
        // 기존 문법을 벗어난 외부 ID는 저장된 row를 지정할 수 없다.
        // 이는 입력 거부이며 인증된 index의 손상이 아니다.
        if(Kind(kind)&&!ValidateOpaqueId(id,nullptr)){*found=false;value->clear();if(error)error->clear();
        return true;}
        std::uint64_t bytes=0,capacity=0;bool exists=false;
        if(!Meta(kind,id,&bytes,&capacity,&exists,error))return false;
        return ReadValue(kind,id,bytes,exists,value,found,error);
#else
        (void)kind;(void)id;(void)value;(void)found;return Fail(error,"catalog history unsupported");
#endif
    }
    std::shared_ptr<SearchModelResidency> MemoryOwner()const override {
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        std::lock_guard<std::recursive_mutex> lock(mu_);
        return index_.resources()->memory();
#else
        throw RecordingResourceUnavailable();
#endif
    }
    bool GetOwned(const std::string& kind,const std::string& id,RecordingColdRow* output,bool* found,std::string* error) override {
        latency::HistoryVisitCost lock_cost(latency::HistoryGetWait,latency::HistoryGetHold);
        std::lock_guard<std::recursive_mutex> lock(mu_);lock_cost.Acquired();
        struct EndHold {latency::HistoryVisitCost& cost;~EndHold(){cost.Releasing();}} end_hold{lock_cost};
        latency::CatalogRowCost cost(kind=="segment-v2"?0:kind=="source-binding"?1:kind=="media-path"?2:kind=="retired-v2"?3:kind=="state-v2"?4:5);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        if(!healthy_||!ReadableKind(kind)||!output||!found)return Fail(error,"catalog history owned read invalid");
        if(Kind(kind)&&!ValidateOpaqueId(id,nullptr)){*found=false;return true;}
        std::uint64_t bytes=0,capacity=0;bool exists=false;
        if(!Meta(kind,id,&bytes,&capacity,&exists,error))return false;
        if(!exists||!bytes){*found=false;return true;}
        RecordingColdRow row;
        if(kind=="event-link"&&bytes>=65536){
            RecordingEventReasonSplitter split(1,index_.resources());
            if(!ReadChunks(kind,id,bytes,[&](std::string_view chunk,std::string* e){return split.Append(chunk,e);},error)||!split.Finish(error))return false;
            row.bytes=std::move(split.compact);row.memory=split.TakeMemory();row.event_reason=split.reason();*found=true;
        }else{
            auto charge=MemoryOwner()->ReserveOwned(RecordingColdWorkspaceBytes(bytes,kind),SearchModelResidency::Category::Unattributed,SearchModelResidency::Site::HistoryRaw);
            if(!charge)throw RecordingResourceUnavailable();
            row.memory=std::move(*charge);
            if(!ReadValue(kind,id,bytes,exists,&row.bytes,found,error))return false;
        }
        // 길이와 인증된 chunk를 동일한 변경 잠금 안에서 읽었다.
        output->bytes.swap(row.bytes);output->memory.swap(row.memory);output->event_reason.swap(row.event_reason);return true;
#else
        (void)kind;(void)id;(void)output;(void)found;return Fail(error,"catalog history unsupported");
#endif
    }
    bool NextOwned(const std::string& kind,const std::string& after,std::string* id,RecordingColdRow* value,bool* found,std::string* error) override {
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        if(!healthy_||!ReadableKind(kind)||!id||!value||!found)return Fail(error,"catalog history cursor invalid");
        *found=false;const auto prefix=kind+"/";
        const auto lower=after.empty()?prefix:prefix+after+"/m"+std::string(1,'\0');
        bool stopped=false;std::exception_ptr consumer;
        const bool ok=index_.VisitRange(lower,kind+"0",[&](const std::string& key,const std::string&,std::string* detail){
            if(key.size()<prefix.size()+2||key.compare(key.size()-2,2,"/m")!=0)return true;
            const auto candidate=key.substr(prefix.size(),key.size()-prefix.size()-2);
            try {if(!GetOwned(kind,candidate,value,found,detail))return false;}
            catch(...){consumer=std::current_exception();return false;}
            if(!*found)return true;
            *id=candidate;stopped=true;return false;
        },error);
        if(consumer)std::rethrow_exception(consumer);
        if(!ok&&!stopped)return false;
        if(error)error->clear();
        return true;
#else
        (void)kind;(void)after;(void)id;(void)value;(void)found;return Fail(error,"catalog history unsupported");
#endif
    }
    bool Next(const std::string& kind,const std::string& after,std::string* id,std::string* value,bool* found,std::string* error) override {
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        if(!healthy_||!ReadableKind(kind)||!id||!value||!found)return Fail(error,"catalog history cursor invalid");
        *found=false;const auto prefix=kind+"/";
        const auto lower=after.empty()?prefix:prefix+after+"/m"+std::string(1,'\0');
        bool stopped=false;
        const bool ok=index_.VisitRange(lower,kind+"0",[&](const std::string& key,const std::string&,std::string* detail){
            if(key.size()<prefix.size()+2||key.compare(key.size()-2,2,"/m")!=0)return true;
            const auto candidate=key.substr(prefix.size(),key.size()-prefix.size()-2);
            if(!Get(kind,candidate,value,found,detail))return false;
            if(!*found)return true;
            *id=candidate;stopped=true;return false;
        },error);
        if(!ok&&!stopped)return false;
        if(error)error->clear();
        return true;
#else
        (void)kind;(void)after;(void)id;(void)value;(void)found;return Fail(error,"catalog history unsupported");
#endif
    }
    bool Put(const std::string& kind,const std::string& id,const std::string& value,std::string* error) override {
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        try {
        if(!healthy_||retention_cut_||!Kind(kind)||!ValidateOpaqueId(id,error)||value.size()>kRecordingCatalogSnapshotMaxBytes)
            return Fail(error,"catalog history row invalid");
        // ID cache가 아닌 process 소유 제외 증명이며 Put으로 허용된 row만 기여한다.
        // 삭제는 증명을 복원하지 않으며 불확실한 입력은 보수적으로 처리한다.
        if(kind=="retired-v2"&&!value.empty()) {
            RecordingRetiredV2Receipt receipt;std::string detail;
            if(!ParseRecordingRetiredV2Receipt(value,&receipt,&detail)||receipt.segment_id!=id||
               receipt.retention_class!=RecordingRetentionClass::Continuous)retired_continuous_only_=false;
        }
        std::uint64_t old_bytes=0,capacity=0;bool exists=false;
        if(!Meta(kind,id,&old_bytes,&capacity,&exists,error))return false;
        const auto chunks=value.size()/RecordingHistoryIndex::kValueBytes+(value.size()%RecordingHistoryIndex::kValueBytes!=0);
        const auto added=(exists?0:1)+(chunks>capacity?chunks-capacity:0);
        if(added>UINT64_MAX-index_.usage().rows||index_.usage().rows+added>slot_limit_)return Fail(error,"catalog history capacity failed");
        if(!index_.ReserveRows(index_.usage().rows+added,error)){
            if(error&&*error=="recording-resource-unavailable")return false; // no chunk or metadata changed
            return Fail(error,"catalog history capacity failed");
        }
        for(std::size_t offset=0,part=0;offset<value.size();offset+=RecordingHistoryIndex::kValueBytes,++part) {
            if(!index_.Put(Key(kind,id,"v",part),value.substr(offset,RecordingHistoryIndex::kValueBytes),true,error))return Fail(error,"catalog history value write failed");
#if defined(MEDIA_SERVER_RECORDING_GENERATION_TESTING)
            if(probe_throw_after_chunk)throw std::bad_alloc();
#endif
        }
        capacity=std::max<std::uint64_t>(capacity,chunks);
        if(!index_.Put(Key(kind,id,"m",0),std::to_string(value.size())+"/"+std::to_string(capacity),true,error))return Fail(error,"catalog history metadata write failed");
        std::string observed;bool found=false;
        if(!Get(kind,id,&observed,&found,error)||found!=!value.empty()||observed!=value)return Fail(error,"catalog history write readback mismatch");
        auto& count=counts_[Kind(kind)-1];if(!old_bytes&&!value.empty())++count;else if(old_bytes&&value.empty())--count;
        return true;
        } catch (...) { healthy_=false; if(error&&error->empty()) { try { *error="catalog history mutation exception"; } catch (...) {} } return false; }
#else
        (void)kind;(void)id;(void)value;return Fail(error,"catalog history unsupported");
#endif
    }
    bool PutEventLink(const std::string& id,const EventRecordingLinkV1& value,std::string* error) override {
        if(retention_cut_)return Fail(error,"retention cut is immutable");
        if(!value.completeness_reason.lazy())return Put("event-link",id,SerializeEventRecordingLinkV1(value),error);
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        std::uint64_t old=0,capacity=0;bool exists=false;
        if(!healthy_||!ValidateOpaqueId(id,error)||!Meta("event-link",id,&old,&capacity,&exists,error))return false;
        auto compact=value;compact.completeness_reason=std::string("x");
        const auto small=SerializeEventRecordingLinkV1(compact);
        const auto encoded=value.completeness_reason.source()->encoded_size();
        if(encoded>kRecordingCatalogSnapshotMaxBytes||small.size()-1>kRecordingCatalogSnapshotMaxBytes-encoded)return Fail(error,"catalog history row invalid");
        const auto expected=small.size()-1+encoded;
        const auto chunks=expected/RecordingHistoryIndex::kValueBytes+(expected%RecordingHistoryIndex::kValueBytes!=0);
        const auto added=(exists?0:1)+(chunks>capacity?chunks-capacity:0);
        if(added>UINT64_MAX-index_.usage().rows||index_.usage().rows+added>slot_limit_)return Fail(error,"catalog history capacity failed");
        if(!index_.ReserveRows(index_.usage().rows+added,error))return false;
        std::unique_ptr<EVP_MD_CTX,decltype(&EVP_MD_CTX_free)> written(EVP_MD_CTX_new(),EVP_MD_CTX_free),readback(EVP_MD_CTX_new(),EVP_MD_CTX_free);
        if(!written||!readback||EVP_DigestInit_ex(written.get(),EVP_sha256(),nullptr)!=1||EVP_DigestInit_ex(readback.get(),EVP_sha256(),nullptr)!=1)return false;
        std::size_t bytes=0,part=0;std::string pending;
        const bool ok=VisitEventRecordingLinkV1(value,[&](std::string_view chunk,std::string* e){
            if(chunk.size()>expected-bytes||EVP_DigestUpdate(written.get(),chunk.data(),chunk.size())!=1)return false;
            bytes+=chunk.size();
            while(!chunk.empty()){
                const auto n=std::min<std::size_t>(RecordingHistoryIndex::kValueBytes-pending.size(),chunk.size());
                pending.append(chunk.data(),n);chunk.remove_prefix(n);
                if(pending.size()==RecordingHistoryIndex::kValueBytes){
                    if(!index_.Put(Key("event-link",id,"v",part++),pending,true,e))return false;
                    pending.clear();
                }
            }return true;
        },error);
        if(!ok||bytes!=expected)return Fail(error,"event reason streamed write failed");
        if(!pending.empty()){
            if(!index_.Put(Key("event-link",id,"v",part++),pending,true,error))return false;
        }
        if(!index_.Put(Key("event-link",id,"m",0),std::to_string(bytes)+"/"+std::to_string(std::max<std::uint64_t>(capacity,part)),true,error))return false;
        if(!ReadChunks("event-link",id,bytes,[&](std::string_view chunk,std::string*){return EVP_DigestUpdate(readback.get(),chunk.data(),chunk.size())==1;},error))return false;
        std::array<unsigned char,32> a{},b{};unsigned an=0,bn=0;
        if(EVP_DigestFinal_ex(written.get(),a.data(),&an)!=1||EVP_DigestFinal_ex(readback.get(),b.data(),&bn)!=1||an!=32||bn!=32||a!=b)return Fail(error,"event reason streamed readback mismatch");
        if(!old)++counts_[Kind("event-link")-1];
        return true;
#else
        (void)id;(void)value;return Fail(error,"catalog history unsupported");
#endif
    }
    using OwnedVisitor=std::function<bool(const std::string&,RecordingColdRow&,std::string*)>;
    bool Visit(const std::string& kind,const Visitor& visitor,std::string* error) override {
        return VisitImpl(kind,visitor,nullptr,error);
    }
    bool VisitOwned(const std::string& kind,const OwnedVisitor& visitor,std::string* error) override {
        if(kind=="event-link"){
            std::string after;
            for(;;){std::string id;RecordingColdRow row;bool found=false;
                if(!NextOwned(kind,after,&id,&row,&found,error))return false;
                if(!found)return true;
                if(!visitor(id,row,error))return false;
                after=std::move(id);
            }
        }
        return VisitImpl(kind,{},&visitor,error);
    }
    bool VisitImpl(const std::string& kind,const Visitor& visitor,const OwnedVisitor* owned,std::string* error) {
        latency::HistoryVisitCost cost;
        std::unique_lock<std::recursive_mutex> lock(mu_);cost.Acquired();
        struct EndHold {latency::HistoryVisitCost& cost;~EndHold(){cost.Releasing();}} end_hold{cost};
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        if(!healthy_||!ReadableKind(kind)||(!visitor&&!owned))return Fail(error,"catalog history visitor invalid");
        const auto prefix=kind+"/";std::uint64_t seen=0;std::exception_ptr consumer_exception;
        SearchModelResidency::Reservation raw_memory;
        std::string current,value;std::uint64_t bytes=0,capacity=0,parts=0;bool have_meta=false;
        // 인증된 정순 cursor는 chunk key보다 metadata를 먼저 전달한다.
        // 각 chunk를 root에서 다시 찾지 않고 동일하게 검증된 chunk를 소비한다.
        // 십진수 chunk key는 숫자 순서로 정렬되지 않아도 된다. 유일한 canonical key와 정확한
        // 개수·범위·길이가 전체 포함을 증명하고 offset이 원래 바이트 순서를 복원한다.
        const auto flush=[&](std::string* detail) {
            if(!have_meta)return true;
            const auto required=bytes/RecordingHistoryIndex::kValueBytes+(bytes%RecordingHistoryIndex::kValueBytes!=0);
            if(parts!=required)return Fail(detail,"catalog history streaming chunk coverage invalid");
            if(!bytes)return true;
            ++seen;cost.Releasing();lock.unlock();bool accepted=false;
            try {
                if(owned){RecordingColdRow row{std::move(raw_memory),std::move(value)};accepted=(*owned)(current,row,detail);}
                else {
                    // 일반 visitor에는 snapshot export와 summary parsing이 포함된다.
                    // 이들의 raw row는 callback 반환까지 계속 별도로 과금한다.
                    auto work=MemoryOwner()->ReserveOwned(VisitorWorkspace(kind,value),SearchModelResidency::Category::Unattributed,SearchModelResidency::Site::HistoryVisitor);
                    if(!work)throw RecordingResourceUnavailable();
                    accepted=visitor(current,value,detail);
                }
            } catch (...) { consumer_exception=std::current_exception(); }
            cost.Waiting();lock.lock();cost.Acquired();return healthy_&&accepted;
        };
        latency::CaptureSubcost visit_cost(latency::HistoryVisit);
        const bool ok=index_.VisitRange(prefix,kind+"0",[&](const std::string& key,const std::string& chunk,std::string* detail){
            const auto split=key.rfind('/');
            if(split==std::string::npos||split<prefix.size())return Fail(detail,"catalog history streaming key invalid");
            const auto id=key.substr(prefix.size(),split-prefix.size());const auto suffix=key.substr(split+1);
            if(!ValidateOpaqueId(id,nullptr))return Fail(detail,"catalog history streaming identity invalid");
            if(suffix=="m") {
                if(!flush(detail))return false;
                if(!ParseMeta(chunk,&bytes,&capacity,detail))return false;
                auto ticket=MemoryOwner()->ReserveOwned(RecordingColdWorkspaceBytes(bytes,kind),SearchModelResidency::Category::Unattributed,SearchModelResidency::Site::HistoryRaw);
                if(!ticket){consumer_exception=std::make_exception_ptr(RecordingResourceUnavailable());return false;}
                latency::CaptureSubcost copy_cost(latency::RawCopy);
                std::string replacement(static_cast<std::size_t>(bytes),'\0');
                value.swap(replacement);raw_memory.swap(*ticket);
                current=id;parts=0;have_meta=true;return true;
            }
            if(!have_meta||current!=id||suffix.size()<2||suffix[0]!='v')return Fail(detail,"catalog history streaming metadata missing");
            std::uint64_t part=0;const auto parsed=std::from_chars(suffix.data()+1,suffix.data()+suffix.size(),part);
            if(parsed.ec!=std::errc{}||parsed.ptr!=suffix.data()+suffix.size()||suffix.substr(1)!=std::to_string(part)||part>=capacity)
                return Fail(detail,"catalog history streaming part invalid");
            const auto required=bytes/RecordingHistoryIndex::kValueBytes+(bytes%RecordingHistoryIndex::kValueBytes!=0);
            if(part>=required)return true; // reserved overwritten tail is not current row content
            const auto offset=part*RecordingHistoryIndex::kValueBytes,wanted=std::min<std::uint64_t>(RecordingHistoryIndex::kValueBytes,bytes-offset);
            if(chunk.size()!=wanted)return Fail(detail,"catalog history streaming chunk length invalid");
            latency::CaptureSubcost copy_cost(latency::RawCopy);
            value.replace(static_cast<std::size_t>(offset),chunk.size(),chunk);++parts;return true;
        },error);
        const bool completed=ok&&flush(error);
        if(consumer_exception)std::rethrow_exception(consumer_exception);
        if(!completed)return false; // consumer refusal is not evidence of index corruption
        return (healthy_&&seen==counts_[Kind(kind)-1])||Fail(error,"catalog history visitor/coverage failed");
#else
        (void)kind;(void)visitor;(void)owned;return Fail(error,"catalog history unsupported");
#endif
    }
    bool VisitRetired(const Visitor& visitor,bool event_candidates_only,std::string* error) {
        {std::lock_guard<std::recursive_mutex> lock(mu_);
         if(event_candidates_only&&retired_continuous_only_)return Healthy(error);}
        return Visit("retired-v2",visitor,error);
    }
    std::uint64_t Count(const std::string& kind)const override{std::lock_guard<std::recursive_mutex> lock(mu_);
        if(retention_cut_&&RetentionSelection(kind)!=1)throw RecordingRetainedReadError("retention cut namespace unavailable");
        return Kind(kind)?counts_[Kind(kind)-1]:0;}
    std::uint64_t Bytes(bool allocated=false)const {
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        const auto value=index_.usage();return allocated?value.allocated_bytes:value.file_bytes;
#else
        (void)allocated;return 0;
#endif
    }
    bool Healthy(std::string* error){
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        return (healthy_&&index_.Healthy(error))||Fail(error,"catalog history unhealthy");
#else
        return Fail(error,"catalog history unsupported");
#endif
    }
    // 비공개 retention 사본은 현재 파일이 온전하게 유지됐음을 증명하지 않는다.
    // 재기준화 결과를 공개하기 전에 모든 raw retention namespace를 현재 process root로
    // 인증한다. DTO·JSON·join은 구체화하지 않는다.
    bool ValidateRetentionCurrent(std::string* error) {
        std::lock_guard<std::recursive_mutex> lock(mu_);
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        [[maybe_unused]] RecordingHistoryIndex::DigestBatch digest_batch;
        if(!healthy_)return Fail(error,"catalog retention history unavailable");
        for(const char* kind:{"segment-v1","segment-v2","state-v2","tombstone-v1",
                             "tombstone-v2","retired-v2","media-path","deletion-reason"})
            if(!index_.VisitRange(std::string(kind)+"/",std::string(kind)+"0",
                [](const std::string&,const std::string&,std::string*){return true;},error))
                return Fail(error,"catalog retention current content invalid");
        return true;
#else
        return Fail(error,"catalog history unsupported");
#endif
    }
    bool Finish(std::string* error){
        std::lock_guard<std::recursive_mutex> lock(mu_);
        CloseVerifiedSegmentDecodeCache();
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
        healthy_=false;return index_.Close(error);
#else
        (void)error;return true;
#endif
    }
private:
    static std::size_t VisitorWorkspace(const std::string& kind,const std::string& value) {
        if(kind=="event-link")return RecordingColdDecodeWorkspaceBytes<EventRecordingLinkV1>(value);
        if(kind=="segment-v1")return RecordingColdDecodeWorkspaceBytes<RecordingSegmentV1>(value);
        if(kind=="segment-v2")return RecordingColdDecodeWorkspaceBytes<RecordingSegmentV2>(value);
        if(kind=="tombstone-v1")return RecordingColdDecodeWorkspaceBytes<RecordingTombstoneV1>(value);
        if(kind=="tombstone-v2")return RecordingColdDecodeWorkspaceBytes<RecordingTombstoneV2>(value);
        if(kind=="state-v2")return RecordingColdDecodeWorkspaceBytes<RecordingSegmentStateV2>(value);
        if(kind=="observation-v1")return RecordingColdDecodeWorkspaceBytes<AnalysisObservationV1>(value);
        if(kind=="observation-v2")return RecordingColdDecodeWorkspaceBytes<AnalysisObservationV2>(value);
        if(kind=="referenced-observation")return RecordingColdDecodeWorkspaceBytes<ReferencedObservationV1>(value);
        if(kind=="consumer-reference")return RecordingColdDecodeWorkspaceBytes<RecordingConsumerReferenceV1>(value);
        if(kind=="media-path"||kind=="deletion-reason")return RecordingColdDecodeWorkspaceBytes<std::string>(value);
        // retired·source·job summary는 고정 scalar 필드와 최대 두 개의 크기가 제한된
        // 문자열 목록을 가지며 indexed strict document codec을 사용한다.
        return ingress::StrictJsonWorkspaceBytes(value,7,sizeof(std::string),true);
    }
    // 필수·제외 목록을 명시하여 향후 추가되거나 잘못된 namespace가 조용히 사라지지 않게 한다.
    static int RetentionSelection(const std::string& kind){
        for(const char* required:{"segment-v1","segment-v2","state-v2","tombstone-v1","tombstone-v2","retired-v2","media-path","deletion-reason"})
            if(kind==required)return 1;
        for(const char* excluded:{"source-binding","derived-job","job-output","job-reference","observation-v1","observation-v2","consumer-reference","referenced-observation","event-link","derived-reference-accepted"})
            if(kind==excluded)return 0;
        return -1;
    }
    bool ReadableKind(const std::string& kind)const{return Kind(kind)&&(!retention_cut_||RetentionSelection(kind)==1);}
    static unsigned Kind(const std::string& kind){return kind=="retired-v2"?1:kind=="source-binding"?2:kind=="derived-job"?3:kind=="job-output"?4:kind=="job-reference"?5:kind=="segment-v2"?6:kind=="state-v2"?7:kind=="tombstone-v2"?8:kind=="media-path"?9:kind=="deletion-reason"?10:kind=="observation-v1"?11:kind=="observation-v2"?12:kind=="consumer-reference"?13:kind=="referenced-observation"?14:kind=="event-link"?15:kind=="derived-reference-accepted"?16:kind=="segment-v1"?17:kind=="tombstone-v1"?18:0;}
    bool Fail(std::string* error,const char* message){healthy_=false;if(error&&error->empty())*error=message;return false;}
    mutable std::recursive_mutex mu_;
    bool healthy_{true},retired_continuous_only_{true},retention_cut_{false};std::array<std::uint64_t,18> counts_{};
#if MEDIA_SERVER_USE_OPENSSL && !defined(_WIN32)
    RecordingHistoryIndex index_;
    std::uint64_t slot_limit_{UINT64_MAX};
    static std::string Key(const std::string& kind,const std::string& id,const char* category,std::uint64_t part){
        return kind+"/"+id+"/"+category+(category[0]=='v'?std::to_string(part):std::string{});
    }
    bool Meta(const std::string& kind,const std::string& id,std::uint64_t* bytes,std::uint64_t* capacity,bool* exists,std::string* error){
        if(!Kind(kind)||!ValidateOpaqueId(id,error))return Fail(error,"catalog history key invalid");
        std::string text;const auto status=index_.Get(Key(kind,id,"m",0),&text,error);
        if(status==RecordingHistoryIndex::Lookup::Error)return Fail(error,"catalog history metadata lookup failed");
        *exists=status==RecordingHistoryIndex::Lookup::Found;if(!*exists)return true;
        return ParseMeta(text,bytes,capacity,error);
    }
    bool ReadChunks(const std::string& kind,const std::string& id,std::uint64_t bytes,const RecordingTextSink& sink,std::string* error){
        for(std::uint64_t offset=0,part=0;offset<bytes;++part){
            std::string block;const auto n=std::min<std::uint64_t>(RecordingHistoryIndex::kValueBytes,bytes-offset);
            if(index_.Get(Key(kind,id,"v",part),&block,error)!=RecordingHistoryIndex::Lookup::Found||block.size()!=n)return Fail(error,"catalog history chunk/coverage invalid");
            if(!sink(block,error))return false;
            offset+=n;
        }return true;
    }
    bool ReadValue(const std::string& kind,const std::string& id,std::uint64_t bytes,bool exists,
        std::string* value,bool* found,std::string* error) {
        *found=exists&&bytes!=0;value->clear();if(!*found)return true;
        std::string result;result.reserve(static_cast<std::size_t>(bytes));
        for(std::uint64_t part=0;result.size()<bytes;++part){
            std::string block;const auto wanted=std::min<std::uint64_t>(RecordingHistoryIndex::kValueBytes,bytes-result.size());
            if(index_.Get(Key(kind,id,"v",part),&block,error)!=RecordingHistoryIndex::Lookup::Found||block.size()!=wanted)
                return Fail(error,"catalog history chunk/coverage invalid");
            result+=block;
        }
        *value=std::move(result);return true;
    }
    bool ParseMeta(const std::string& text,std::uint64_t* bytes,std::uint64_t* capacity,std::string* error) {
        const auto slash=text.find('/');if(slash==std::string::npos)return Fail(error,"catalog history metadata invalid");
        const auto a=std::from_chars(text.data(),text.data()+slash,*bytes),b=std::from_chars(text.data()+slash+1,text.data()+text.size(),*capacity);
        if(a.ec!=std::errc{}||a.ptr!=text.data()+slash||b.ec!=std::errc{}||b.ptr!=text.data()+text.size()||
           *bytes>kRecordingCatalogSnapshotMaxBytes||*capacity>kRecordingCatalogSnapshotMaxBytes/RecordingHistoryIndex::kValueBytes+1||
           *capacity<*bytes/RecordingHistoryIndex::kValueBytes+(*bytes%RecordingHistoryIndex::kValueBytes!=0))return Fail(error,"catalog history metadata bounds invalid");
        return true;
    }
#endif
};
}
