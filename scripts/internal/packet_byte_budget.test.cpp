// 파일 용도: Test-only: 명시적 합성 cap, 실제 allocator storage와 token lifetime 경계.
#include "core/packet_byte_budget.h"
#include <atomic>
#include <condition_variable>
#include <cstdio>
#include <cstdlib>
#include <deque>
#include <functional>
#include <mutex>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

using Budget = core::PacketByteBudget;
using Ticket = Budget::Reservation;
using Status = core::PacketAdmissionStatus;
using Bytes = std::vector<unsigned char, core::PacketBudgetAllocator<unsigned char>>;
namespace hook {
std::atomic<unsigned> liveAllocations{0};
thread_local Budget* owner = nullptr;
thread_local bool fail = false, close = false;
thread_local std::uint64_t expected = 0;
thread_local unsigned allocations = 0, frees = 0;
thread_local bool chargedBeforeAllocate = true, chargedAtFree = true;
}
void* operator new(std::size_t n, std::align_val_t align) {
    if (hook::owner) {
        ++hook::allocations;
        hook::chargedBeforeAllocate &= hook::owner->Inspect().used == hook::expected;
        if (hook::fail) throw std::bad_alloc();
    }
    void* p = nullptr;
    if (posix_memalign(&p, static_cast<std::size_t>(align), n ? n : 1)) throw std::bad_alloc();
    ++hook::liveAllocations;
    if (hook::owner && hook::close) hook::owner->Close();
    return p;
}
void operator delete(void* p, std::align_val_t) noexcept {
    if (hook::owner) {
        ++hook::frees;
        hook::chargedAtFree &= hook::owner->Inspect().used == hook::expected;
    }
    std::free(p);
    --hook::liveAllocations;
}
void check(bool ok, const char* reason) { if (!ok) throw std::runtime_error(reason); }
void equal(const Budget::Snapshot& a, const Budget::Snapshot& b) {
    check(a.cap == b.cap && a.generation == b.generation && a.used == b.used &&
          a.reserved == b.reserved && a.committed == b.committed && a.live == b.live &&
          a.peak == b.peak && a.accepting == b.accepting && a.valid == b.valid, "failed operation mutated budget");
}
void empty(Budget& budget) {
    const auto s = budget.Inspect();
    check(s.used == 0 && s.reserved == 0 && s.committed == 0 && s.live == 0 && s.valid, "terminal reservation residual");
    check(budget.Close().drained(), "close not drained");
}
Bytes bytes(Budget& b, std::size_t n) {
    Bytes v{core::PacketBudgetAllocator<unsigned char>(b)};
    v.resize(n, 42);
    return v;
}
void rejected(const std::function<void()>& f, Status expected) {
    bool caught = false;
    try { f(); } catch (const core::PacketAdmissionError& e) { caught = e.status() == expected; }
    check(caught, "missing exact admission exception");
}
void reserve() {
    Budget b(64, 1); Ticket a, denied;
    check(b.TryReserve(64, a) == Status::Ok, "exact cap denied");
    auto before = b.Inspect();
    check(b.TryReserve(1, denied) == Status::CapExceeded && !denied.active(), "over cap admitted"); equal(before, b.Inspect());
    check(b.TryReserve(0, a) == Status::InvalidState, "live output overwritten"); equal(before, b.Inspect());
    check(a.Commit(65) == Status::CapacityMismatch, "unreserved capacity committed"); equal(before, b.Inspect());
    check(a.Commit(40) == Status::Ok && b.Inspect().used == 40 && b.Inspect().committed == 40, "commit shrink");
    check(a.Release() == Status::Ok, "release failed"); empty(b);
}
void zero() {
    Budget b(0, 1); Ticket t;
    const auto before = b.Inspect(); check(b.TryReserve(1, t) == Status::CapExceeded, "zero cap admitted positive"); equal(before, b.Inspect());
    check(b.TryReserve(0, t) == Status::Ok && b.Inspect().live == 1, "zero ticket missing");
    check(t.Commit(0) == Status::Ok && !b.Close().drained(), "zero ticket lost at close");
    check(t.Release() == Status::Ok, "zero release"); empty(b);
}
void concurrent(bool closeRace) {
    Budget b(64, 5); std::mutex m; std::condition_variable cv;
    unsigned ready = 0, done = 0, accepted = 0; bool start = false, release = false;
    std::vector<std::thread> threads;
    for (unsigned i = 0; i < 16; ++i) threads.emplace_back([&] {
        { std::unique_lock<std::mutex> l(m); ++ready; cv.notify_all(); cv.wait(l, [&]{ return start; }); }
        Ticket t; auto s = b.TryReserve(8, t);
        if (s == Status::Ok) {
            const auto committed = t.Commit(8);
            check(committed == Status::Ok || (closeRace && committed == Status::Closed), "concurrent commit result");
        } else check(s == Status::CapExceeded || (closeRace && s == Status::Closed), "concurrent admission result");
        { std::unique_lock<std::mutex> l(m); accepted += s == Status::Ok; ++done; cv.notify_all(); cv.wait(l, [&]{ return release; }); }
    });
    { std::unique_lock<std::mutex> l(m); cv.wait(l, [&]{ return ready == 16; }); start = true; cv.notify_all(); }
    if (closeRace) b.Close();
    { std::unique_lock<std::mutex> l(m); cv.wait(l, [&]{ return done == 16; });
      const auto s = b.Inspect(); check(s.used == accepted * 8 && s.used <= 64 && s.peak <= 64 && s.live == accepted, "concurrent overadmission");
      check(closeRace || accepted == 8, "exact concurrent winners"); release = true; cv.notify_all(); }
    for (auto& t : threads) t.join(); empty(b);
}
void allocation(bool fail, bool close) {
    Budget b(32, 2); bool caught = false;
    hook::owner = &b; hook::expected = 32; hook::fail = fail; hook::close = close;
    {
        Bytes v{core::PacketBudgetAllocator<unsigned char>(b)};
        try { v.reserve(32); } catch (const core::PacketAdmissionError& e) {
            caught = close && e.status() == Status::Closed;
        } catch (const std::bad_alloc&) { caught = fail; }
        check(caught == (fail || close), "allocation fault result");
        if (!fail && !close) { v.resize(1); check(v.capacity() == 32 && b.Inspect().committed == 32, "size substituted for capacity"); }
        else check(v.empty() && v.capacity() == 0 && b.Inspect().used == 0, "failed allocation changed storage/charge");
    }
    hook::owner = nullptr;
    check(hook::allocations == 1 && hook::chargedBeforeAllocate && hook::chargedAtFree, "allocation/free order uncharged");
    check(hook::frees == (fail ? 0u : 1u), "allocation not freed exactly once"); empty(b);
}
void reallocation() {
    Budget b(47, 1);
    { auto v = bytes(b, 16); auto* old = v.data(); const auto before = b.Inspect();
      rejected([&]{ v.reserve(32); }, Status::CapExceeded);
      equal(before, b.Inspect()); check(v.data() == old && v.size() == 16 && v[0] == 42, "failed growth corrupted old payload"); }
    empty(b);
    Budget enough(48, 2);
    { auto v = bytes(enough, 16); v.reserve(32); check(enough.Inspect().peak == 48 && enough.Inspect().used == 32, "transient old+new missing"); }
    empty(enough);
}
// 실제 SharedStream을 바꾸지 않고 새 allocator의 소유 경로를 검사하는 fixture.
void owners(const std::string& mode) {
    Budget b(256, 1); std::deque<Bytes> queue; std::vector<Bytes> gop;
    std::weak_ptr<Bytes> weak;
    {
        auto payload = std::make_shared<Bytes>(bytes(b, 32)); weak = payload;
        queue.push_back(bytes(b, 16)); queue.push_back(bytes(b, 24));
        gop.push_back(bytes(b, 48)); check(b.Inspect().used == 120, "owner fixture total");
        if (mode == "queue") { queue.clear(); check(b.Inspect().used == 80, "queue cancel refund"); }
        else if (mode == "gop") { gop.clear(); check(b.Inspect().used == 72, "GOP invalidation refund"); }
        else if (mode == "unsubscribe") { auto subscription = [payload] { return payload->size(); }; payload.reset(); check(!weak.expired(), "callback lost payload"); check(subscription() == 32, "callback payload"); }
        else if (mode == "callback") {
            Bytes callback = std::move(queue.front()); queue.pop_front();
            check(b.Inspect().used == 120, "queue-to-callback charged twice");
            try { throw std::runtime_error("synthetic callback failure"); } catch (const std::runtime_error&) {}
        } else check(mode == "normal", "unknown owner case");
    }
    queue.clear(); gop.clear(); check(weak.expired(), "payload owner residual"); empty(b);
}
void shared() {
    Budget b(64, 1);
    auto p = std::make_shared<Bytes>(bytes(b, 32)); std::weak_ptr<Bytes> weak = p;
    std::deque<std::shared_ptr<const Bytes>> q1, q2; q1.push_back(p); q2.push_back(p);
    check(b.Inspect().used == 32 && b.Inspect().live == 1, "shared subscriptions charged more than once");
    p.reset(); q1.clear(); check(!weak.expired() && b.Inspect().used == 32, "nonfinal reference refund");
    auto inflight = q2.front(); q2.clear(); check(b.Inspect().used == 32, "inflight reference missing");
    inflight.reset(); check(weak.expired(), "final shared reference leak"); empty(b);
}
void copies() {
    Budget b(96, 1);
    { auto input = bytes(b, 32); auto a = input; auto other = input;
      check(a.data() != other.data() && a.data() != input.data() && b.Inspect().used == 96 && b.Inspect().live == 3, "independent identical payload deduped"); }
    empty(b);
}
void integer() {
    Budget b(UINT64_MAX, 1); Ticket t, other;
    check(b.TryReserve(UINT64_MAX, t) == Status::Ok && t.Commit(UINT64_MAX) == Status::Ok, "uint64 maximum");
    auto before = b.Inspect(); check(b.TryReserve(1, other) == Status::CapExceeded, "uint64 wrap admitted"); equal(before, b.Inspect());
    check(t.Release() == Status::Ok && t.Release() == Status::InvalidState && b.Inspect().used == 0, "double release underflow");
    core::PacketBudgetAllocator<std::uint64_t> allocator(b);
    before = b.Inspect(); rejected([&]{ (void)allocator.allocate(SIZE_MAX); }, Status::ArithmeticOverflow); equal(before, b.Inspect());
    core::PacketBudgetAllocator<unsigned char> chars(b);
    rejected([&]{ (void)chars.allocate(SIZE_MAX); }, Status::ArithmeticOverflow); equal(before, b.Inspect()); empty(b);
}
void duplicate() {
    Budget b(32, 1); Ticket t;
    check(b.TryReserve(32, t) == Status::Ok && t.Commit(32) == Status::Ok, "duplicate fixture"); const auto before = b.Inspect();
    check(t.Commit(32) == Status::InvalidState && t.Rollback() == Status::InvalidState, "duplicate commit/committed rollback"); equal(before, b.Inspect());
    check(t.Release() == Status::Ok, "first release"); const auto after = b.Inspect();
    check(t.Release() == Status::InvalidState && t.Commit(0) == Status::InvalidState, "duplicate release/recommit"); equal(after, b.Inspect());
    check(b.TryReserve(8, t) == Status::Ok && t.Rollback() == Status::Ok && t.Rollback() == Status::InvalidState, "rollback reuse"); empty(b);
}
void generation() {
    Budget first(32, 7), second(32, 8), sameLabel(32, 7); Ticket t;
    check(first.TryReserve(24, t) == Status::Ok, "generation fixture");
    auto a = first.Inspect(), z = second.Inspect(), same = sameLabel.Inspect();
    check(second.Commit(t, 24) == Status::ForeignOwner && sameLabel.Commit(t, 24) == Status::ForeignOwner && second.Release(t) == Status::ForeignOwner, "foreign generation admitted");
    equal(a, first.Inspect()); equal(z, second.Inspect()); equal(same, sameLabel.Inspect());
    check(first.Commit(t, 24) == Status::Ok, "own commit");
    check(!first.Close().drained() && first.Inspect().used == 24, "close force refunded live memory");
    check(first.Release(t) == Status::Ok, "old generation release after close"); empty(first); empty(second); empty(sameLabel);
}
void missing() {
    Budget b(32, 1); Ticket t, denied;
    check(b.TryReserve(16, t) == Status::Ok, "missing fixture"); const auto s = b.Close();
    check(!s.drained() && s.live == 1 && s.reserved == 16, "outstanding reservation undetected");
    check(t.Commit(16) == Status::Closed && b.TryReserve(1, denied) == Status::Closed, "closed admission allowed"); equal(s, b.Inspect());
    check(t.Rollback() == Status::Ok, "closed rollback denied"); empty(b);
}
void move() {
    Budget b(64, 1); Ticket a, other;
    check(b.TryReserve(16, a) == Status::Ok && b.TryReserve(32, other) == Status::Ok, "move fixture");
    Ticket moved(std::move(a)); check(a.Release() == Status::InvalidState && b.Inspect().used == 48, "moved-from returned charge");
    other = std::move(moved); check(b.Inspect().used == 16 && b.Inspect().live == 1, "move assignment failed old rollback");
    Ticket* self = &other; other = std::move(*self); check(other.active(), "self move lost reservation");
    check(other.Release() == Status::Ok, "move release"); empty(b);
}
void destroyedOwner() {
    auto owner = std::make_unique<Budget>(64, 1);
    auto v = bytes(*owner, 16); auto allocator = v.get_allocator(); owner.reset();
    rejected([&]{ (void)allocator.allocate(1); }, Status::Closed);
    check(v[0] == 42, "owner destruction freed live payload");
    // v의 allocator/ticket이 state를 보유하므로 owner 소멸 후 storage 반환도 유효하다.
}
void aligned() {
    struct alignas(256) Aligned { unsigned char value{}; };
    Budget b(512, 1);
    { std::vector<Aligned, core::PacketBudgetAllocator<Aligned>> v{core::PacketBudgetAllocator<Aligned>(b)};
      v.resize(2); check(reinterpret_cast<std::uintptr_t>(v.data()) % 256 == 0 && b.Inspect().used == 512, "over-alignment/capacity mismatch"); }
    empty(b);
}
void propagation() {
    Budget a(64, 1), b(64, 2);
    { auto x = bytes(a, 16); auto y = bytes(b, 24); y = x;
      check(a.Inspect().used == 16 && b.Inspect().used == 24 && y.get_allocator() != x.get_allocator(), "copy assignment changed owner");
      y = std::move(x); check(a.Inspect().used == 16 && b.Inspect().used == 0, "move assignment failed owner transfer");
      auto z = bytes(b, 8); y.swap(z); check(y.get_allocator() == core::PacketBudgetAllocator<unsigned char>(b) && z.get_allocator() == core::PacketBudgetAllocator<unsigned char>(a), "swap allocator identity"); }
    empty(a); empty(b);
}
void movedContainer() {
    Budget a(128, 1), b(128, 2);
    { auto x = bytes(a, 16); Bytes y(std::move(x));
      x.resize(8); check(x[0] == 0 && y[0] == 42 && a.Inspect().used == 24, "moved-from constructor reuse");
      auto z = bytes(b, 32); z = std::move(y); y.resize(4);
      check(z[0] == 42 && a.Inspect().used == 28 && b.Inspect().used == 0, "moved-from assignment reuse"); }
    empty(a); empty(b);
}
void exception() {
    Budget b(64, 1);
    try { auto v = bytes(b, 32); Ticket pending; check(b.TryReserve(16, pending) == Status::Ok, "exception fixture"); throw std::runtime_error("synthetic cancellation"); }
    catch (const std::runtime_error&) {}
    empty(b);
}
int main(int argc, char** argv) {
    try {
        check(argc == 2, "case required"); const std::string c = argv[1];
        if (c == "reserve") reserve(); else if (c == "zero") zero();
        else if (c == "concurrent") concurrent(false); else if (c == "close-race") concurrent(true);
        else if (c == "allocation") allocation(false, false); else if (c == "oom") allocation(true, false);
        else if (c == "close-during-allocation") allocation(false, true); else if (c == "reallocation") reallocation();
        else if (c == "normal" || c == "queue" || c == "gop" || c == "unsubscribe" || c == "callback") owners(c);
        else if (c == "shared") shared(); else if (c == "copies") copies(); else if (c == "integer") integer();
        else if (c == "duplicate") duplicate(); else if (c == "generation") generation(); else if (c == "missing") missing();
        else if (c == "move") move(); else if (c == "destroyed-owner") destroyedOwner(); else if (c == "aligned") aligned();
        else if (c == "propagation") propagation(); else if (c == "exception") exception();
        else if (c == "moved-container") movedContainer();
        else check(false, "unknown case");
        check(hook::liveAllocations == 0, "actual allocator storage residual");
        std::printf("PASS %s\n", c.c_str()); return 0;
    } catch (const std::exception& e) { hook::owner = nullptr; std::fprintf(stderr, "FAIL %s\n", e.what()); return 1; }
}
