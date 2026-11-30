// 파일 용도: 검증 opt-in의 실제 공통 owner를 고정 크기로 관측한다. 저장/권한/예산을 변경하지 않는다.
#pragma once
#include "recording/recording_scratch_reservation.h"
#include <chrono>
#include "recording/recording_memory_diagnostic_output.h"
#include <cstdio>
#include <cstring>
#include <unistd.h>
namespace recording {
// 제품이 바쁜 동안 놓친 시각은 소급 측정하지 않고 단조 시계의 다음 슬롯으로 이동한다.
class RecordingTraceSchedule {
public:
    using Clock = std::chrono::steady_clock;
    static constexpr auto period = std::chrono::seconds(5);

    explicit RecordingTraceSchedule(Clock::time_point origin) : next_(origin + period) {}
    Clock::time_point next() const { return next_; }

    // 늦게 수집해도 바로 다음 표본을 연속 발행하지 않는다. 정상 슬롯의 위상은 유지한다.
    Clock::duration::rep advance(Clock::time_point sampled) {
        const auto steps = (sampled - next_) / period + 1;
        next_ += steps * period;
        constexpr auto jitter = std::chrono::milliseconds(250);
        if (next_ - sampled < period - jitter) {
            next_ += period;
            return steps;
        }
        return steps - 1;
    }
private:
    Clock::time_point next_;
};

class RecordingResourceTrace {
    using Clock = RecordingTraceSchedule::Clock;
public:
    using Sink=bool(*)(const char*,std::size_t);
    explicit RecordingResourceTrace(const char* setting=std::getenv("MEDIA_SERVER_VERIFY_RECORDING_RESOURCE_TRACE"),Sink sink=nullptr)
        :enabled_(setting&&std::strcmp(setting,"1")==0),valid_(!setting||!*setting||!std::strcmp(setting,"0")||enabled_),sink_(sink?sink:Write){}
    bool Bind(const std::shared_ptr<SearchModelResidency>& memory,const std::shared_ptr<RecordingScratchResidency>& scratch){
        if(!valid_)return false;
        if(!enabled_)return true;
        if(!memory||!scratch||scratch->memory()!=memory||memory_)return valid_=false;
        memory_=memory;scratch_=scratch;
        schedule_=RecordingTraceSchedule(Clock::now());
        return Emit("opened");
    }
    Clock::time_point NextSample() const {
        return enabled_ ? schedule_.next() : Clock::time_point::max();
    }
    bool Due() const {return Clock::now() >= NextSample();}
    bool Poll() {
        if (!valid_ || !Due()) return valid_;
        const auto skipped = schedule_.advance(Clock::now());
        if (skipped) std::fprintf(stderr, "[recording-resource-schedule] skipped=%lld\n",
                                  static_cast<long long>(skipped));
        return Emit("sample");
    }
    bool Emit(const char* phase){
        if(!enabled_)return valid_;
        if(!valid_||!memory_||!scratch_||sequence_>=1600)return valid_=false;
        const auto usage=scratch_->usage(),peak=scratch_->peak(),limits=scratch_->limits();
        const auto retention=scratch_->retention();
        const auto now=Clock::now();char line[2048];
        const int n=std::snprintf(line,sizeof(line),
            "[recording-resource] {\"pid\":%d,\"seq\":%llu,\"phase\":\"%s\",\"elapsedMs\":%llu,\"ram\":%llu,\"ramPeak\":%llu,\"ramLimit\":%llu,\"ramRejected\":%llu,\"scratchDisk\":%llu,\"scratchDiskPeak\":%llu,\"scratchDiskLimit\":%llu,\"scratchFd\":%llu,\"scratchFdPeak\":%llu,\"scratchFdLimit\":%llu,\"scratchRam\":%llu,\"preservedDisk\":%llu,\"preservedFd\":%llu,\"readerCleanupHealthy\":%s,\"retentionActive\":%llu,\"retentionPeak\":%llu,\"retentionBudget\":%llu,\"retentionPeakBudget\":%llu,\"retentionDeferred\":%llu,\"retentionRejected\":%llu,\"retentionStarved\":%llu,\"retentionWaitMs\":%llu}\n",
            static_cast<int>(getpid()),static_cast<unsigned long long>(sequence_),phase,
            static_cast<unsigned long long>(std::chrono::duration_cast<std::chrono::milliseconds>(now-start_).count()),
            U(memory_->used()),U(memory_->peak()),U(memory_->limit()),U(memory_->rejected()),
            U(usage.disk_bytes),U(peak.disk_bytes),U(limits.disk_bytes),U(usage.file_descriptors),U(peak.file_descriptors),U(limits.file_descriptors),
            U(usage.ram_bytes),U(scratch_->preserved_disk_bytes()),U(scratch_->preserved_fds()),scratch_->ReaderCleanupHealthy()?"true":"false",
            U(retention.active),U(retention.peak),U(retention.bytes),U(retention.peak_bytes),U(retention.deferred),U(retention.rejected),U(retention.starved),U(retention.wait_ms));
        if(n<=0||n>=static_cast<int>(sizeof(line))||!sink_(line,static_cast<std::size_t>(n)))return valid_=false;
        if(!memory_diagnostic::Emit(*memory_,phase,sink_,compact_?&event_cursor_:nullptr))return valid_=false;
        ++sequence_;return true;
    }
    ~RecordingResourceTrace(){if(enabled_&&memory_)(void)Emit("after-storage-destruction");}
    RecordingResourceTrace(const RecordingResourceTrace&)=delete;
    RecordingResourceTrace& operator=(const RecordingResourceTrace&)=delete;
private:
    static unsigned long long U(std::uint64_t n){return static_cast<unsigned long long>(n);}
    static bool Write(const char* p,std::size_t n){return std::fwrite(p,1,n,stderr)==n&&std::fflush(stderr)==0;}
    const bool compact_=[] {const char* p=std::getenv("MEDIA_SERVER_VERIFY_MEMORY_COMPACT");return p&&std::strcmp(p,"1")==0;}();
    memory_diagnostic::EventCursor event_cursor_;
    bool enabled_,valid_;Sink sink_;std::uint64_t sequence_{0};
    Clock::time_point start_{Clock::now()};
    RecordingTraceSchedule schedule_{start_};
    // Observer는 owner 카운터 객체만 유지하며 Catalog·reader·value를 참조하지 않는다.
    std::shared_ptr<SearchModelResidency> memory_;std::shared_ptr<RecordingScratchResidency> scratch_;
};
}
