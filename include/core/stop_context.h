// 파일 용도: 공유 스트림 배수와 녹화 정지가 사용하는 취소·기한의 수명을 정의한다.
#pragma once
#include <atomic>
#include <chrono>
#include <cstdint>
#include <memory>

namespace recording {
struct StopContext {
    using Clock = std::chrono::steady_clock;
    const Clock::time_point deadline;
    const std::uint64_t id;
    mutable std::atomic<bool> cancel_before_accept{false};
    explicit StopContext(Clock::time_point end) : deadline(end), id(Next()) {}
    bool Expired() const { return Clock::now() >= deadline; }
    bool CancelBeforeAccept() const { return cancel_before_accept.load() || Expired(); }
    static std::shared_ptr<const StopContext> Grace() {
        return std::make_shared<const StopContext>(Clock::now() + std::chrono::seconds(5));
    }
private:
    static std::uint64_t Next() { static std::atomic<std::uint64_t> next{0}; return ++next; }
};
} // namespace recording
