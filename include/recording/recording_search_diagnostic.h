#include "recording/shutdown_diagnostic.h"
// 파일 용도: 검증 모드의 요청별 bounded 검색 실패 사유. 공개 응답/원문 payload와 독립이다.
#pragma once
#include <array>
#include <chrono>
#include "recording/recording_latency_trace.h"
#include "recording/recording_memory_reservation.h"
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <string>
#include <string_view>
#ifdef RECORDING_SEARCH_TESTING
#include <functional>
#endif
namespace recording {
#ifdef RECORDING_SEARCH_TESTING
// focused test의 reader 번역 단위에서만 연결하며 제품 요청에서는 값을 설정할 수 없다.
inline thread_local std::function<void()> search_after_capture_test;
inline thread_local void (*search_diagnostic_sink_test)(const char*,std::size_t) noexcept=nullptr;
inline thread_local std::function<void()> search_outside_raw_cut_test;
inline thread_local std::function<void()> search_after_build_test;
// focused build 번역 단위의 실제 정렬·병합 작업만 측정하며 제품 trace가 아니다.
inline thread_local std::array<std::size_t,3> search_order_work_test{};
inline thread_local std::uint64_t search_build_shared_ns_test=0;
// 기존 focused 번역 단위 hook으로 인증된 V2 raw row·새 projection·공유 projection을
// 관측하고 선택적 공유 fallback을 포함한다. 제품 trace로 사용하지 않는다.
inline thread_local std::array<std::size_t,4> search_projection_work_test{};
inline thread_local bool search_projection_reuse_test_enabled=true;
// 동일한 Build 이전 retry를 공유 projection span 사용 여부에 따라 비교한다.
inline thread_local bool search_retry_projection_test_enabled=true;
inline thread_local bool search_projection_build_refused_test=false;
inline thread_local bool search_retention_delta_test_enabled=true;
inline thread_local std::array<unsigned,3> search_retention_delta_work_test{}; // attempted/applied/refused
inline thread_local std::function<void()> search_retention_delta_apply_test;
#endif
// 최초 거부의 실제 Add 피연산자. thread-local 고정 크기이며 원문을 보유하지 않는다.
struct SearchCapacityDiagnostic {
    const char* stage="none"; const char* condition="none";
    std::size_t max_documents=0,max_bytes=0,documents=0,capacity=0,index=0,before=0,addition=0;
};
inline thread_local SearchCapacityDiagnostic search_capacity_diagnostic;
inline void SearchCapacityBegin(const char* stage,std::size_t docs,std::size_t bytes,std::size_t size,std::size_t capacity) noexcept {
    search_capacity_diagnostic={stage,"none",docs,bytes,size,capacity,0,0,0};
}
inline void SearchCapacityReject(const char* condition,std::size_t before,std::size_t addition) noexcept {
    auto& d=search_capacity_diagnostic;if(std::strcmp(d.condition,"none"))return;
    d.condition=condition;d.before=before;d.addition=addition;
}
struct SearchDiagnostic {

