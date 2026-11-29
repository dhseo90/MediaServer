// 파일 용도: 제품과 비공개 SDK 모두 동일한 공유 라이브러리 인스턴스에 링크한다.
#include "ms_native_memory.h"
#include <algorithm>
#include <atomic>
#include <array>
#include <chrono>
#include <cerrno>
#include <condition_variable>
#include <mutex>
#include <cstddef>
#include <cstdlib>
#include <cstring>
#include <dlfcn.h>
#include <limits>
#include <limits.h>
#include <new>
#include <sys/mman.h>
#include <unistd.h>

namespace {
static_assert(MS_NATIVE_EXTERNAL_BYTES > 0 && MS_NATIVE_EXTERNAL_BYTES < (uint64_t{8} << 30));
constexpr uint64_t limit = (uint64_t{8} << 30) - MS_NATIVE_EXTERNAL_BYTES;
std::atomic<uint64_t> used{0};
std::atomic<bool> backing_release_failed{false};
struct RemoteRetirement {
    std::mutex mutex;
    std::condition_variable changed;
    uint64_t active{0};
    bool unconfirmed{false};
};

RemoteRetirement& remote_retirement() {
    // 종료 실패 후에도 SDK 작업이 보고할 수 있다. 이를 위해 동기화 객체는
    // 관리 대상 힙을 할당하지 않고 정적 객체 소멸까지 유지한다.
    alignas(RemoteRetirement) static unsigned char storage[sizeof(RemoteRetirement)];
    static auto* const state = ::new (storage) RemoteRetirement;
    return *state;
}
struct Slab;
struct Header {
    void* start;
    size_t bytes;
    size_t charge;
    Slab* slab;
};

size_t system_page_size() noexcept {
    static const size_t page = []() -> size_t {
        const long value = sysconf(_SC_PAGESIZE);
        return value > 0 ? static_cast<size_t>(value) : 0;
    }();
    return page;
}

bool page_extent(size_t bytes, size_t prefix, size_t page, size_t& extent) noexcept {
    const auto maximum = std::numeric_limits<size_t>::max();
    if (!page || !bytes || bytes > maximum - prefix) return false;
    const size_t total = prefix + bytes;
    const size_t tail = total % page;
    const size_t extra = tail ? page - tail : 0;
    if (total > maximum - extra) return false;
    extent = total + extra;
    return true;
}

bool return_mapping(void* base, size_t extent) noexcept {
    if (munmap(base, extent) == 0) {
        ms_native_release_v1(extent);
        return true;
    }
    backing_release_failed.store(true, std::memory_order_relaxed);
    return false;
}

// 재사용 슬롯은 한 매핑을 공유하며 마지막 슬롯을 반환할 때까지 전체 크기를 계상한다.
// 빈 슬롯 목록과 관리 정보도 같은 매핑에 둔다.
struct FreeSlot { FreeSlot* next; };
struct Slab {
    Slab* prev{};
    Slab* next{};
    FreeSlot* free{};
    size_t issued{}, live{}, capacity{}, extent{}, bin{};
};
struct Bin {
    std::mutex mutex;
    Slab* available{};
};
constexpr size_t first_slot = 64;
constexpr size_t bin_count = 10;  // up to 32 KiB including alignment and header
Bin& small_bin(size_t index) {
    struct Bins { Bin bins[bin_count]; };
    alignas(Bins) static unsigned char storage[sizeof(Bins)];
    static Bins* const owner = ::new (storage) Bins;
    return owner->bins[index];
}
void prepend(Bin& bin, Slab& slab) {
    slab.prev = nullptr;
    slab.next = bin.available;
    if (slab.next) slab.next->prev = &slab;
    bin.available = &slab;
}
void detach(Bin& bin, Slab& slab) {
    if (slab.prev) slab.prev->next = slab.next;
    else bin.available = slab.next;
    if (slab.next) slab.next->prev = slab.prev;
    slab.prev = slab.next = nullptr;
}
void* map_backing(size_t extent) {
    if (!ms_native_acquire_v1(extent)) return nullptr;
    void* p = mmap(nullptr, extent, PROT_READ | PROT_WRITE,
                   MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (p == MAP_FAILED) { ms_native_release_v1(extent); return nullptr; }
    if (!p) { return_mapping(p, extent); return nullptr; }
    return p;
}
void* place_header(void* base, size_t bytes, size_t alignment, size_t extent, Slab* slab) {
    auto* first = static_cast<unsigned char*>(base) + sizeof(Header);
    auto* data = first + ((-reinterpret_cast<uintptr_t>(first)) & (alignment - 1));
    ::new (data - sizeof(Header)) Header{base, bytes, extent, slab};
    return data;
}
void* allocate_slot(size_t bytes, size_t alignment, size_t required, size_t page) {
    size_t index = 0, stride = first_slot;
    while (stride < required) { ++index; stride *= 2; }
    auto& bin = small_bin(index);
    std::lock_guard lock(bin.mutex);
    auto* slab = bin.available;
    if (!slab) {
        size_t extent;
        if (!page_extent(8 * stride, sizeof(Slab), page, extent)) return nullptr;
        void* base = map_backing(extent);
        if (!base) return nullptr;
        slab = ::new (base) Slab;
        slab->extent = extent;
        slab->capacity = (extent - sizeof(Slab)) / stride;
        slab->bin = index;
        prepend(bin, *slab);
    }
    void* slot;
    if (slab->free) {
        slot = slab->free;
        slab->free = slab->free->next;
    } else {
        slot = reinterpret_cast<unsigned char*>(slab + 1) + stride * slab->issued++;
    }
    if (++slab->live == slab->capacity) detach(bin, *slab);
    return place_header(slot, bytes, alignment, 0, slab);
}
void free_slot(Slab* slab, void* slot) {
    auto& bin = small_bin(slab->bin);
    size_t extent = 0;
    {
        std::lock_guard lock(bin.mutex);
        if (slab->live == slab->capacity) prepend(bin, *slab);
        slab->free = ::new (slot) FreeSlot{slab->free};
        if (--slab->live == 0) {
            detach(bin, *slab);
            extent = slab->extent;
        }
    }
    if (extent) return_mapping(slab, extent);
}
}

extern "C" void ms_native_remote_begin_v1() {
    auto& state = remote_retirement();
    std::lock_guard lock(state.mutex);
    ++state.active;
}

extern "C" void ms_native_remote_end_v1(int confirmed) {
    auto& state = remote_retirement();
    std::lock_guard lock(state.mutex);
    if (!confirmed || state.active == 0) state.unconfirmed = true;
    if (state.active != 0) --state.active;
    if (state.active == 0) state.changed.notify_all();
}

extern "C" int ms_native_remote_wait_v1(uint32_t remaining_ms) {
    auto& state = remote_retirement();
    std::unique_lock lock(state.mutex);
    const auto idle = [&] { return state.active == 0; };
    if (!idle() && !state.changed.wait_for(lock, std::chrono::milliseconds(remaining_ms), idle)) return 0;
    return !state.unconfirmed;
}

extern "C" int ms_native_acquire_v1(uint64_t bytes) {
    auto before = used.load(std::memory_order_relaxed);
    while (bytes <= limit - before) {
        if (used.compare_exchange_weak(before, before + bytes, std::memory_order_relaxed))
            return 1;
    }
    return 0;
}

extern "C" void ms_native_release_v1(uint64_t bytes) {
    // 호출자는 유효한 소유자의 바이트만 한 번 반환한다.
    used.fetch_sub(bytes, std::memory_order_relaxed);
}

namespace {
enum FundState : unsigned { unused, accepting, retiring, returned };

// 제어 블록은 제품/SDK 소유자의 수명을 따른다. 늦게 끝나는 SDK task도
// 정적 소멸 순서와 무관하게 과금을 반납할 수 있도록 잠금은 프로세스 수명으로 둔다.
std::mutex& fund_mutex(const ms_native_fund_v1* fund) noexcept {
    using Locks = std::array<std::mutex, 64>;
    alignas(Locks) static unsigned char storage[sizeof(Locks)];
    static auto* const locks = ::new (storage) Locks{};
    return (*locks)[(reinterpret_cast<uintptr_t>(fund) / alignof(ms_native_fund_v1)) % locks->size()];
}

void refund_retired_fund(ms_native_fund_v1& fund) noexcept {
    if (fund.state == retiring && fund.outstanding == 0) {
        ms_native_release_v1(fund.capacity);
        fund.state = returned;
    }
}
}  // namespace

extern "C" int ms_native_fund_open_v1(ms_native_fund_v1* fund, uint64_t capacity) {
    if (!fund) return 0;
    std::lock_guard<std::mutex> lock(fund_mutex(fund));
    if (fund->state != unused || !ms_native_acquire_v1(capacity)) return 0;
    fund->capacity = capacity;
    fund->state = accepting;
    return 1;
}

extern "C" int ms_native_fund_charge_v1(ms_native_fund_v1* fund, ms_native_charge_v1* receipt,
                                        uint64_t bytes) {
    if (!fund || !receipt || (receipt->owner && receipt->owner != fund)) return 0;
    std::lock_guard<std::mutex> lock(fund_mutex(fund));
    if (fund->state != accepting || fund->outstanding > fund->capacity ||
        (receipt->owner == nullptr) != (receipt->bytes == 0) ||
        receipt->bytes > fund->outstanding || bytes > fund->capacity - fund->outstanding) return 0;
    if (bytes) {
        fund->outstanding += bytes;
        receipt->owner = fund;
        receipt->bytes += bytes;
    }
    return 1;
}

extern "C" int ms_native_charge_return_v1(ms_native_charge_v1* receipt, uint64_t bytes) {
    if (!receipt) return 0;
    if (!bytes) return 1;
    auto* fund = receipt->owner;
    if (!fund) return 0;
    std::lock_guard<std::mutex> lock(fund_mutex(fund));
    if ((fund->state != accepting && fund->state != retiring) ||
        bytes > receipt->bytes || receipt->bytes > fund->outstanding) return 0;
    receipt->bytes -= bytes;
    fund->outstanding -= bytes;
    if (!receipt->bytes) receipt->owner = nullptr;
    refund_retired_fund(*fund);
    return 1;
}

extern "C" void ms_native_fund_retire_v1(ms_native_fund_v1* fund) {
    if (!fund) return;
    std::lock_guard<std::mutex> lock(fund_mutex(fund));
    if (fund->state == accepting) fund->state = retiring;
    refund_retired_fund(*fund);
}

extern "C" const void* ms_native_domain_v1() {
    return &used;
}

extern "C" int ms_native_same_module_v1(const void* first, const void* second) {
    Dl_info a{}, b{};
    return first && second && dladdr(first, &a) && dladdr(second, &b) &&
        a.dli_fbase && a.dli_fbase == b.dli_fbase;
}

// ABI는 macOS와 Linux에서 항상 <prefix>/lib에 설치한다. 디렉터리 구분자까지 비교한다.
extern "C" int ms_native_sdk_file_v1(const char* path) {
    Dl_info info{};
    char library[PATH_MAX], target[PATH_MAX];
    if (!path || !dladdr(reinterpret_cast<const void*>(ms_native_domain_v1), &info) ||
        !info.dli_fname || !realpath(info.dli_fname, library) || !realpath(path, target)) return 0;
    char* name = std::strrchr(library, '/');
    if (!name) return 0;
    *name = '\0';
    char* libdir = std::strrchr(library, '/');
    if (!libdir || libdir == library || std::strcmp(libdir, "/lib") != 0) return 0;
    libdir[1] = '\0';
    return std::strncmp(library, target, std::strlen(library)) == 0;
}

extern "C" int ms_native_sdk_symbol_v1(const void* symbol) {
    Dl_info info{};
    return symbol && dladdr(symbol, &info) && ms_native_sdk_file_v1(info.dli_fname);
}

extern "C" int ms_native_backing_release_ok_v1() {
    return !backing_release_failed.load(std::memory_order_relaxed);
}

extern "C" uint64_t ms_native_used_v1() {
    return used.load(std::memory_order_relaxed);
}

static void* map_file(int fd, int64_t offset, size_t bytes, int protection) {
    static_assert(sizeof(off_t) >= sizeof(int64_t));
    const size_t page = system_page_size();
    if (offset < 0 || !bytes || !page) {
        errno = EINVAL;
        return nullptr;
    }
    const size_t prefix = static_cast<uint64_t>(offset) % page;
    size_t extent = 0;
    if (bytes > static_cast<uint64_t>(INT64_MAX - offset) || !page_extent(bytes, prefix, page, extent)) {
        errno = EOVERFLOW;
        return nullptr;
    }
    if (!ms_native_acquire_v1(extent)) {
        errno = ENOMEM;
        return nullptr;
    }
    void* base = mmap(nullptr, extent, protection, MAP_PRIVATE, fd,
                      static_cast<off_t>(offset - static_cast<int64_t>(prefix)));
    if (base == MAP_FAILED) {
        const int failure = errno;
        ms_native_release_v1(extent);
        errno = failure;
        return nullptr;
    }
    if (base == nullptr) {
        return_mapping(base, extent);
        errno = ENOMEM;
        return nullptr;
    }
    return static_cast<char*>(base) + prefix;
}

extern "C" void* ms_native_map_file_v1(int fd, int64_t offset, size_t bytes) {
    return map_file(fd, offset, bytes, PROT_READ | PROT_WRITE);
}
extern "C" void* ms_native_map_readonly_file_v1(int fd, int64_t offset, size_t bytes) {
    return map_file(fd, offset, bytes, PROT_READ);
}
extern "C" int ms_native_unmap_file_checked_v1(void* view, int64_t offset, size_t bytes) {
    if (!view) return 1;
    const size_t page = system_page_size();
    size_t extent = 0;
    const size_t prefix = page ? static_cast<uint64_t>(offset) % page : 0;
    if (offset < 0 || !page_extent(bytes, prefix, page, extent)) {
        backing_release_failed.store(true, std::memory_order_relaxed);
        return 0;
    }
    return return_mapping(static_cast<char*>(view) - prefix, extent);
}

extern "C" void ms_native_unmap_file_v1(void* view, int64_t offset, size_t bytes) {
    (void)ms_native_unmap_file_checked_v1(view, offset, bytes);
}

extern "C" void* ms_native_alloc_v1(size_t bytes, size_t alignment) {
    if (!alignment || (alignment & (alignment - 1))) return nullptr;
    alignment = std::max(alignment, alignof(Header));
    const size_t overhead = sizeof(Header) + alignment - 1;
    const size_t payload = std::max(bytes, size_t{1});
    if (payload > std::numeric_limits<size_t>::max() - overhead) return nullptr;
    size_t charge = payload + overhead;
    const size_t page = system_page_size();
    if (!page) return nullptr;
    if (charge <= (first_slot << (bin_count - 1)))
        return allocate_slot(bytes, alignment, charge, page);
    if (!page_extent(charge, 0, page, charge)) return nullptr;
    void* base = map_backing(charge);
    return base ? place_header(base, bytes, alignment, charge, nullptr) : nullptr;
}

extern "C" void ms_native_free_v1(void* block) {
    if (!block) return;
    auto* header = reinterpret_cast<Header*>(static_cast<unsigned char*>(block) - sizeof(Header));
    const auto allocation = *header;
    if (allocation.slab) free_slot(allocation.slab, allocation.start);
    else return_mapping(allocation.start, allocation.charge);
}

extern "C" void* ms_native_realloc_v1(void* block, size_t bytes, size_t alignment) {
    if (!block) return ms_native_alloc_v1(bytes, alignment);
    auto* old = reinterpret_cast<Header*>(static_cast<unsigned char*>(block) - sizeof(Header));
    if (!alignment || (alignment & (alignment - 1))) return nullptr;
    if (bytes == old->bytes && !(reinterpret_cast<uintptr_t>(block) & (alignment - 1)))
        return block;
    void* replacement = ms_native_alloc_v1(bytes, alignment);
    if (!replacement) return nullptr;
    std::memcpy(replacement, block, std::min(bytes, old->bytes));
    ms_native_free_v1(block);
    return replacement;
}
