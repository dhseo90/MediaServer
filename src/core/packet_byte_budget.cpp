#include "core/packet_byte_budget.h"
#include <mutex>
// 파일 용도: 패킷 바이트 예산의 예약·이전·반환을 구현한다.
namespace core {
namespace detail {
struct PacketByteBudgetState {
    std::mutex mutex;
    PacketByteBudget::Snapshot counters;
    PacketByteBudgetState(std::uint64_t cap, std::uint64_t generation)
        : counters{cap, generation, 0, 0, 0, 0, 0, true, true} {}
};
} // namespace detail
using Status = PacketAdmissionStatus;

PacketByteBudget::PacketByteBudget(std::uint64_t cap, std::uint64_t generation)
    : state_(std::make_shared<detail::PacketByteBudgetState>(cap, generation)) {}
PacketByteBudget::~PacketByteBudget() { Close(); }

PacketByteBudget::Snapshot PacketByteBudget::Inspect() const noexcept {
    std::lock_guard<std::mutex> lock(state_->mutex);
    return state_->counters;
}
PacketByteBudget::Snapshot PacketByteBudget::Close() noexcept {
    std::lock_guard<std::mutex> lock(state_->mutex);
    state_->counters.accepting = false;
    return state_->counters;
}
Status PacketByteBudget::Reserve(const std::shared_ptr<detail::PacketByteBudgetState>& state,
                               std::uint64_t bytes, Reservation& out) noexcept {
    if (out.active()) return Status::InvalidState;
    std::lock_guard<std::mutex> lock(state->mutex);
    auto& c = state->counters;
    if (!c.valid) return Status::InvariantViolation;
    if (!c.accepting) return Status::Closed;
    if (c.used > c.cap || bytes > c.cap - c.used) return Status::CapExceeded;
    if (c.live == std::numeric_limits<std::uint64_t>::max()) return Status::ArithmeticOverflow;
    // out은 비활성 ticket이다. shared_ptr 복사만 하므로 여기서 payload 할당은 일어나지 않는다.
    out.state_ = state;
    out.bytes_ = bytes;
    out.phase_ = Reservation::Phase::Reserved;
    c.used += bytes;
    c.reserved += bytes;
    ++c.live;
    if (c.used > c.peak) c.peak = c.used;
    return Status::Ok;
}
Status PacketByteBudget::TryReserve(std::uint64_t bytes, Reservation& out) noexcept {
    return Reserve(state_, bytes, out);
}
Status PacketByteBudget::Commit(Reservation& reservation, std::uint64_t capacity) noexcept {
    if (reservation.state_ != state_) return Status::ForeignOwner;
    return reservation.Commit(capacity);
}
Status PacketByteBudget::Release(Reservation& reservation) noexcept {
    if (reservation.state_ != state_) return Status::ForeignOwner;
    return reservation.Release();
}
bool PacketByteBudget::Reservation::active() const noexcept {
    return phase_ == Phase::Reserved || phase_ == Phase::Committed;
}
PacketByteBudget::Reservation::Reservation(Reservation&& other) noexcept
    : state_(std::move(other.state_)), bytes_(std::exchange(other.bytes_, 0)),
      phase_(std::exchange(other.phase_, Phase::Empty)) {}
PacketByteBudget::Reservation& PacketByteBudget::Reservation::operator=(Reservation&& other) noexcept {
    if (this != &other) {
        Release();
        state_ = std::move(other.state_);
        bytes_ = std::exchange(other.bytes_, 0);
        phase_ = std::exchange(other.phase_, Phase::Empty);
    }
    return *this;
}
PacketByteBudget::Reservation::~Reservation() { Release(); }
Status PacketByteBudget::Reservation::Commit(std::uint64_t capacity) noexcept {
    if (!state_ || phase_ != Phase::Reserved) return Status::InvalidState;
    std::lock_guard<std::mutex> lock(state_->mutex);
    auto& c = state_->counters;
    if (!c.valid) return Status::InvariantViolation;
    if (!c.accepting) return Status::Closed;
    if (capacity > bytes_) return Status::CapacityMismatch;
    if (c.reserved < bytes_ || c.used < bytes_ || c.live == 0) {
        c.valid = false;
        return Status::InvariantViolation;
    }
    c.reserved -= bytes_;
    c.used -= bytes_ - capacity;
    c.committed += capacity;
    bytes_ = capacity;
    phase_ = Phase::Committed;
    return Status::Ok;
}
Status PacketByteBudget::Reservation::Rollback() noexcept {
    if (phase_ != Phase::Reserved) return Status::InvalidState;
    return Release();
}
Status PacketByteBudget::Reservation::Release() noexcept {
    if (!state_ || !active()) return Status::InvalidState;
    std::lock_guard<std::mutex> lock(state_->mutex);
    auto& c = state_->counters;
    auto& current = phase_ == Phase::Reserved ? c.reserved : c.committed;
    if (!c.valid || current < bytes_ || c.used < bytes_ || c.live == 0) {
        c.valid = false;
        return Status::InvariantViolation;
    }
    current -= bytes_;
    c.used -= bytes_;
    --c.live;
    bytes_ = 0;
    phase_ = Phase::Released;
    return Status::Ok;
}
} // namespace core
