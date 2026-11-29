// 파일 용도: 녹화 요청의 승인·거절 횟수와 정제한 요청 ID를 제한된 진단으로 결속한다.
#pragma once
#include "recording/recording_latency_trace.h"
#include <algorithm>
#include <string>
#include <utility>

namespace recording {
class BlockerRequestObservation final {
public:
    static bool Enabled() noexcept {
        static const bool enabled = [] {
            const char* value = std::getenv("MEDIA_SERVER_VERIFY_MULTIFINALIZE_BLOCKERS");
            return value && std::strcmp(value, "1") == 0;
        }();
        return enabled;
    }
    explicit BlockerRequestObservation(std::string id) : id_(std::move(id)) {
        if (id_.size() > 64 || id_.compare(0, 4, "mfb-") != 0 ||
            !std::all_of(id_.begin(), id_.end(), [](unsigned char c) {
                return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
                       (c >= '0' && c <= '9') || c == '-';
            })) id_.clear();
        if (!id_.empty()) begin_ = latency::Now();
    }
    void Authenticated(bool ok) noexcept {
        if (!id_.empty()) auth_ = ok ? "authenticated" : "unauthenticated";
    }
    void Access(bool ok) noexcept {
        if (id_.empty()) return;
        auto& count = ok ? allowed_ : denied_;
        if (count < 65535) ++count;
    }
    void Prepared(int status) const noexcept {
        if(!id_.empty()) {
            static std::atomic<unsigned> smoke_rows{0};const auto n=smoke_rows.fetch_add(1);
            if(n<128)std::fprintf(stderr,"[blocker-http] {\"id\":\"%s\",\"status\":%d,\"auth\":\"%s\",\"allowed\":%u,\"denied\":%u,\"thread\":%u,\"beginNs\":%llu,\"endNs\":%llu}\n",
                id_.c_str(),status,auth_,allowed_,denied_,recording::latency::local.thread,
                (unsigned long long)begin_,(unsigned long long)recording::latency::Now());
            else if(n==128)std::fputs("[blocker-http-loss] cap\n",stderr);
        }
    }
private:
    std::string id_;
    const char* auth_ = "not-evaluated";
    std::uint64_t begin_ = 0;
    unsigned allowed_ = 0, denied_ = 0;
};
} // namespace recording
