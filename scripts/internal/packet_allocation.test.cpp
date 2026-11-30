// 파일 용도: 기존 core assertion/실제 aligned allocation 관측기를 재사용한다.
#define main previous_core_main
#include "packet_byte_budget.test.cpp"
#undef main
#include "core/shared_stream.h"
#include "core/source_factory.h"
#include "core/webrtc_source_registry.h"
#include <future>
#include <gst/gst.h>

media::PacketAllocation config(Budget& payload, Budget& containers) {
    return {media::PacketAllocator<unsigned char>(payload), media::PacketAllocator<unsigned char>(containers)};
}
media::Packet actual(const media::PacketAllocation& a, size_t size, bool video = false, bool key = false) {
    auto p = media::MakePacket(a); p.payload.resize(size, 42); p.kind = video ? media::MediaKind::Video : media::MediaKind::Data;
    p.is_key_frame = key; p.codec = video ? media::CodecId::H264 : media::CodecId::Unknown; return p;
}
std::shared_ptr<core::SharedStream> stream(const media::PacketAllocation& a) {
    return std::make_shared<core::SharedStream>(media::SourceSpec{media::SourceSpec::Kind::File, "synthetic-allocation"}, a);
}
struct Block {
    std::promise<void> entered, release; std::shared_future<void> ready = release.get_future().share();
    std::atomic<bool> first{true};
    void operator()(const media::Packet&) { if (first.exchange(false)) { entered.set_value(); ready.wait(); } }
    void wait() { check(entered.get_future().wait_for(std::chrono::seconds(3)) == std::future_status::ready, "worker not entered"); }
};
void packetValue(const std::string& mode) {
    Budget b(mode == "copy-move" ? 96 : 64, 1), nodes(65536, 1); const auto a = config(b, nodes);
    {
        auto p = actual(a, 16); check(b.Inspect().committed == p.payload.capacity(), "actual Packet capacity not charged");
        if (mode == "copy-move") {
            auto q = p; check(b.Inspect().used == 32 && q.payload.data() != p.payload.data(), "Packet deep copy charge");
            media::Packet assigned; assigned = q;
            check(assigned.payload.get_allocator() == a.payload && b.Inspect().used == 48, "default destination bypassed source budget");
            auto moved = std::move(p); p.payload.resize(8);
            check(b.Inspect().used == 56 && moved.payload[0] == 42 && p.payload.size() == 8, "Packet move/source reuse");
            Budget other(64, 2); { auto foreign = actual(config(other, nodes), 8); foreign = moved;
                check(other.Inspect().used == 0 && foreign.payload.get_allocator() == a.payload, "copy assignment owner migration"); }
            empty(other);
        } else if (mode == "growth") {
            p.payload.reserve(32); check(b.Inspect().used == 32 && b.Inspect().peak == 48, "actual reallocation transient");
            const auto before = b.Inspect(); rejected([&]{ p.payload.reserve(64); }, Status::CapExceeded); equal(before, b.Inspect());
            check(p.payload.size() == 16 && p.payload[0] == 42, "growth failure corrupted old Packet");
        } else if (mode == "shared") {
            auto shared = std::make_shared<media::Packet>(std::move(p)); std::weak_ptr<media::Packet> weak = shared;
            auto first = shared, second = shared; shared.reset(); first.reset();
            check(b.Inspect().used == 16 && !weak.expired(), "shared Packet reference charged/refunded twice");
            second.reset(); check(weak.expired() && b.Inspect().used == 0, "last shared Packet release");
        } else if (mode == "boundary") {
            auto q = actual(a, 48); check(b.Inspect().used == 64, "actual exact cap");
            const auto before = b.Inspect(); rejected([&]{ auto over = actual(a, 1); }, Status::CapExceeded); equal(before, b.Inspect());
        } else check(mode == "normal", "unknown Packet case");
    }
    empty(b); empty(nodes);
}
void allocationFault(bool closing) {
    Budget b(32, 1), nodes(65536, 1); const auto a = config(b, nodes);
    hook::owner = &b; hook::expected = 32; hook::fail = !closing; hook::close = closing;
    bool failed = false;
    try { auto p = actual(a, 32); } catch (const core::PacketAdmissionError& e) { failed = closing && e.status() == Status::Closed; }
    catch (const std::bad_alloc&) { failed = !closing; }
    hook::owner = nullptr;
    check(failed && hook::chargedBeforeAllocate && hook::chargedAtFree && hook::allocations == 1, "actual allocation reserve/fault sequence");
    empty(b); empty(nodes);
}
void queueCase(const std::string& mode) {
    Budget payload(mode == "queue-denied" ? 47 : 4096, 1), containers(65536, 1); const auto a = config(payload, containers);
    auto s = stream(a); Block block; bool released = false;
    struct Cleanup { std::shared_ptr<core::SharedStream>& s; Block& b; bool& released;
        ~Cleanup() { if (!released) { b.release.set_value(); released = true; } if (s) s->StopAllSubscribers(); } } cleanup{s, block, released};
    check(s->AddRecordingSubscriber("r", [&](const media::Packet& p){ block(p); }), "queue register");
    { auto p = actual(a, mode == "queue-denied" ? 16 : 8); s->FanOut(p); } block.wait();
    if (mode == "queue-denied") {
        { auto p = actual(a, 16); rejected([&]{ s->FanOut(p); }, Status::CapExceeded); }
        const auto m = *s->SubscriberMemorySnapshot("r");
        check(m.queued.payload == 0 && m.queued.rejected == 16 && m.callback.payload == 16 && payload.Inspect().used == 16, "failed queue copy mutated live payload");
    } else {
        { auto p = actual(a, 16); s->FanOut(p); } { auto p = actual(a, 24); s->FanOut(p); }
        const auto m = *s->SubscriberMemorySnapshot("r");
        check(m.queued.payload == 40 && m.callback.payload == 8 && payload.Inspect().used == 48, "actual queue/callback capacities");
        check(containers.Inspect().used > 0 && containers.Inspect().used <= containers.Inspect().cap, "actual deque storage uncharged");
    }
    std::shared_ptr<const recording::StopContext> context;
    if (mode == "queue-cancel") context = std::make_shared<const recording::StopContext>(recording::StopContext::Clock::now());
    auto drain = s->BeginDrain("r", context); block.release.set_value(); released = true; const auto done = drain->Join();
    if (mode == "queue-cancel") check(done.cancelled == 2 && done.dequeued == 1, "queued cancellation crossed in-flight lifetime");
    check(done.joined && !done.failed && drain->Memory().queued.payload == 0 && drain->Memory().callback.capacity == 0, "drain retained payload");
    check(payload.Inspect().used == 0, "inflight release missing"); drain.reset(); s.reset(); empty(payload); empty(containers);
}
void containersDenied() {
    Budget payload(128, 1), containers(0, 1); const auto a = config(payload, containers);
    std::shared_ptr<core::SharedStream> s; bool denied = false;
    try {
        s = stream(a); check(s->AddSubscriber("x", [](const auto&){}), "container setup");
        auto p = actual(a, 16); s->FanOut(p);
    } catch (const core::PacketAdmissionError& e) { denied = e.status() == Status::CapExceeded; }
    check(denied && payload.Inspect().used == 0 && containers.Inspect().used == 0, "container denial retained storage");
    if (s) s->StopAllSubscribers(); s.reset(); empty(payload); empty(containers);
}
void gopCase(bool publisher) {
    Budget payload(47, 1), containers(65536, 1); const auto a = config(payload, containers);
    auto s = stream(a); auto pub = std::make_shared<ingress::PublishedWebRtcSource>("synthetic", a);
    auto send = [&](const media::Packet& p){ if (publisher) pub->Publish(p); else s->FanOut(p); };
    { auto p = actual(a, 16, true, true); send(p); } check(payload.Inspect().used == 16, "GOP initial capacity");
    { auto p = actual(a, 16, true); rejected([&]{ send(p); }, Status::CapExceeded); }
    check(payload.Inspect().used == 0, "invalidated GOP retained actual capacity");
    { auto p = actual(a, 16, true); send(p); } check(payload.Inspect().used == 0, "invalid GOP suffix retained");
    { auto p = actual(a, 16, true, true); send(p); } check(payload.Inspect().used == 16, "keyframe recovery");
    s->StopSource(); pub->Close(); s.reset(); pub.reset(); empty(payload); empty(containers);
}
void priming(bool publisher) {
    Budget payload(47, 1), containers(65536, 1); const auto a = config(payload, containers);
    auto s = stream(a); auto pub = std::make_shared<ingress::PublishedWebRtcSource>("synthetic", a);
    { auto p = actual(a, 16, true, true); if (publisher) pub->Publish(p); else s->FanOut(p); }
    check(payload.Inspect().used == 16, "priming setup cache capacity");
    // 초기 publish의 source16+cache16은 허용하고, 별도 실제 Packet16을 유지해 snapshot16만 거부한다.
    auto held = publisher ? actual(a, 16) : media::Packet{};
    auto owner = std::make_shared<int>(1); std::weak_ptr<int> weak = owner; std::atomic<unsigned> callbacks{0};
    core::SharedStream::SubscriberCallback cb = [owner, &callbacks](const media::Packet&){ ++callbacks; }; owner.reset();
    rejected([&]{ if (publisher) pub->AddSubscriber("x", std::move(cb)); else s->AddSubscriber("x", std::move(cb)); }, Status::CapExceeded); cb = {};
    check(weak.expired() && callbacks == 0 && s->TotalSubscriberCount() == 0 && pub->GetSnapshot().subscriber_count == 0, "failed priming registration/owner leak");
    check(payload.Inspect().used == (publisher ? 32u : 16u), "priming rollback lost live owners"); held = media::Packet{};
    check(payload.Inspect().used == 16, "priming rollback lost original cache"); s->StopSource(); pub->Close(); s.reset(); pub.reset(); empty(payload); empty(containers);
}
void publisherIdentity() {
    Budget payload(1024, 1), containers(65536, 1); const auto a = config(payload, containers);
    auto p = std::make_shared<ingress::PublishedWebRtcSource>("synthetic", a); unsigned received = 0;
    { auto input = actual(a, 16, true, true); p->Publish(input); }
    bool failed = false;
    try { p->AddSubscriber("same", [&](const auto&){ p->RemoveSubscriber("same");
        check(p->AddSubscriber("same", [&](const auto&){ ++received; }), "replacement rejected"); throw std::runtime_error("old callback failed"); }); }
    catch (const std::runtime_error&) { failed = true; }
    check(failed && p->GetSnapshot().subscriber_count == 1 && received == 1, "old failure erased replacement owner");
    { auto input = actual(a, 16, true); p->Publish(input); } check(received == 2, "replacement delivery lost");
    p->RemoveSubscriber("same"); p->Close(); p.reset(); empty(payload); empty(containers);
}
void callbackFailure() {
    Budget payload(128, 1), containers(65536, 1); const auto a = config(payload, containers); auto s = stream(a);
    auto owner = std::make_shared<int>(1); std::weak_ptr<int> weak = owner;
    check(s->AddSubscriber("x", [owner](const auto&){ throw std::runtime_error("callback failure"); }), "callback setup"); owner.reset();
    { auto p = actual(a, 16); s->FanOut(p); } auto d = s->BeginDrain("x", {}); const auto done = d->Join();
    check(done.failed && done.joined && d->Memory().callback.capacity == 0, "failed callback retained storage"); d.reset(); check(weak.expired(), "callback owner residual"); s.reset(); empty(payload); empty(containers);
}
void packetConcurrent(bool closing) {
    Budget payload(64, 1), containers(64, 1); const auto a = config(payload, containers);
    std::mutex mu; std::condition_variable cv; unsigned ready = 0, done = 0, accepted = 0; bool go = false, finish = false;
    std::vector<std::thread> ts;
    for (unsigned i = 0; i < 16; ++i) ts.emplace_back([&]{
        { std::unique_lock l(mu); ++ready; cv.notify_all(); cv.wait(l, [&]{return go;}); }
        auto p = media::MakePacket(a); bool ok = false;
        try { p.payload.resize(8); ok = true; } catch (const core::PacketAdmissionError& e) { check(e.status() == Status::CapExceeded || (closing && e.status() == Status::Closed), "wrong concurrent error"); }
        { std::unique_lock l(mu); accepted += ok; ++done; cv.notify_all(); cv.wait(l, [&]{return finish;}); }
    });
    { std::unique_lock l(mu); cv.wait(l, [&]{return ready == 16;}); go = true; cv.notify_all(); }
    if (closing) payload.Close();
    { std::unique_lock l(mu); cv.wait(l, [&]{return done == 16;}); check(payload.Inspect().used == 8 * accepted && payload.Inspect().peak <= 64 && (closing || accepted == 8), "actual concurrent cap exceeded"); finish = true; cv.notify_all(); }
    for (auto& t : ts) t.join(); empty(payload); empty(containers);
}
void generations() {
    Budget old(128, 1), next(128, 1), containers(65536, 2); const auto a = config(old, containers), b = config(next, containers);
    auto s = stream(b); { auto p = actual(a, 16); const auto before = next.Inspect();
        rejected([&]{s->FanOut(p);}, Status::ForeignOwner); equal(before, next.Inspect()); old.Close();
        rejected([&]{auto q = p;}, Status::Closed); check(old.Inspect().used == 16, "generation close returned live packet"); }
    { auto p = actual(b, 16); s->FanOut(p); } s.reset(); empty(old); empty(next); empty(containers);
}
void closedPublisher() {
    Budget payload(8192, 1), containers(65536, 1); const auto a = config(payload, containers);
    auto pub = std::make_shared<ingress::PublishedWebRtcSource>("synthetic", a);
    std::mutex mu; std::condition_variable cv; bool go = false; unsigned ready = 0; std::vector<std::thread> producers;
    for (unsigned n = 0; n < 4; ++n) producers.emplace_back([&]{ auto p = actual(a, 16, true, true);
        { std::unique_lock l(mu); ++ready; cv.notify_all(); cv.wait(l, [&]{return go;}); }
        for (unsigned i = 0; i < 16; ++i) pub->Publish(p);
    });
    { std::unique_lock l(mu); cv.wait(l, [&]{return ready == 4;}); go = true; cv.notify_all(); }
    pub->Close(); for (auto& t : producers) t.join();
    check(!pub->IsActive() && payload.Inspect().used == 0, "Close/Publish repopulated GOP");
    { auto p = actual(a, 16, true, true); pub->Publish(p); } check(payload.Inspect().used == 0, "closed publisher accepted payload");
    pub.reset(); empty(payload); empty(containers);
}
void shutdownRace() {
    Budget payload(65536, 1), containers(65536, 1); const auto a = config(payload, containers); auto s = stream(a);
    check(s->AddSubscriber("x", [](const auto&){}), "shutdown setup");
    std::mutex mu; std::condition_variable cv; unsigned ready = 0; bool go = false; std::vector<std::thread> producers;
    for (unsigned n = 0; n < 4; ++n) producers.emplace_back([&]{
        { std::unique_lock l(mu); ++ready; cv.notify_all(); cv.wait(l, [&]{return go;}); }
        for (unsigned i = 0; i < 32; ++i) {
            try { auto p = actual(a, 8); s->FanOut(p); }
            catch (const core::PacketAdmissionError& e) { check(e.status() == Status::Closed, "unexpected shutdown admission status"); }
        }
    });
    { std::unique_lock l(mu); cv.wait(l, [&]{return ready == 4;}); go = true; cv.notify_all(); }
    auto drain = s->BeginDrain("x", {}); payload.Close();
    for (auto& p : producers) p.join(); const auto result = drain->Join();
    check(result.joined && result.enqueued == result.dequeued + result.cancelled + result.overflow && payload.Inspect().used == 0, "shutdown allocation/release race residue");
    check(drain->Memory().queued.capacity == 0 && drain->Memory().callback.capacity == 0, "shutdown accounting residue");
    drain.reset(); s.reset(); empty(payload); empty(containers);
}
void duplicatePublisher() {
    struct CopyBomb {
        bool* armed;
        explicit CopyBomb(bool* value) : armed(value) {}
        CopyBomb(const CopyBomb& other) : armed(other.armed) { if (*armed) throw std::runtime_error("target copy"); }
        CopyBomb(CopyBomb&&) = default;
        void operator()(const media::Packet&) const {}
    };
    auto source = std::make_shared<ingress::PublishedWebRtcSource>("synthetic");
    check(source->AddSubscriber("same", [](const auto&){}), "duplicate fixture");
    bool armed = false; ingress::PublishedWebRtcSource::SubscriberCallback callback = CopyBomb(&armed); armed = true;
    check(!source->AddSubscriber("same", std::move(callback)) && source->GetSnapshot().subscriber_count == 1, "duplicate copied callback or altered existing registration");
    source->RemoveSubscriber("same"); source->Close(); source.reset();
}
void disabled() {
    media::Packet p; check(!p.payload.get_allocator().enabled(), "default payload admission enabled");
    p.payload.assign(1024 * 1024, 42); media::Packet q = p; q = p;
    check(q.payload == p.payload && q.payload.data() != p.payload.data() && hook::liveAllocations == 0, "disabled allocation behavior");
    auto s = stream({}); check(!s->packet_allocation().payload.enabled() && !s->packet_allocation().containers.enabled(), "default owner enabled"); s->FanOut(p); s.reset();
}
void sourceWorker(const std::string& file) {
    Budget payload(4 * 1024 * 1024, 1), containers(256 * 1024, 1); const auto a = config(payload, containers);
    media::SourceSpec spec{media::SourceSpec::Kind::File, file}; auto s = std::make_shared<core::SharedStream>(spec, a);
    std::mutex mu; std::condition_variable cv; unsigned seen = 0; bool valid = true;
    struct Cleanup { std::shared_ptr<core::SharedStream>& stream;
        ~Cleanup() { if (stream) { stream->StopSource(); stream->StopAllSubscribers(); } }
    } cleanup{s};
    check(s->AddSubscriber("native", [&](const auto& p){ std::lock_guard l(mu); valid &= p.payload.get_allocator() == a.payload && p.payload.capacity() >= p.payload.size(); ++seen; cv.notify_all(); }), "worker subscriber");
    std::string error; bool started = s->StartSource(core::CreateSourceWorker(spec), &error); check(started, error.c_str());
    { std::unique_lock l(mu); check(cv.wait_for(l, std::chrono::seconds(5), [&]{return seen >= 3;}), "actual source samples missing"); }
    s->StopSource(); s->StopAllSubscribers(); check(valid && payload.Inspect().peak > 0 && containers.Inspect().peak > 0, "worker allocation binding missing");
    s.reset(); empty(payload); empty(containers);
}
int main(int argc, char** argv) {
    try { check(argc >= 2, "case required"); const std::string mode = argv[1];
        if (mode == "normal" || mode == "boundary" || mode == "copy-move" || mode == "growth" || mode == "shared") packetValue(mode);
        else if (mode == "oom") allocationFault(false); else if (mode == "close-allocation") allocationFault(true);
        else if (mode == "queue" || mode == "queue-denied" || mode == "queue-cancel") queueCase(mode);
        else if (mode == "containers-denied") containersDenied(); else if (mode == "gop") gopCase(false); else if (mode == "published-gop") gopCase(true);
        else if (mode == "priming") priming(false); else if (mode == "published-priming") priming(true);
        else if (mode == "published-identity") publisherIdentity(); else if (mode == "callback") callbackFailure();
        else if (mode == "concurrent") packetConcurrent(false); else if (mode == "close-race") packetConcurrent(true);
        else if (mode == "shutdown-race") shutdownRace(); else if (mode == "published-duplicate") duplicatePublisher();
        else if (mode == "generation") generations(); else if (mode == "publisher-close") closedPublisher(); else if (mode == "disabled") disabled();
        else if (mode == "source-worker") { check(argc == 3, "file required"); gst_init(nullptr, nullptr); sourceWorker(argv[2]); }
        else check(false, "unknown allocation case");
        check(hook::liveAllocations == 0, "actual allocation leak"); std::printf("PASS %s\n", mode.c_str()); return 0;
    } catch (const std::exception& e) { hook::owner = nullptr; std::fprintf(stderr, "FAIL %s\n", e.what()); return 1; }
}
