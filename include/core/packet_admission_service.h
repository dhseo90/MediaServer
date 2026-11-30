// 파일 용도: 서비스 구성의 수명과 단일 Packet capacity 예산을 결속한다.
// 운영 수치/손실 정책은 여기서 선택하지 않는다. 기본 구성은 비활성이다.
#pragma once

#include <atomic>
#include <memory>
#include <optional>
#include <stdexcept>

#include "core/packet_admission_options.h"
#include "media_types.h"

namespace core {

class PacketAdmissionService final {
public:
    explicit PacketAdmissionService(const PacketAdmissionOptions& options = {})
        : validation_vp01_(options.validation_vp01),
          telemetry_(validation_vp01_ ? std::make_shared<AllocationTelemetry>() : nullptr),
          fallback_metrics_(telemetry_ ? telemetry_->Owner("unattributed") : nullptr), budget_(options.global_capacity_bytes
                      ? std::make_shared<PacketByteBudget>(*options.global_capacity_bytes, options.generation)
                      : nullptr) {
        if (validation_vp01_ && options.global_capacity_bytes != std::optional<std::uint64_t>(33554432))
            throw std::invalid_argument("VP01 requires exactly 33554432 bytes");
    }
    PacketAdmissionService(const PacketAdmissionService&) = delete;
    PacketAdmissionService& operator=(const PacketAdmissionService&) = delete;
    ~PacketAdmissionService() = default;

    bool enabled() const noexcept { return bool(budget_); }
    bool validation_vp01() const noexcept { return validation_vp01_; }
    void CheckOpen() const {
        if (closed_.load()) throw PacketAdmissionError(PacketAdmissionStatus::Closed);
    }
    media::PacketAllocation Allocation() const noexcept {
        // 핸들 취득은 allocation이 아니다. Close 상태의 allocator는 reserve에서 거부한다.
        if (!budget_) return {};
        auto allocator = media::PacketAllocator<unsigned char>(*budget_,fallback_metrics_);
        return {allocator, allocator, budget_, validation_vp01_,telemetry_}; // payload/container 동일 State: 중복 domain 예약 없음.
    }
    std::optional<PacketByteBudget::Snapshot> Inspect() const noexcept {
        if (!budget_) return std::nullopt;
        return budget_->Inspect();
    }
    std::optional<PacketByteBudget::Snapshot> Close() noexcept {
        closed_.store(true);
        if (!budget_) return std::nullopt;
        return budget_->Close(); // 살아 있는 저장소를 강제로 환불하지 않는다.
    }

private:
    const bool validation_vp01_;
    const std::shared_ptr<AllocationTelemetry> telemetry_;
    const std::shared_ptr<AllocationMetrics> fallback_metrics_;
    const std::shared_ptr<PacketByteBudget> budget_;
    std::atomic<bool> closed_{false};
};

} // namespace core
