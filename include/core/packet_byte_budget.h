// 파일 용도: 명시적 payload capacity 예산. 배포 기본값/초과 처리/실제 Packet 경로는 활성화하지 않는다.
#pragma once

#include <cstddef>
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
#include <ms_native_memory.h>
#endif
#include <cstdint>
#include <limits>
#include <memory>
#include <new>
#include <type_traits>
#include <utility>
#include "core/packet_allocation_metrics.h"

namespace core {
namespace detail { struct PacketByteBudgetState; }
template<class T, bool CopyOwner = false> class PacketBudgetAllocator;

enum class PacketAdmissionStatus {
    Ok, CapExceeded, Closed, InvalidState, ForeignOwner, CapacityMismatch,
    ArithmeticOverflow, InvariantViolation, StorageUnavailable, MediaFlowFailed
};

// 통합 SDK에서는 서비스 제어 thread가 실제 저장소 실패를 회수한다.
inline constexpr bool NativeStorageAdmission() noexcept {
#ifdef MEDIA_SERVER_NATIVE_MEMORY
    return true;
#else
    return false;
#endif
}

class PacketAdmissionError : public std::bad_alloc {
public:
    explicit PacketAdmissionError(PacketAdmissionStatus status) noexcept : status_(status) {}
    PacketAdmissionStatus status() const noexcept { return status_; }
    const char* what() const noexcept override { return "packet byte admission rejected"; }
private:
    PacketAdmissionStatus status_;
};

class PacketByteBudget {
public:
    struct Snapshot {
        std::uint64_t cap{}, generation{}, used{}, reserved{}, committed{}, live{}, peak{};
        bool accepting{}, valid{};
        bool drained() const noexcept { return valid && !accepting && used == 0 && live == 0; }
    };

    // 단일 소유 ticket. 다른 thread로 이동할 수 있지만 같은 ticket의 동시 접근은 금지한다.
    // Raw reservation 사용자는 실제 storage를 먼저 해제해야 한다. Allocator는 이를 강제한다.
    class Reservation {
    public:
        Reservation() noexcept = default;
        Reservation(const Reservation&) = delete;
        Reservation& operator=(const Reservation&) = delete;
        Reservation(Reservation&& other) noexcept;
        Reservation& operator=(Reservation&& other) noexcept;
        ~Reservation();
        PacketAdmissionStatus Commit(std::uint64_t capacity) noexcept;
        PacketAdmissionStatus Rollback() noexcept;
        PacketAdmissionStatus Release() noexcept;
        std::uint64_t bytes() const noexcept { return bytes_; }
        bool active() const noexcept;
    private:
        friend class PacketByteBudget;
        enum class Phase { Empty, Reserved, Committed, Released };
        std::shared_ptr<detail::PacketByteBudgetState> state_;
        std::uint64_t bytes_{};
        Phase phase_{Phase::Empty};
    };