    // STATE45: 요청별 첫 거부/복구/최종 거부. 0 값은 valid 비트가 있을 때만 관측값이다.
    // Wire v1 site: 1 Validate, 2 post-Build Validate, 3 Rebase, 4 Publish, 5 Capture. — 요청 진단의 단계 번호 대응표.
    // reason 1: NO_INVALIDATIONS — 무효화 이력이 없음.
    // reason 2: BELOW_FLOOR — 보존된 무효화 이력의 하한보다 이전 리비전.
    // reason 3: FUTURE_REVISION — 현재 리비전보다 미래의 리비전.
    // reason 4: MATCHED_CHANNEL — 대상 채널과 일치하는 변경.
    // reason 5: GLOBAL_ENTRY — 전체 채널에 적용되는 변경.
    // reason 6: AUTHORITY — 읽기 권한 검증.
    // reason 7: REVISION_INVALID — Snapshot 리비전의 유효성 검증.
    // reason 8: INSTANCE — Catalog 인스턴스 일치 검증.
    // reason 9: EMPTY_CHANNELS — 채널 집합이 비어 있음.
    // reason 10: NO_OUTPUT — 검색 출력이 없음.
    // reason 11: NO_MODEL — 검색 모델이 없음.
    // reason 12: NOT_OPEN — Catalog가 열려 있지 않음.
    // reason 13: MODEL_NOT_UNIQUE — 검색 모델의 단독 소유 조건.
    // reason 14: MEMBERSHIP_RESERVATION — 멤버십 메모리 예약 조건.
    // reason 15: MEMBERSHIP_RELEVANT_RECEIPT — 멤버십 관련 Receipt 조건.
    // reason 16: REBASE_ELIGIBILITY:!batch — Rebase 대상 batch가 없음.
    // reason 17: REBASE_ELIGIBILITY:!batch->rebuild — batch가 재구축 대상이 아님.
    // reason 18: REBASE_ELIGIBILITY:!batch->pending.empty() — 미처리 pending 항목이 남아 있음.
    // reason 19: REBASE_ELIGIBILITY:!batch->shared_documents_.empty() — 공유 문서가 남아 있음.
    // reason 20: REBASE_ELIGIBILITY:batch->sharing_memory_.bytes() — 공유 메모리 보유량이 남아 있음.
    // reason 21: REBASE_ELIGIBILITY:batch->retry_model_ — 재시도 모델이 남아 있음.
    // reason 22: REBASE_ELIGIBILITY:!batch->delta.removed_ids.empty() — 삭제된 ID가 포함되어 있음.
    // reason 23: REBASE_ELIGIBILITY:batch->delta.source_instance.rfind("recordings:",0)!=0 — 변경 Source가 recordings 계열이 아님.
    // reason 24: REBASE_ELIGIBILITY:!limits.residency — Residency 소유자가 없음.
    // reason 25: REBASE_ELIGIBILITY:batch->residency_!=limits.residency.get() — batch와 현재 Residency 소유자가 다름.
    // reason 26: REBASE_ELIGIBILITY:batch->memory.bytes()<limits.max_bytes — batch 메모리 예약량이 요구 상한보다 작음.
    // reason 27: REBASE_ELIGIBILITY:batch->delta.revision!=batch->resolution_revision — 변경 리비전과 해석 리비전이 다름.
    // reason 28: REBASE_AUTHORITY:!opened_ — 권한 검사 시 Catalog가 닫혀 있음.
    // reason 29: REBASE_AUTHORITY:!generation_backend_ — Generation 백엔드가 없음.
    // reason 30: REBASE_AUTHORITY:!CanReadLocked(error) — 현재 읽기 권한을 확인할 수 없음.
    // reason 31: REBASE_AUTHORITY:!source_snapshot_revision_valid_ — 권한 검사 시 Snapshot 리비전이 유효하지 않음.
    // reason 32: REBASE_AUTHORITY:recovery_report_.projection_error_count — 복구 보고에 Projection 오류가 있음.
    // reason 33: REBASE_AUTHORITY:recovery_report_.corrupt_line_count — 복구 보고에 손상된 행이 있음.
    // reason 34: REBASE_AUTHORITY:batch->catalog_instance!=search_instance_ — batch와 현재 Catalog 인스턴스가 다름.
    // reason 35: REBASE_AUTHORITY:!search_invalidations_ — 무효화 이력 소유자가 없음.
    // reason 36: REBASE_AUTHORITY:batch->resolution_revision<search_invalidations_->floor — 해석 리비전이 보존 이력 하한보다 이전임.
    // reason 37: REBASE_AUTHORITY:batch->resolution_revision>source_snapshot_revision_ — 해석 리비전이 현재 Snapshot보다 미래임.
    // reason 38: REBASE_RECHECK:!opened_ — 재검사 시 Catalog가 닫혀 있음.
    // reason 39: REBASE_RECHECK:!CanReadLocked(error) — 재검사 시 읽기 권한을 확인할 수 없음.
    // reason 40: REBASE_RECHECK:batch->catalog_instance!=search_instance_ — 재검사 시 Catalog 인스턴스가 다름.
    // reason 41: REBASE_RECHECK:!source_snapshot_revision_valid_ — 재검사 시 Snapshot 리비전이 유효하지 않음.
    // reason 42: REBASE_RECHECK:recovery_report_.projection_error_count — 재검사 시 Projection 오류가 있음.
    // reason 43: REBASE_RECHECK:recovery_report_.corrupt_line_count — 재검사 시 손상된 행이 있음.
    // reason 44: REBASE_BRANCH:if(!entry.channel[0]){SearchDiagnostic::Entry(entry.revision,entry.mutation_kind,2,entry.structural,entry.retention); — 채널 없는 변경의 진단 귀속을 기록하는 분기.
    // reason 45: REBASE_BRANCH:if(!entry.retention) — Retention 변경이 아닌 항목의 분기.
    // reason 46: REBASE_BRANCH:if(at==count_changes){if(at==changes.size()) — 수집한 변경 수의 경계와 저장 공간 경계를 확인하는 분기.
    // reason 47: REBASE_BRANCH:if(!count_changes) — 변경 개수가 없는 분기.
    // reason 48: REBASE_BRANCH:if(retired){if(retired->channel_id!=change.channel) — 은퇴한 항목과 변경 채널이 다른 분기.
    // reason 49: REBASE_BRANCH:else if(tomb==tombstones_v2_.end()||tomb->second.segment.channel_id!=change.channel) — Tombstone이 없거나 변경 채널과 다른 분기.
    // reason 50: REBASE_BRANCH:state->second.lifecycle!=RecordingLifecycle::DeletionPending) — 삭제 대기 상태가 아닌 수명 조건.
    // reason 51: REBASE_BRANCH:if(!AccountOwnedSearchDocument(d,&bytes,limits.max_bytes)) — 검색 문서의 소유 메모리를 계상할 수 없는 분기.
    // reason 52: REBASE_BRANCH:if(d.kind!=SearchDocumentKind::Recording||d.channel_id!=changes[i].channel) — 녹화 문서 종류 또는 채널이 다른 분기.
    // reason 53: REBASE_BRANCH:d.unavailable_reason.capacity()<std::strlen("deletion-pending")) — 삭제 대기 사유 문자열을 담을 용량이 부족한 조건.
    // reason 54: REBASE_BRANCH:for(std::size_t i=0;i<count_changes;++i)if(!seen[i]) — 변경 항목 중 확인되지 않은 항목이 남은 분기.
    // reason 55: REBASE_BRANCH:if(bytes>limits.max_bytes||extra>(limits.max_bytes-bytes)/sizeof(SearchDocument)) — 추가 문서가 메모리 상한을 넘는 조건.
    // reason 56: REBASE_BRANCH:if(removed){compact.reserve(docs.size()-removed);if(compact.capacity()!=docs.size()-removed) — 압축 후 문서 용량이 크기와 다른 분기.
    // reason 57: REBASE_EXCEPTION:RecordingRetainedReadError — 보존 읽기 오류 예외.
    // reason 58: REBASE_EXCEPTION:RecordingResourceUnavailable — 자원 이용 불가 예외.
    // reason 59: REBASE_EXCEPTION:std::bad_alloc — 메모리 할당 실패 예외.
    // reason 60: REBASE_EXCEPTION:std::length_error — 컨테이너 길이 제한 예외.
    // reason 61: CAPTURE_SHARED_RECEIPT_CONFLICT — Capture의 공유 Receipt 충돌.
    // reason 62: PUBLISH_RECEIPT_COVERAGE_LOST — 증분 모델 게시 직전 연속 증명 유실.
    struct Rejection {
        std::array<std::uint64_t,7> value{}; // tick, captured, current, instance, current-instance, floor, entry
        std::uint8_t site=0,reason=0,valid=0,kind=0,match=0,structural=0,retention=0,reserved=0;
    };
    struct AttributionAttempt { Rejection first; std::array<std::uint8_t,8> rebase{}; Rejection final; };
    struct Attribution {
        std::array<AttributionAttempt,3> attempts{};Rejection pending{};
        std::uint8_t validation_site=1;bool loss=false;
    } attribution;
    static_assert(sizeof(Rejection)==64 && sizeof(AttributionAttempt)==136 && sizeof(Attribution)<=512);
    static bool Attributing() noexcept {return active&&active->detail_enabled&&active->attempt<3;}
    static void Context(std::uint8_t site,std::uint64_t captured,std::uint64_t current,
                        std::uint64_t instance,std::uint64_t current_instance,std::uint64_t floor,std::uint8_t valid=62) noexcept {
        if(!Attributing())return;
        auto& p=active->attribution.pending;p={};p.site=site;p.valid=valid;
        p.value[1]=captured;p.value[2]=current;p.value[3]=instance;p.value[4]=current_instance;p.value[5]=floor;
    }
    static bool Reject(bool bad,std::uint8_t reason,bool currentness=false) noexcept {
        if(!bad||!Attributing())return bad;
        auto& d=active->attribution;auto& a=d.attempts[active->attempt];
        // Entry는 해당 거부 분기의 결정 근거일 때만 유효하다.
        if(reason!=4&&reason!=5&&reason!=44&&reason!=45&&reason!=46&&reason!=48&&reason!=49&&reason!=50&&reason!=52&&reason!=53&&reason!=54){
            d.pending.valid&=std::uint8_t(~64);d.pending.value[6]=0;d.pending.kind=d.pending.match=d.pending.structural=d.pending.retention=0;
        }
        d.pending.reason=reason;d.pending.value[0]=Tick();d.pending.valid|=1;
        if(currentness&&!a.first.site)a.first=d.pending;
        a.final=d.pending;return true;
    }
    static void Entry(std::uint64_t revision,std::uint8_t kind,std::uint8_t match,bool structural,std::uint8_t retention) noexcept {
        if(!Attributing())return;auto& p=active->attribution.pending;
        p.value[6]=revision;p.valid|=64;p.kind=kind;p.match=match;p.structural=structural;p.retention=retention;
    }
    static void Rebase(std::uint8_t outcome,std::uint8_t reason=0) noexcept {
        if(!Attributing())return;auto& a=active->attribution.attempts[active->attempt];
        a.rebase={outcome,std::uint8_t(reason?reason:(outcome>=2?a.final.reason:0)),0,0,0,0,0,0};if(outcome==1)a.final={};
    }
    template<class F> static bool AfterBuild(F&& fn) {
        struct Restore {SearchDiagnostic* d;std::uint8_t before;~Restore(){if(d)d->attribution.validation_site=before;}};
        auto* d=Attributing()?active:nullptr;Restore restore{d,d?d->attribution.validation_site:std::uint8_t(1)};
        if(d)d->attribution.validation_site=2;return fn();
    }
    // 구조체 padding을 읽지 않는다. 명시적 little-endian 408B -> Base64 544B.
    void EncodeAttribution(char (&out)[545]) const noexcept {
        std::array<std::uint8_t,408> raw{};std::size_t n=0;
        const auto put=[&](const Rejection& r){
            for(auto v:r.value)for(unsigned k=0;k<8;++k)raw[n++]=std::uint8_t(v>>(k*8));
            for(auto v:{r.site,r.reason,r.valid,r.kind,r.match,r.structural,r.retention,r.reserved})raw[n++]=v;
        };
        for(const auto& a:attribution.attempts){put(a.first);for(auto v:a.rebase)raw[n++]=v;put(a.final);}
        constexpr char alphabet[]="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        n=0;for(std::size_t k=0;k<raw.size();k+=3){const unsigned v=(unsigned(raw[k])<<16)|(unsigned(raw[k+1])<<8)|raw[k+2];
            out[n++]=alphabet[v>>18];out[n++]=alphabet[(v>>12)&63];out[n++]=alphabet[(v>>6)&63];out[n++]=alphabet[v&63];}out[n]=0;
    }

