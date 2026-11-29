#pragma once
// 파일 용도: VP01만 사용하는 실제 allocator 관측. Budget 상태/수락 판정은 수정하지 않는다.
#include <algorithm>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <vector>
namespace core {
struct AllocationMetrics {
    struct Snapshot {
        std::uint64_t used{},reserved{},committed{},peak{},peak_reserved{},peak_committed{},live{},rejected{},allocations{},released{};
        std::uint64_t payload{},containers{},peak_payload{},peak_containers{};
        bool valid{true};
    };
    explicit AllocationMetrics(std::string label):name(std::move(label)){}
    const std::string name;
    Snapshot Inspect() const {std::lock_guard lock(mu);return state;}
    void Reserve(std::uint64_t n) noexcept {
        std::lock_guard lock(mu);state.reserved+=n;state.used+=n;
        state.peak=std::max(state.peak,state.used);state.peak_reserved=std::max(state.peak_reserved,state.reserved);
    }
    void Commit(std::uint64_t n,bool payload) noexcept {
        std::lock_guard lock(mu);if(state.reserved<n){state.valid=false;return;}
        state.reserved-=n;state.committed+=n;++state.live;++state.allocations;
        state.peak_committed=std::max(state.peak_committed,state.committed);
        auto& domain=payload?state.payload:state.containers;domain+=n;
        state.peak_payload=std::max(state.peak_payload,state.payload);state.peak_containers=std::max(state.peak_containers,state.containers);
    }
    void Rollback(std::uint64_t n) noexcept {
        std::lock_guard lock(mu);if(state.used<n||state.reserved<n){state.valid=false;return;}
        state.used-=n;state.reserved-=n;
    }
    void Release(std::uint64_t n,bool payload) noexcept {
        std::lock_guard lock(mu);auto& domain=payload?state.payload:state.containers;
        if(state.used<n||state.committed<n||domain<n||!state.live){state.valid=false;return;}
        state.used-=n;state.committed-=n;domain-=n;--state.live;++state.released;
    }
    void Reject() noexcept {std::lock_guard lock(mu);++state.rejected;}
private:
    mutable std::mutex mu;Snapshot state;
};
class AllocationTelemetry {
public:
    std::shared_ptr<AllocationMetrics> Owner(const std::string& name) {
        auto owner=std::make_shared<AllocationMetrics>(name);std::lock_guard lock(mu);owners.push_back(owner);return owner;
    }
    std::vector<std::shared_ptr<AllocationMetrics>> Owners() const {std::lock_guard lock(mu);return owners;}
private:
    mutable std::mutex mu;std::vector<std::shared_ptr<AllocationMetrics>> owners;
};
inline thread_local std::shared_ptr<AllocationMetrics> current_allocation_metrics;
class AllocationScope {
public:
    explicit AllocationScope(std::shared_ptr<AllocationMetrics> owner):previous_(current_allocation_metrics) {
        if(owner)current_allocation_metrics=std::move(owner);
    }
    ~AllocationScope(){current_allocation_metrics=std::move(previous_);}
private:std::shared_ptr<AllocationMetrics> previous_;
};
}
