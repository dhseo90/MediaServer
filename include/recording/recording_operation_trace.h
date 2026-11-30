// 파일 용도: 녹화 작업·Visual 게시/검색의 진단 구간과 보유자 수명을 결속한다.
#pragma once
#include "recording/recording_latency_trace.h"

namespace recording::latency {
struct WorkScope {Work previous;explicit WorkScope(Work work):previous(holder_work){holder_work=work;}~WorkScope(){holder_work=previous;}};

class VisualPhase {
    inline static std::atomic<unsigned> sequence_{0},lines_{0};
    inline static std::atomic<bool> failed_{false};
    inline static thread_local unsigned current_{0};
    shutdown_probe::Scope shutdown_scope_;
    const char* name_;unsigned id_=0,parent_=0;bool active_=false;std::uint64_t summaryStart_=0;bool summary_=false;
    void Emit(bool end) noexcept {
        const auto n=lines_.fetch_add(1);
        if(n>=4096){if(!failed_.exchange(true))std::fputs("[visual-phase-loss] cap\n",stderr);return;}
        char row[256];const int size=std::snprintf(row,sizeof(row),
            "[visual-phase] {\"id\":%u,\"parent\":%u,\"thread\":%u,\"phase\":\"%s\",\"end\":%s,\"ns\":%llu}\n",
            id_,parent_,local.thread,name_,end?"true":"false",(unsigned long long)Now());
        if(size<=0||size>=int(sizeof(row))||std::fwrite(row,1,std::size_t(size),stderr)!=std::size_t(size)){
            failed_=true;std::fputs("[visual-phase-loss] write\n",stderr);
        }
    }
public:
    static bool Enabled() noexcept {static const bool yes=[] {const char* p=std::getenv("MEDIA_SERVER_VERIFY_VISUAL_LATENCY_TRACE");return p&&std::strcmp(p,"1")==0;}();return yes;}
    explicit VisualPhase(const char* name,bool selected=true,bool detailed=true) noexcept:shutdown_scope_(name,!std::strcmp(name,"index-rebuild")||!std::strcmp(name,"visual-search")||!std::strcmp(name,"image-session-run")||!std::strcmp(name,"text-session-run")),name_(name){
        summary_=selected&&VisualRequestSummary::current;if(summary_)summaryStart_=Now();
        if(!(active_=selected&&detailed&&Enabled()))return;
        id_=++sequence_;parent_=current_;current_=id_;Emit(false);
    }
    void End() noexcept {if(summary_){VisualRequestSummary::Phase(name_,Now()-summaryStart_);summary_=false;}if(active_){Emit(true);current_=parent_;active_=false;}}
    ~VisualPhase(){End();}
    VisualPhase(const VisualPhase&)=delete;VisualPhase& operator=(const VisualPhase&)=delete;
};
} // namespace recording::latency