    // cap/generation은 호출자가 지정한다. 0 cap은 양수 할당을 거부한다.
    PacketByteBudget(std::uint64_t cap, std::uint64_t generation);
    PacketByteBudget(const PacketByteBudget&) = delete;
    PacketByteBudget& operator=(const PacketByteBudget&) = delete;
    ~PacketByteBudget();
    PacketAdmissionStatus TryReserve(std::uint64_t bytes, Reservation& out) noexcept;
    PacketAdmissionStatus Commit(Reservation& reservation, std::uint64_t capacity) noexcept;
    PacketAdmissionStatus Release(Reservation& reservation) noexcept;
    Snapshot Inspect() const noexcept;
    // 새 reserve/commit 차단. 미반환 ticket을 보고하며 강제 환불하지 않는다.
    // Close 후 기존 storage/token은 원래 generation에만 반환된다.
    Snapshot Close() noexcept;
private:
    template<class T, bool CopyOwner> friend class PacketBudgetAllocator;
    static PacketAdmissionStatus Reserve(const std::shared_ptr<detail::PacketByteBudgetState>& state,
                                         std::uint64_t bytes, Reservation& out) noexcept;
    std::shared_ptr<detail::PacketByteBudgetState> state_;
};

// std::vector 등의 실제 allocate(n) 전에 n*sizeof(T)를 예약한다. vector.size()는 무관하다.
// 깊은 복사는 별도 할당/예약, shared_ptr로 공유한 동일 vector는 마지막 참조까지 한 번만 계상한다.
// 이 allocator에 연결한 container block/map은 n*sizeof(T)에 포함된다.
// header/padding, allocator 내부 overhead, 미연결 container 및 SDK 메모리는 예산 밖이다.
// 기본 구성은 비활성이다. CopyOwner=true는 Packet 복사 대입에도 원본의 예산을 이전한다.
// 단순 core 사용자의 기존 destination-owner 복사 대입 계약은 기본 false로 유지한다.
template<class T, bool CopyOwner>
class PacketBudgetAllocator {
    template<class U, bool OtherCopyOwner> friend class PacketBudgetAllocator;
    struct Header { PacketByteBudget::Reservation reservation; std::shared_ptr<AllocationMetrics> metrics; };
    static constexpr std::size_t alignment = alignof(T) > alignof(Header) ? alignof(T) : alignof(Header);
    static constexpr std::size_t offset = (sizeof(Header) + alignof(T) - 1) / alignof(T) * alignof(T);
public:
    using value_type = T;
    using propagate_on_container_move_assignment = std::true_type;
    using propagate_on_container_swap = std::true_type;
    using propagate_on_container_copy_assignment = std::integral_constant<bool, CopyOwner>;
    template<class U> struct rebind { using other = PacketBudgetAllocator<U, CopyOwner>; };
    using is_always_equal = std::false_type;
    // 빈 구성은 기존 std::allocator 경로다. 배포 cap이나 Admission을 켜지 않는다.
    PacketBudgetAllocator() noexcept = default;
    bool enabled() const noexcept { return bool(state_); }
    explicit PacketBudgetAllocator(PacketByteBudget& owner, std::shared_ptr<AllocationMetrics> metrics = {}) noexcept
        : state_(owner.state_), metrics_(std::move(metrics)) {}
    PacketBudgetAllocator WithMetrics(std::shared_ptr<AllocationMetrics> metrics) const noexcept {
        auto copy=*this;copy.metrics_=std::move(metrics);return copy;
    }
    // Allocator 이동도 복사로 처리한다. 이동된 원본 vector도 같은 allocator로 재사용 가능하다.
    PacketBudgetAllocator(const PacketBudgetAllocator&) noexcept = default;
    PacketBudgetAllocator& operator=(const PacketBudgetAllocator&) noexcept = default;
    template<class U>
    PacketBudgetAllocator(const PacketBudgetAllocator<U, CopyOwner>& other) noexcept : state_(other.state_), metrics_(other.metrics_) {}

    std::size_t max_size() const noexcept {
        if (!state_) return std::allocator_traits<std::allocator<T>>::max_size(std::allocator<T>{});
        constexpr auto sizeLimit = (std::numeric_limits<std::size_t>::max() - offset) / sizeof(T);
        constexpr auto byteLimit = std::numeric_limits<std::uint64_t>::max() / sizeof(T);
        return sizeLimit < byteLimit ? sizeLimit : static_cast<std::size_t>(byteLimit);
    }
    T* allocate(std::size_t n) { return Allocate(n, 0); }
    void deallocate(T* pointer, std::size_t n) noexcept { Deallocate(pointer, n, 0); }

