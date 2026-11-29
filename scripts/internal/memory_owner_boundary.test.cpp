// 파일 용도: Test-only: 합성 할당 실패와 실제 SharedStream/예약 Owner 수명 경계.
#include "core/shared_stream.h"
#include "core/runtime_debug_counters.h"
#include "recording/recording_memory_reservation.h"
#include "app_config.h"
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <new>
#include <stdexcept>
#include <future>

namespace fault { thread_local bool armed=false; thread_local size_t nth=0, seen=0; }
void* operator new(std::size_t n) {
    if (fault::armed && fault::seen++ == fault::nth) throw std::bad_alloc();
    if (void* p=std::malloc(n ? n : 1)) return p;
    throw std::bad_alloc();
}
void* operator new[](std::size_t n) { return ::operator new(n); }
void operator delete(void* p) noexcept { std::free(p); }
void operator delete[](void* p) noexcept { std::free(p); }
void operator delete(void* p, std::size_t) noexcept { std::free(p); }
void operator delete[](void* p, std::size_t) noexcept { std::free(p); }
void require(bool ok, const char* reason) { if(!ok) {std::printf("FAIL %s\n",reason);std::fflush(stdout);std::_Exit(1);} }
void arm(size_t n) {fault::nth=n;fault::seen=0;fault::armed=true;}
std::shared_ptr<core::SharedStream> stream() {
    return std::make_shared<core::SharedStream>(media::SourceSpec{media::SourceSpec::Kind::File,"synthetic-owner-fixture"});
}
media::Packet packet(size_t bytes, media::MediaKind kind=media::MediaKind::Data) {
    media::Packet p;p.kind=kind;p.is_key_frame=true;p.payload.assign(bytes,42);return p;
}
void addFault(size_t nth, const std::string& role) {
    auto s=stream();s->FanOut(packet(317,media::MediaKind::Video));s->FanOut(packet(43,media::MediaKind::Audio));
    auto owner=std::make_shared<int>(17);std::weak_ptr<int> weak=owner;
    core::SharedStream::SubscriberCallback callback=[owner](const media::Packet&){ (void)*owner; };
    owner.reset(); std::atomic<int> drained{0};std::function<void()> onDrained=[&]{++drained;};
    const auto addedBefore=core::runtime_debug::g_shared_stream_subscriber_added_count.load();
    const auto removedBefore=core::runtime_debug::g_shared_stream_subscriber_removed_count.load();
    bool threw=false,added=false;arm(nth);
    try {
        if(role=="client") added=s->AddSubscriber("x",std::move(callback));
        else if(role=="analysis") added=s->AddAnalysisSubscriber("x",std::move(callback));
        else added=s->AddRecordingSubscriber("x",std::move(callback),std::move(onDrained));
    } catch(const std::bad_alloc&) {threw=true;}
    fault::armed=false;
    callback = {}; // moved-from std::function의 상태는 미정; 검사 측 소유권을 반환한다.
    if(threw) {
        require(s->TotalSubscriberCount()==0,"allocation failure leaves registered subscriber");
        require(weak.expired(),"allocation failure retains callback/worker owner");
        require(drained==0,"failed registration transferred drain callback");
    } else {
        require(added,"normal registration rejected");s->RemoveSubscriber("x");
        require(weak.expired(),"successful removal retains callback");
        require(drained==(role=="recorder"?1:0),"normal drain callback count");
    }
    require(core::runtime_debug::g_shared_stream_subscriber_added_count.load()-addedBefore == core::runtime_debug::g_shared_stream_subscriber_removed_count.load()-removedBefore,"unbalanced subscriber counters");
    std::printf("PASS add-%s-%zu category=%s injected=%d allocations=%zu\n",role.c_str(),nth,threw?"negative":"positive",threw,fault::seen);
}
void drainFault(size_t nth) {
    auto s=stream();auto owner=std::make_shared<int>(19);std::weak_ptr<int> weak=owner;
    core::SharedStream::SubscriberCallback callback=[owner](const media::Packet&){ (void)*owner; };owner.reset();
    require(s->AddSubscriber("x",std::move(callback)),"drain setup");
    callback = {}; // fixture 자체가 callback owner를 계속 보유하지 않게 한다.
    bool threw=false;std::shared_ptr<core::SharedStream::DrainHandle> drain;arm(nth);
    try {drain=s->BeginDrain("x",{});} catch(const std::bad_alloc&) {threw=true;}
    fault::armed=false;
    if(threw) {
        require(s->TotalSubscriberCount()==1,"drain allocation failure removed subscription before ownership transfer");
        require(!weak.expired(),"drain failure lost existing owner");s->RemoveSubscriber("x");
    } else {require(drain&&drain->Join().joined,"drain did not join");drain.reset();}
    require(s->TotalSubscriberCount()==0&&weak.expired(),"drain cleanup retained owner");
    std::printf("PASS drain-%zu category=%s injected=%d allocations=%zu\n",nth,threw?"negative":"positive",threw,fault::seen);
}
void repeated() {
    for(int i=0;i<50;++i) {
        auto s=stream();auto owner=std::make_shared<int>(i);std::weak_ptr<int> weak=owner;
        require(s->AddSubscriber("x",[owner](const media::Packet&){}),"repeat add");owner.reset();
        require(!s->AddSubscriber("x",[](const media::Packet&){}),"duplicate admission");
        require(s->TotalSubscriberCount()==1,"duplicate corrupted original");s->RemoveSubscriber("x");s->RemoveSubscriber("x");
        require(s->TotalSubscriberCount()==0&&weak.expired(),"repeat/double remove residual");
    }std::puts("PASS repeated-50 category=positive");
}
void queue() {
    require(app::GetAppConfig().subscriber_queue_size==2,"fixture queue count setting");
    auto s=stream();std::promise<void> entered,released;auto ready=released.get_future().share();
    std::vector<size_t> sizes;int calls=0;
    require(s->AddRecordingSubscriber("q",[&](const media::Packet& p){if(calls++==0){entered.set_value();ready.wait();}sizes.push_back(p.payload.size());}),"queue setup");
    s->FanOut(packet(10));require(entered.get_future().wait_for(std::chrono::seconds(1))==std::future_status::ready,"queue worker start");
    s->FanOut(packet(20));s->FanOut(packet(30));s->FanOut(packet(40));
    require(s->DroppedPacketCount("q")==1,"bounded queue overflow count");released.set_value();
    auto d=s->BeginDrain("q",{});auto obs=d->Join();
    require(obs.joined&&!obs.failed&&obs.enqueued==4&&obs.dequeued==3&&obs.overflow==1,"queue count/finish accounting");
    require(sizes==std::vector<size_t>({10,30,40}),"queue retained wrong payloads");
    std::puts("PASS queue-count-byte-accounting category=negative expectedMaxDepth=2 expectedMaxBytes=70 expectedPayloadBytes=100");
}
void callbackFailure() {
    auto s=stream();auto owner=std::make_shared<int>(1);std::weak_ptr<int> weak=owner;
    require(s->AddSubscriber("x",[owner](const media::Packet&){throw std::runtime_error("synthetic callback error");}),"failure setup");owner.reset();
    s->FanOut(packet(16));auto d=s->BeginDrain("x",{});auto obs=d->Join();d.reset();
    require(obs.joined&&obs.failed&&weak.expired(),"callback error/join cleanup");std::puts("PASS callback-failure category=negative");
}
void reservation(const std::string& name) {
    using R=recording::SearchModelResidency;R r(64);
    if(name=="boundary") {auto a=r.ReserveOwned(64);require(a&&r.used()==64,"exact budget");require(!r.ReserveOwned(1)&&r.used()==64&&r.rejected()==1,"overbudget admitted");a.reset();a.reset();require(r.used()==0,"duplicate reset release");auto b=r.ReserveOwned(64);require(bool(b),"reuse after release");b.reset();}
    else if(name=="copy") {auto a=r.ReserveOwned(40);bool rejected=false;try {auto b=*a;(void)b;}catch(const recording::RecordingResourceUnavailable&){rejected=true;}require(rejected&&r.used()==40,"copy failure changed charge");auto moved=std::move(*a);a.reset();require(r.used()==40&&moved.bytes()==40,"move charge ownership");{auto split=moved.Split(17);require(split.bytes()==17&&r.used()==40,"split sum");}require(r.used()==23,"split release");bool invalid=false;try{auto b=moved.Split(24);(void)b;}catch(const std::logic_error&){invalid=true;}require(invalid&&moved.bytes()==23&&r.used()==23,"invalid split state");}
    else if(name=="oom") {arm(0);auto a=r.Reserve(64);fault::armed=false;require(!a&&r.used()==0&&fault::seen==1,"reservation wrapper OOM rollback");auto b=r.ReserveOwned(64);require(bool(b),"OOM recovery");b.reset();}
    else if(name=="concurrent") {std::atomic<int> ready{0},accepted{0};std::atomic<bool> release{false};std::vector<std::thread> ts;for(int i=0;i<16;++i)ts.emplace_back([&]{auto a=r.ReserveOwned(8);if(a)++accepted;++ready;while(!release.load())std::this_thread::yield();});while(ready.load()!=16)std::this_thread::yield();require(accepted==8&&r.used()==64&&r.rejected()==8,"concurrent budget overadmission");release=true;for(auto& t:ts)t.join();require(r.used()==0,"concurrent release residual");}
    else require(false,"unknown reservation case");
    require(r.used()==0,"reservation final residual");std::printf("PASS reservation-%s category=negative\n",name.c_str());
}
int main(int argc,char** argv) {
    try {
        require(argc>=2,"missing case");(void)app::GetAppConfig();std::string mode=argv[1];
        if(mode=="add") {require(argc==4,"add args");addFault(std::stoul(argv[2]),argv[3]);}
        else if(mode=="drain") {require(argc==3,"drain args");drainFault(std::stoul(argv[2]));}
        else if(mode=="repeat") repeated();else if(mode=="queue") queue();else if(mode=="callback") callbackFailure();
        else reservation(mode);
        std::fflush(stdout);std::_Exit(0);
    } catch(const std::exception& e) {fault::armed=false;std::fprintf(stderr,"TEST_ENGINE_FAILURE %s\n",e.what());return 2;}
}