    struct Attempt {const char* stage="start";const char* reason="none";std::uint64_t instance=0,current_instance=0,captured=0,current=0,documents=0,references=0;bool rebuild=false,authority=false;};
    std::array<Attempt,3> attempts{};
    // 여기서는 출력·할당하지 않는다. 소유 overlay가 unlock 뒤에 제한된 종료 기록을 공개한다.
    struct Capture {std::uint64_t begin=0,end=0,rows=0,cut_rows=0,raw_bytes=0,read_ns=0,outside_ns=0,
        decode_calls=0,decode_hits=0,parse_ns=0,raw_read_ns=0,shared=0,materialized=0,captured=0,current=0,rejected_before=0,rejected_after=0;
        // 고정 숫자 귀속값을 요청 lock 해제 뒤 기존 terminal 예산 안에서 출력한다.
        std::array<std::uint64_t,4> catalog_lock{}; // initial wait/hold, reacquire wait/hold
        std::array<std::uint64_t,9> history_cost{}; // latency::CaptureField order
        unsigned attempt=0,parent=0,observed=0;bool complete=false;};
    std::array<Capture,6> captures{};unsigned capture_count=0,capture_parent=0;bool capture_loss=false;

    struct Cost {const char* name;std::uint64_t begin,end;};
    std::array<Cost,40> costs{};unsigned cost_count=0;bool cost_loss=false;
    static inline std::atomic<unsigned> sequence{0};
    // 같은 process 예산으로 상세 기록 127개와 512B 이하 종료 요약 하나를 사용한다.
    // 실패·매우 늦은 요청의 slot은 별도 예약해 일반적인 느린 요청이 소비하지 못하게 한다.
    struct DetailBudget {
        static constexpr std::array<unsigned,3> limits{{16,80,31}};
        std::array<std::atomic<unsigned>,3> kept{},dropped{};
        std::atomic<unsigned> unselected{0};
        bool report=false;
        explicit DetailBudget(bool terminal=false) noexcept:report(terminal){}
        int Select(unsigned request,std::uint64_t elapsed,int code,const char* failure) noexcept {
            const int bucket=code>=400||std::strcmp(failure,"none")||elapsed>=5000000000ULL?2:
                elapsed>=2000000000ULL?1:request<=16?0:-1;
            if(bucket<0){unselected.fetch_add(1,std::memory_order_relaxed);return -1;}
            auto& count=kept[bucket];auto before=count.load(std::memory_order_relaxed);
            while(before<limits[bucket])if(count.compare_exchange_weak(before,before+1,std::memory_order_relaxed))return bucket;
            dropped[bucket].fetch_add(1,std::memory_order_relaxed);return -1;
        }
        ~DetailBudget() noexcept {
            if(!report)return;
            char line[512];const int n=std::snprintf(line,sizeof(line),
                "[search-cost-budget] {\"version\":2,\"limits\":[16,80,31],\"kept\":[%u,%u,%u],\"dropped\":[%u,%u,%u],\"unselected\":%u,\"completeRequestLedger\":false}\n",
                kept[0].load(),kept[1].load(),kept[2].load(),dropped[0].load(),dropped[1].load(),dropped[2].load(),unselected.load());
            if(n>0&&n<int(sizeof(line)))SearchDiagnostic::Write(line,static_cast<std::size_t>(n));
        }
    };
    static DetailBudget& Budget() noexcept {static DetailBudget budget(true);return budget;}
    unsigned id=0;std::uint64_t entered=0;bool detail_enabled=false;
    static std::uint64_t Tick() noexcept {return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();}
    static void CostRow(const char* name,std::uint64_t begin,std::uint64_t end) noexcept {
        if(!active||!active->id)return;
        if(active->cost_count==active->costs.size()){active->cost_loss=true;return;}
        active->costs[active->cost_count++]={name,begin,end};
    }
    struct Phase {shutdown_probe::Scope shutdown_scope;const char* name;std::uint64_t begin;explicit Phase(const char* value):shutdown_scope(value),name(value),begin(active&&active->id?Tick():0){}~Phase(){if(begin)CostRow(name,begin,Tick());}};
    unsigned attempt=0,channels=0;int status=503;const char* exception="none";
    const SearchModelResidency* resources=nullptr;std::size_t rejection_start=0;
    SearchDiagnostic* previous=nullptr;
    static inline thread_local SearchDiagnostic* active=nullptr;
    static bool Enabled() noexcept {const char* p=std::getenv("MEDIA_SERVER_VERIFY_RECORDING_SEARCH_TRACE");return p&&std::strcmp(p,"1")==0;}
    static void Write(const char* data,std::size_t size) noexcept {
#ifdef RECORDING_SEARCH_TESTING
        if(search_diagnostic_sink_test){search_diagnostic_sink_test(data,size);return;}
#endif
        if(std::fwrite(data,1,size,stderr)!=size||std::fflush(stderr)!=0) {
            // parent가 두 stream을 모두 수집한다. stdout fallback은 불완전 trace만 알리며 raw data를 출력하지 않는다.
            std::fputs("[search-failure-loss]\n",stdout);std::fflush(stdout);
        }
    }
    // R171 방식의 thread-local 요청 scope이며 해당 fixture의 ID·cap 영역은 사용하지 않는다.
    // 잘못된 ID는 무시하며 권한 판정이나 Search 결과를 바꾸지 않는다.
    struct HttpRequest {
        std::array<char,65> client{};unsigned diagnostic_id=0;bool selected=false,sent=false,ended=false;
        std::uint64_t dispatch=0,prepared=0,send_begin=0,send_end=0;int status=0;
        HttpRequest* prior=nullptr;
        explicit HttpRequest(std::string_view value) noexcept;
        ~HttpRequest() noexcept {End();}
        void End() noexcept;
        void Prepared(int code) noexcept {if(dispatch){status=code;prepared=Tick();}}
        void SendBegin() noexcept {if(dispatch)send_begin=Tick();}
        void SendEnd(bool value) noexcept {if(dispatch){sent=value;send_end=Tick();}}
    };
    static inline thread_local HttpRequest* http=nullptr;
    std::array<char,65> client_request_id{};
    explicit SearchDiagnostic(const SearchModelResidency* value=nullptr) noexcept : resources(value),rejection_start(value?value->rejected():0) {
        previous=active;active=this;search_capacity_diagnostic={};
        detail_enabled=Enabled();
        if(detail_enabled){(void)Budget();id=++sequence;entered=Tick();if(http){client_request_id=http->client;http->diagnostic_id=id;}}
        if(Enabled()){static std::atomic<bool> probe{false};if(!probe.exchange(true))
            {constexpr char probe_line[]="[search-failure-probe] {\"version\":1,\"attempts\":3}\n";Write(probe_line,sizeof(probe_line)-1);}}
    }
    static void Stage(const char* stage) noexcept {if(active)active->attempts[active->attempt].stage=stage;}
    static void Reason(const std::string& value) noexcept {
        if(!active)return;
        // 알려진 code만 사용하며 exception.what()·path·query 문자열·인증 자료는 제외한다.
        const char* code="internal-unavailable";
        for(const char* known:{"search-source-changed","search-source-unavailable","search-capacity-exceeded","search-playback-candidate-capacity","search-snapshot-capacity","search-event-evidence-incomplete","search-snapshot-expired","search-cursor-binding-mismatch","search-invalid-cursor","search-invalid-query"})
            if(value==known){code=known;break;}
        active->attempts[active->attempt].reason=code;
    }
    static void Source(std::uint64_t instance,std::uint64_t captured,std::uint64_t current,std::uint64_t current_instance,bool authority,bool rebuild,std::size_t docs,std::size_t refs) noexcept {
        if(!active)return;
        auto& a=active->attempts[active->attempt];a.instance=instance;a.current_instance=current_instance;a.captured=captured;a.current=current;a.authority=authority;a.rebuild=rebuild;a.documents=docs;a.references=refs;
    }
    // 포화 시 생략하며 거짓 0을 만들지 않는다. 단위는 microsecond이므로
    // 그보다 짧게 관측된 구간은 0으로 반올림될 수 있다. 숫자 폭은 10 이하로 제한한다.
    static void CaptureNumber(char* line,std::size_t size,int& n,std::uint64_t value,bool observed,bool time,bool& loss) noexcept {
        if(!observed){n+=std::snprintf(line+n,size-n,"null");return;}
        if(time)value/=1000;
        if(value>UINT32_MAX){loss=true;n+=std::snprintf(line+n,size-n,"null");return;}
        n+=std::snprintf(line+n,size-n,"%u",static_cast<unsigned>(value));
    }
    ~SearchDiagnostic() noexcept {
        active=previous;
        const auto ended=id?Tick():0;
        const int selection=detail_enabled?Budget().Select(id,ended-entered,status,exception):-2;
        // 이 opt-in을 끄면 외부 증명용 overlay가 자기 ID와 예산을 소유한다.
        if(id&&selection!=-1) {
            if(detail_enabled&&http&&http->diagnostic_id==id)http->selected=true;
            // 기존 6144B slot 하나를 Search 5632B와 HTTP 종료 기록 512B가 공유한다.
            char line[5632];int n=std::snprintf(line,sizeof(line),"[search-request-cost] {\"id\":%u,\"clientRequestId\":\"%s\",\"thread\":%u,\"startNs\":%llu,\"endNs\":%llu,\"status\":%d,\"loss\":%s,\"phases\":[",id,client_request_id.data(),latency::local.thread,(unsigned long long)entered,(unsigned long long)ended,status,cost_loss?"true":"false");
            for(unsigned i=0;i<cost_count&&n>0&&n<int(sizeof(line));++i){const auto& c=costs[i];n+=std::snprintf(line+n,sizeof(line)-n,"%s[\"%s\",%llu,%llu]",i?",":"",c.name,(unsigned long long)c.begin,(unsigned long long)c.end);}
            if(n>0&&n<int(sizeof(line)))n+=std::snprintf(line+n,sizeof(line)-n,
                "],\"selection\":%d,\"clock\":\"process-steady-ns\",\"revisions\":[",selection);
            for(unsigned i=0;i<=attempt&&i<attempts.size()&&n>0&&n<int(sizeof(line));++i){const auto& a=attempts[i];
                n+=std::snprintf(line+n,sizeof(line)-n,"%s[%llu,%llu,%llu,%llu,%u,%u]",i?",":"",
                    (unsigned long long)a.instance,(unsigned long long)a.current_instance,(unsigned long long)a.captured,
                    (unsigned long long)a.current,unsigned(a.rebuild),unsigned(a.authority));}
            if(n>0&&n<int(sizeof(line)))n+=std::snprintf(line+n,sizeof(line)-n,
                "],\"captureVersion\":1,\"captureUnit\":\"us\",\"captures\":[");
            bool value_loss=false;
            for(unsigned i=0;i<capture_count&&i<captures.size()&&n>0&&n<int(sizeof(line));++i){const auto& c=captures[i];
                n+=std::snprintf(line+n,sizeof(line)-n,"%s{\"attempt\":%u,\"parent\":%u,\"complete\":%s,\"us\":[",i?",":"",c.attempt,c.parent,c.complete?"true":"false");
                const std::array<std::uint64_t,17> times{{c.end>=c.begin?c.end-c.begin:0,c.catalog_lock[0],c.catalog_lock[1],c.catalog_lock[2],c.catalog_lock[3],
                    c.history_cost[0],c.history_cost[1],c.history_cost[2],c.history_cost[3],c.history_cost[4],c.history_cost[5],c.history_cost[6],c.history_cost[7],c.history_cost[8],c.read_ns,c.outside_ns,c.parse_ns}};
                const std::array<bool,17> seen{{c.begin&&c.end>=c.begin,bool(c.observed&1),bool(c.observed&1),bool(c.observed&2),bool(c.observed&2),
                    bool(c.observed&(1<<8)),bool(c.observed&(1<<9)),bool(c.observed&(1<<10)),bool(c.observed&(1<<11)),bool(c.observed&(1<<12)),bool(c.observed&(1<<13)),bool(c.observed&(1<<14)),bool(c.observed&(1<<15)),bool(c.observed&(1<<16)),bool(c.observed&4),bool(c.observed&8),c.decode_calls!=0}};
                for(unsigned j=0;j<times.size()&&n>0&&n<int(sizeof(line));++j){if(j)n+=std::snprintf(line+n,sizeof(line)-n,",");if(n<int(sizeof(line)))CaptureNumber(line,sizeof(line),n,times[j],seen[j],true,value_loss);}
                if(n>0&&n<int(sizeof(line)))n+=std::snprintf(line+n,sizeof(line)-n,"],\"counts\":[");
                const std::array<std::uint64_t,7> counts{{c.rows,c.cut_rows,c.raw_bytes,c.decode_calls,c.decode_hits,c.shared,c.materialized}};
                for(unsigned j=0;j<counts.size()&&n>0&&n<int(sizeof(line));++j){if(j)n+=std::snprintf(line+n,sizeof(line)-n,",");if(n<int(sizeof(line)))CaptureNumber(line,sizeof(line),n,counts[j],true,false,value_loss);}
                if(n>0&&n<int(sizeof(line)))n+=std::snprintf(line+n,sizeof(line)-n,"]}");
            }
            if(n>0&&n<int(sizeof(line)))n+=std::snprintf(line+n,sizeof(line)-n,"],\"captureLoss\":%s,\"captureValueLoss\":%s}\n",capture_loss?"true":"false",value_loss?"true":"false");
            if(n>0&&n<int(sizeof(line)))Write(line,static_cast<std::size_t>(n));else Write("[search-cost-loss]\n",18);
        }
        if(!Enabled()||status<500)return;
        const auto& c=search_capacity_diagnostic;
        if(std::strcmp(c.condition,"none")) {
            char capacity_line[512];const int count=std::snprintf(capacity_line,sizeof(capacity_line),
                "[search-capacity] {\"stage\":\"%s\",\"condition\":\"%s\",\"maxDocuments\":%zu,\"maxBytes\":%zu,\"documents\":%zu,\"capacity\":%zu,\"index\":%zu,\"before\":%zu,\"addition\":%zu}\n",
                c.stage,c.condition,c.max_documents,c.max_bytes,c.documents,c.capacity,c.index,c.before,c.addition);
            if(count>0&&count<int(sizeof(capacity_line)))Write(capacity_line,static_cast<std::size_t>(count));
        }
        // 요청당 종료 기록 하나에 최대 세 번의 고정 숫자·code 시도를 담으며 2KiB 미만이다.
        char line[2048];int n=std::snprintf(line,sizeof(line),"[search-failure] {\"version\":1,\"status\":%d,\"channels\":%u,\"exception\":\"%s\",\"resourceRejectionsBefore\":%llu,\"resourceRejectionsAfter\":%llu,\"attempts\":[",status,channels,exception,(unsigned long long)rejection_start,(unsigned long long)(resources?resources->rejected():0));
        for(unsigned i=0;i<=attempt&&n>0&&n<int(sizeof(line));++i){const auto& a=attempts[i];n+=std::snprintf(line+n,sizeof(line)-n,
            "%s{\"stage\":\"%s\",\"reason\":\"%s\",\"instance\":%llu,\"currentInstance\":%llu,\"captured\":%llu,\"current\":%llu,\"documents\":%llu,\"references\":%llu,\"rebuild\":%s,\"authority\":%s}",i?",":"",a.stage,a.reason,(unsigned long long)a.instance,(unsigned long long)a.current_instance,(unsigned long long)a.captured,(unsigned long long)a.current,(unsigned long long)a.documents,(unsigned long long)a.references,a.rebuild?"true":"false",a.authority?"true":"false");}
        if(n>0&&n<int(sizeof(line))&&detail_enabled) {
            char extension[545];EncodeAttribution(extension);
            n+=std::snprintf(line+n,sizeof(line)-n,
                "],\"diag\":{\"v\":1,\"id\":%u,\"loss\":%s,\"data\":\"%s\"}}\n",
                id,attribution.loss?"true":"false",extension);
            if(n>0&&n<int(sizeof(line)))Write(line,static_cast<std::size_t>(n));else Write("[search-failure-loss]\n",sizeof("[search-failure-loss]\n")-1);
        } else if(n>0&&n+4<int(sizeof(line))){std::memcpy(line+n,"]}\n",3);n+=3;Write(line,static_cast<std::size_t>(n));}
        else {constexpr char loss[]="[search-failure-loss]\n";Write(loss,sizeof(loss)-1);}
    }
};
inline SearchDiagnostic::HttpRequest::HttpRequest(std::string_view value) noexcept:prior(http) {
    if(Enabled()&&!value.empty()&&value.size()<=64){
        bool valid=true;
        for(char c:value)if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='-'))valid=false;
        if(valid){std::memcpy(client.data(),value.data(),value.size());dispatch=Tick();}
    }
    http=this;
}
inline void SearchDiagnostic::HttpRequest::End() noexcept {
    if(ended)return;ended=true;http=prior;
    if(!dispatch||!selected||!diagnostic_id)return;
    char line[512];const int n=std::snprintf(line,sizeof(line),
        "[search-http-cost] {\"id\":%u,\"clientRequestId\":\"%s\",\"clock\":\"process-steady-ns\",\"dispatch\":%llu,\"prepared\":%llu,\"sendBegin\":%llu,\"sendEnd\":%llu,\"status\":%d,\"sent\":%s}\n",
        diagnostic_id,client.data(),(unsigned long long)dispatch,(unsigned long long)prepared,
        (unsigned long long)send_begin,(unsigned long long)send_end,status,sent?"true":"false");
    if(n>0&&n<int(sizeof(line)))Write(line,static_cast<std::size_t>(n));
    else Write("[search-cost-loss]\n",18);
}
} // namespace recording