    // 디코더용 zero padding은 실제 backing에 포함한다. AU의 논리 바이트는 그대로다.
    T* AllocatePaddedBytes(std::size_t n, std::size_t padding) {
        static_assert(std::is_same_v<T, unsigned char>);
        return Allocate(n, padding);
    }
    void FreePaddedBytes(T* pointer, std::size_t n, std::size_t padding) noexcept {
        static_assert(std::is_same_v<T, unsigned char>);
        Deallocate(pointer, n, padding);
    }

private:
    T* Allocate(std::size_t n, std::size_t tail) {
        if (n > max_size() || tail > max_size() - n)
            throw PacketAdmissionError(PacketAdmissionStatus::ArithmeticOverflow);
        const auto physical_count = n + tail;
        if (!state_) {
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
            void* storage = ms_native_alloc_v1(physical_count * sizeof(T), alignof(T));
            if (!storage) throw PacketAdmissionError(PacketAdmissionStatus::StorageUnavailable);
            return static_cast<T*>(storage);
#else
            return std::allocator<T>{}.allocate(physical_count);
#endif
        }
        const auto physical_bytes = physical_count * sizeof(T);
        const auto bytes = n * sizeof(T);
        PacketByteBudget::Reservation reservation;
        auto metrics = current_allocation_metrics ? current_allocation_metrics : metrics_;
        auto status = PacketByteBudget::Reserve(state_, bytes, reservation);
        if (status != PacketAdmissionStatus::Ok) { if(metrics)metrics->Reject(); throw PacketAdmissionError(status); }
        if(metrics)metrics->Reserve(bytes);
        // 실제 allocator 호출 중 Budget/관측 mutex를 보유하지 않는다.
        void* storage=nullptr;
        try {
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
            storage = ms_native_alloc_v1(offset + physical_bytes, alignment);
            if (!storage) throw PacketAdmissionError(PacketAdmissionStatus::StorageUnavailable);
#else
            storage = ::operator new(offset + physical_bytes, std::align_val_t(alignment));
#endif
        }
        catch (...) { reservation.Rollback();if(metrics)metrics->Rollback(bytes);throw; }
        status = reservation.Commit(bytes);
        if (status != PacketAdmissionStatus::Ok) {
            FreeStorage(storage);
            reservation.Rollback();if(metrics)metrics->Rollback(bytes);
            throw PacketAdmissionError(status);
        }
        if(metrics)metrics->Commit(bytes,std::is_same_v<T,unsigned char>);
        ::new (storage) Header{std::move(reservation),std::move(metrics)};
        return reinterpret_cast<T*>(static_cast<unsigned char*>(storage) + offset);
    }
    void Deallocate(T* pointer, std::size_t n, [[maybe_unused]] std::size_t tail) noexcept {
        // libc++는 빈 vector의 allocator 교체에서도 nullptr/0을 반환할 수 있다.
        if (!pointer) return;
        if (!state_) {
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
            (void)n;
            ms_native_free_v1(pointer);
#else
            std::allocator<T>{}.deallocate(pointer, n + tail);
#endif
            return;
        }
        // 표준 allocator 계약: 같은/equal allocator에서 받은 live pointer를 정확히 한 번 반환.
        // 해제된 raw pointer 재사용은 지원하지 않는다. Ticket 중복 Release는 별도로 거부한다.
        auto* storage = reinterpret_cast<unsigned char*>(pointer) - offset;
        auto* header = reinterpret_cast<Header*>(storage);
        auto reservation = std::move(header->reservation);
        auto metrics=std::move(header->metrics);const auto bytes=reservation.bytes();
        header->~Header();
        FreeStorage(storage);
        // storage 반환 → Budget 반환 → 관측 반환. 이동 시 Header의 실제 origin을 유지한다.
        reservation.Release();if(metrics)metrics->Release(bytes,std::is_same_v<T,unsigned char>);
    }
public:
    template<class U> bool operator==(const PacketBudgetAllocator<U, CopyOwner>& other) const noexcept {
        return state_ == other.state_;
    }
    template<class U> bool operator!=(const PacketBudgetAllocator<U, CopyOwner>& other) const noexcept {
        return !(*this == other);
    }
private:
    static void FreeStorage(void* storage) noexcept {
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
        ms_native_free_v1(storage);
#else
        ::operator delete(storage, std::align_val_t(alignment));
#endif
    }
    std::shared_ptr<detail::PacketByteBudgetState> state_;
    std::shared_ptr<AllocationMetrics> metrics_;
};
} // namespace core
