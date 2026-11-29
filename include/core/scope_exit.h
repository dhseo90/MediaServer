#pragma once
// 파일 용도: C++17에서 준비 중인 자원의 반환 책임을 스택에 보관한다.
#include <utility>

namespace core {
template <typename F>
class ScopeExit {
public:
    explicit ScopeExit(F action) : action_(std::move(action)) {}
    ScopeExit(const ScopeExit&) = delete;
    ScopeExit& operator=(const ScopeExit&) = delete;
    ~ScopeExit() { if (active_) action_(); }
    void Release() noexcept { active_ = false; }

private:
    F action_;
    bool active_{true};
};
}  // namespace core
