// 파일 용도: 기존 Owner 반례의 할당 주입기를 재사용한다. 실제 OS OOM/신규 byte cap 검사가 아니다.
#define main owner_regression_existing_main
#include "memory_owner_boundary.test.cpp"
#undef main
#include "core/webrtc_source_registry.h"
#include <set>

media::Packet video(bool key,media::CodecId codec) {auto p=packet(17,media::MediaKind::Video);p.codec=codec;p.is_key_frame=key;p.track_id="video-0";return p;}
void gopCase(bool published,bool overflow,bool h265) {
    auto codec=h265?media::CodecId::H265:media::CodecId::H264;std::atomic<int> seen{0};std::atomic<bool> firstKey{false};
    auto observe=[&](const media::Packet& p){if(seen.fetch_add(1)==0)firstKey=p.is_key_frame;};
    if(published){ingress::PublishedWebRtcSource s("test");s.Publish(video(true,codec));for(int i=1;i<(overflow?4097:4096);++i)s.Publish(video(false,codec));
        require(s.AddSubscriber("x",observe),"publisher subscribe");if(overflow){require(seen==0,"truncated publisher GOP primed");s.Publish(video(true,codec));}require(firstKey&&seen==(overflow?1:4096),"publisher GOP identity/count");s.RemoveSubscriber("x");s.Close();
    }else{auto s=stream();s->FanOut(video(true,codec));for(int i=1;i<(overflow?4097:4096);++i)s->FanOut(video(false,codec));
        require(s->AddSubscriber("x",observe),"GOP subscribe");if(overflow){require(seen==0,"truncated SharedStream GOP primed");s->FanOut(video(true,codec));}s->RemoveSubscriber("x");require(firstKey&&seen==(overflow?1:4096),"SharedStream GOP identity/count");
    }
    std::printf("PASS gop-%s-%s-%s category=%s scope=cache-keyframe-metadata\n",published?"publisher":"shared",h265?"h265":"h264",overflow?"overflow":"exact",overflow?"negative":"positive");
}
void stopAllOom() {
    auto s=stream();s->AddSubscriber("a",[](const auto&){});s->AddAnalysisSubscriber("b",[](const auto&){});
    bool failed=false;arm(0);try{s->StopAllSubscribers();}catch(const std::bad_alloc&){failed=true;}fault::armed=false;
    require(!failed&&s->TotalSubscriberCount()==0,"StopAll snapshot allocation retains subscriber owners");s->StopAllSubscribers();std::puts("PASS stop-all-oom category=negative");
}
#ifndef PACKET_BASELINE
void valid(const core::SharedStream::PacketMemory& m){require(m.valid&&m.capacity>=m.payload&&m.acquired>=m.released&&m.acquired-m.released==m.payload,"memory accounting invariant");}
struct Blocker {
    std::promise<void> entered,released;std::shared_future<void> wait=released.get_future().share();std::atomic<bool> first{true};
    void callback(const media::Packet&){if(first.exchange(false)){entered.set_value();wait.wait();}}
    void await(){require(entered.get_future().wait_for(std::chrono::seconds(1))==std::future_status::ready,"callback start");}
};
void bytesCase(const std::string& role) {
    auto s=stream();Blocker b;
    auto callback=[&](const media::Packet& p){b.callback(p);};
    if(role=="client")s->AddSubscriber("x",callback);else if(role=="analysis")s->AddAnalysisSubscriber("x",callback);else s->AddRecordingSubscriber("x",callback);
    s->FanOut(packet(10));b.await();for(auto n:{20,30,40})s->FanOut(packet(n));
    auto m=*s->SubscriberMemorySnapshot("x");valid(m.queued);valid(m.callback);
    require(m.queued.payload==70&&m.queued.packets==2&&m.queued.discarded==20&&m.callback.payload==10,"queue/callback ownership separation");
    b.released.set_value();auto d=s->BeginDrain("x",{});auto done=d->Join();m=d->Memory();valid(m.queued);valid(m.callback);
    require(done.joined&&done.enqueued==4&&done.dequeued==3&&m.closed&&m.queued.payload==0&&m.queued.capacity==0&&m.callback.payload==0&&m.queued.acquired==100&&m.queued.released==100&&m.callback.released==80,"drain byte release");
    std::printf("PASS bytes-%s category=positive\n",role.c_str());
}
void copyCase() {
    auto s=stream();Blocker a,b;const unsigned char *ap=nullptr,*bp=nullptr;
    auto p=packet(25);p.payload.reserve(8192);s->AddSubscriber("a",[&](const auto& x){ap=x.payload.data();a.callback(x);});s->AddSubscriber("b",[&](const auto& x){bp=x.payload.data();b.callback(x);});s->FanOut(p);a.await();b.await();
    const auto am=*s->SubscriberMemorySnapshot("a"),bm=*s->SubscriberMemorySnapshot("b");
    require(ap!=bp&&ap!=p.payload.data()&&bp!=p.payload.data(),"payload copies incorrectly shared");
    require(am.callback.payload==25&&bm.callback.payload==25&&am.callback.capacity>=25&&bm.callback.capacity>=25,"owned capacity observation");
    a.released.set_value();b.released.set_value();s->StopAllSubscribers();std::puts("PASS payload-independent-copy category=positive");
}
void concurrentCase(bool close) {
    auto s=stream();std::atomic<unsigned> calls{0};s->AddSubscriber("x",[&](const auto&){++calls;});
    std::atomic<bool> go{false};std::vector<std::thread> producers;
    for(int n=0;n<4;++n)producers.emplace_back([&]{while(!go.load())std::this_thread::yield();for(int i=0;i<200;++i)s->FanOut(packet(7));});
    go=true;std::shared_ptr<core::SharedStream::DrainHandle> d;
    if(close)d=s->BeginDrain("x",{});
    for(auto& p:producers)p.join();if(!d)d=s->BeginDrain("x",{});auto o=d->Join();auto m=d->Memory();valid(m.queued);valid(m.callback);
    require(o.joined&&m.queued.payload==0&&m.callback.payload==0&&o.enqueued==o.dequeued+o.overflow+o.cancelled,"concurrent drain accounting");
    const auto count=calls.load();s->FanOut(packet(7));require(calls==count,"closed subscription accepts packets");
    require(s->AddSubscriber("x",[](const auto&){}),"subscription restart");s->RemoveSubscriber("x");require(s->TotalSubscriberCount()==0,"restart residual");
    std::printf("PASS concurrent-%s category=negative\n",close?"close":"admission");
}
void cacheCase(const std::string& mode) {
    auto s=stream();auto v=video(true,media::CodecId::H264);v.payload.resize(100);s->FanOut(v);s->FanOut(packet(43,media::MediaKind::Audio));
    auto m=s->CacheMemorySnapshot();require(m.video.payload==100&&m.audio.payload==43,"cache initial accounting");
    if(mode=="oom-video") {auto rejected=video(false,media::CodecId::H264);arm(0);bool failed=false;try{s->FanOut(rejected);}catch(const std::bad_alloc&){failed=true;}fault::armed=false;require(failed,"GOP allocation fault missing");s->FanOut(video(false,media::CodecId::H264));m=s->CacheMemorySnapshot();require(m.video.payload==0&&m.video.rejected==17&&m.invalidated_gops==1,"incomplete GOP retained after allocation failure");}
    if(mode=="oom-audio") {auto rejected=packet(47,media::MediaKind::Audio);arm(0);bool failed=false;try{s->FanOut(rejected);}catch(const std::bad_alloc&){failed=true;}fault::armed=false;require(failed,"audio allocation fault missing");m=s->CacheMemorySnapshot();require(m.audio.payload==43,"failed audio replacement corrupts owner");}
    s->StopSource();m=s->CacheMemorySnapshot();valid(m.video);valid(m.audio);require(m.video.payload==0&&m.video.capacity==0&&m.audio.payload==0&&m.audio.capacity==0,"source stop retains cache buffers");
    s->FanOut(v);require(s->CacheMemorySnapshot().video.payload==100,"cache restart keyframe");s->StopSource();std::printf("PASS cache-%s category=%s\n",mode.c_str(),mode=="release"?"positive":"negative");
}
void enqueueOom() {
    auto s=stream();Blocker b;s->AddRecordingSubscriber("x",[&](const auto& p){b.callback(p);});s->FanOut(packet(10));b.await();s->FanOut(packet(20));s->FanOut(packet(30));
    auto p=packet(40);arm(1);bool failed=false;try{s->FanOut(p);}catch(const std::bad_alloc&){failed=true;}fault::armed=false;
    require(failed,"enqueue allocation failure missing");auto m=*s->SubscriberMemorySnapshot("x");valid(m.queued);require(m.queued.rejected==40&&m.queued.payload==30&&m.queued.discarded==20,"failed push retains/fabricates charge");
    b.released.set_value();auto d=s->BeginDrain("x",{});auto o=d->Join();m=d->Memory();valid(m.queued);require(o.enqueued==3&&o.dequeued==2&&o.overflow==1&&m.queued.payload==0,"failed enqueue admission count");std::puts("PASS enqueue-oom category=negative");
}
void ledgerCase(const std::string& mode) {
    core::SharedStream::PacketMemory m;
    if(mode=="overflow"){m.Acquire(UINT64_MAX,UINT64_MAX);m.Acquire(1,1);require(!m.valid&&m.payload==UINT64_MAX,"overflow wrapped or silent");}
    else if(mode=="underflow"){m.Release(1,1);require(!m.valid&&m.payload==0&&m.capacity==0,"underflow wrapped");}
    else if(mode=="double"){m.Acquire(1,1);m.Release(1,1);m.Release(1,1);require(!m.valid&&m.payload==0,"duplicate release unreported");}
    else {m.Acquire(9,8);require(!m.valid,"capacity smaller than payload accepted");}
    std::printf("PASS ledger-%s category=negative scope=instrumentation-validity-not-budget\n",mode.c_str());
}
void callbackCase() {
    auto s=stream();s->AddSubscriber("x",[&](const auto&){(void)s->SubscriberMemorySnapshot("x");throw std::runtime_error("synthetic consumer failure");});s->FanOut(packet(123));
    auto d=s->BeginDrain("x",{});auto o=d->Join();auto m=d->Memory();valid(m.queued);valid(m.callback);require(o.failed&&o.joined&&m.callback.payload==0&&m.callback.capacity==0,"throwing/reentrant consumer retains storage");std::puts("PASS callback-reentrant-error category=negative");
}
void oversizedObserved() {
    auto s=stream();Blocker b;s->AddSubscriber("x",[&](const auto& p){b.callback(p);});s->FanOut(packet(1024*1024));b.await();auto m=*s->SubscriberMemorySnapshot("x");require(m.callback.payload==1024*1024&&m.callback.valid,"large packet accounting");b.released.set_value();s->RemoveSubscriber("x");std::puts("PASS large-packet-observation category=positive byte-admission=NOT_IMPLEMENTED");
}
#endif
int main(int argc,char** argv){try{require(argc>=2,"case missing");(void)app::GetAppConfig();const std::string mode=argv[1];
    if(mode=="gop"){require(argc==5,"gop args");gopCase(std::string(argv[2])=="publisher",std::string(argv[3])=="overflow",std::string(argv[4])=="h265");}
    else if(mode=="stop-all")stopAllOom();
#ifndef PACKET_BASELINE
    else if(mode=="bytes")bytesCase(argv[2]);else if(mode=="copy")copyCase();else if(mode=="concurrent")concurrentCase(false);else if(mode=="close")concurrentCase(true);else if(mode=="cache")cacheCase(argv[2]);else if(mode=="enqueue-oom")enqueueOom();else if(mode=="ledger")ledgerCase(argv[2]);else if(mode=="callback")callbackCase();else if(mode=="large")oversizedObserved();
#endif
    else require(false,"unknown case");std::fflush(stdout);return 0;
}catch(const std::exception& e){fault::armed=false;std::fprintf(stderr,"TEST_ENGINE_FAILURE %s\n",e.what());return 2;}}
