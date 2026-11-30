// 파일 용도: Catalog 상태 조회가 일반 작업 사이에서 잠금을 얻을 기회를 보존한다.
#pragma once

#include <atomic>
#include <mutex>

namespace recording {
class RecordingStatusMutex final : public std::mutex {
public:
    class ReadTurn {
    public:
        explicit ReadTurn(RecordingStatusMutex& mutex)
            : mutex_(mutex), turn_(mutex.turn_, std::defer_lock) {}

        void Reserve() {
            if (turn_.owns_lock()) return;
            turn_.lock();
            mutex_.waiting_.store(true, std::memory_order_release);
        }

        void Release() noexcept {
            if (!turn_.owns_lock()) return;
            mutex_.waiting_.store(false, std::memory_order_release);
            turn_.unlock();
        }

        ~ReadTurn() { Release(); }

    private:
        RecordingStatusMutex& mutex_;
        std::unique_lock<std::mutex> turn_;
    };

    // 이미 Catalog를 소유한 작업은 계속한다. 신규 진입자만 조회의 획득 시점까지 기다린다.
    void AwaitReadTurn() {
        if (waiting_.load(std::memory_order_acquire)) {
            std::lock_guard<std::mutex> wait(turn_);
        }
    }

private:
    std::mutex turn_;
    std::atomic<bool> waiting_{false};
};
} // namespace recording
