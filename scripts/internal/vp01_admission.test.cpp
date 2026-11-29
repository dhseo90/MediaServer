// 파일 용도: 실제 service/registry/session/role adapter 검사. 합성 cap은 배포 승인값이 아니다.
#define main previous_budget_main
#include "packet_byte_budget.test.cpp"
#undef main
#include "app_config.h"
#include "core/packet_admission_service.h"
#include "core/session_manager.h"
#include "core/webrtc_source_registry.h"
#include "analysis/analysis_session_service.h"
#include "ingress/webrtc_media_application_adapter.h"
#include "ingress/webrtc_http_server.h"
#include "ingress/analysis_session_lifecycle_application_adapter.h"
#include "ingress/analysis_session_read_application_adapter.h"
#include "recording/recording_session_service.h"
#include <future>
#include <gst/gst.h>

namespace ordinary_fault { thread_local int after = -1; }
void* operator new(std::size_t n) {
    if (ordinary_fault::after >= 0 && ordinary_fault::after-- == 0) throw std::bad_alloc();
    if (auto p = std::malloc(n ? n : 1)) return p;
    throw std::bad_alloc();
}
void operator delete(void* p) noexcept { std::free(p); }
void* operator new[](std::size_t n) { return ::operator new(n); }
void operator delete[](void* p) noexcept { ::operator delete(p); }

using Service = core::PacketAdmissionService;
std::shared_ptr<Service> service(std::uint64_t cap = 65536, std::uint64_t generation = 1) {
    return std::make_shared<Service>(core::PacketAdmissionOptions{cap, generation});
}
media::Packet packet(const media::PacketAllocation& a, std::size_t size, bool key = false) {
    auto p = media::MakePacket(a); p.payload.resize(size, 42);
    p.kind = key ? media::MediaKind::Video : media::MediaKind::Data;
    p.codec = key ? media::CodecId::H264 : media::CodecId::Unknown; p.is_key_frame = key;
    return p;
}
media::SourceSpec spec(std::string name = "owned") { return {media::SourceSpec::Kind::File, std::move(name)}; }
media::IngressRequest request(std::string client = "new") {
    media::IngressRequest r; r.path = "/" + app::GetAppConfig().stream_route;
    r.client_id = std::move(client); r.query = {{"file", "packet-service-missing.mp4"}}; return r;
}
void drained(const std::shared_ptr<Service>& s) {
    const auto state = s->Close(); check(state && state->drained(), "service not drained");
}
void binding(const std::string& mode) {
    auto s = mode == "disabled" ? std::make_shared<Service>() : service();
    {
        core::StreamRegistry registry(s);
        auto first = registry.Acquire("one", spec()); auto same = registry.Acquire("one", spec());
        auto second = registry.Acquire("two", spec("other"));
        check(first.created && !same.created && second.created && first.stream == same.stream, "source dedup");
        const auto& a = first.stream->packet_allocation();
        check(a.payload.enabled() == s->enabled() && a.containers == a.payload, "service injection missing");
        check(a.payload == second.stream->packet_allocation().payload, "global State split by source");
        auto p = packet(a, 16);
        if (mode == "disabled") {
            check(!app::GetAppConfig().packet_admission.global_capacity_bytes && !s->Inspect(), "default service enabled");
            first.stream->FanOut(p);
        } else {
            check(s->Inspect()->committed == 16, "payload not committed to service");
            auto q = p; auto moved = std::move(q); auto shared = std::make_shared<media::Packet>(std::move(moved));
            auto alias = shared; check(s->Inspect()->used == 32, "copy/shared charge");
            p.payload.reserve(32); check(s->Inspect()->used == 48 && s->Inspect()->peak == 64, "growth transient");
            { media::PacketQueue nodes(a.containers); nodes.push_back(p);
              check(s->Inspect()->used > 80 && s->Inspect()->used <= 65536, "container not combined"); }
            check(s->Inspect()->used == 48, "container storage not refunded");
        }
        check(!registry.ReleaseLeaseAndTryRemoveIfIdle("one"), "dedup lease prematurely removed");
        check(registry.ReleaseLeaseAndTryRemoveIfIdle("one") && registry.ReleaseLeaseAndTryRemoveIfIdle("two"), "leases not removed");
    }
    if (s->enabled()) drained(s); else check(!s->Close(), "disabled budget invented");
}
void closeCase(const std::string& mode) {
    auto s = service(64); auto a = s->Allocation();
    { auto p = packet(a, 16);
      if (mode == "boundary") { auto q = packet(a, 48); rejected([&]{auto over=packet(a,1);},Status::CapExceeded); }
      else if (mode == "oom") { hook::owner = a.service_owner.get(); hook::expected = 48; hook::fail = true;
          bool caught=false;try{auto q=packet(a,32);}catch(const std::bad_alloc&){caught=true;}hook::owner=nullptr;
          check(caught && s->Inspect()->used==16,"service OOM rollback"); }
      else { check(!s->Close()->drained() && s->Inspect()->used==16,"close refunded live Packet");
          rejected([&]{auto q=packet(a,1);},Status::Closed); core::StreamRegistry registry(s);
          rejected([&]{registry.Acquire("closed",spec());},Status::Closed); }
    }
    drained(s);
}
void ownership() {
    auto s = service(); std::weak_ptr<Budget> owner=s->Allocation().service_owner;
    std::shared_ptr<core::SharedStream> retained;
    { core::StreamRegistry registry(s); retained=registry.Acquire("one",spec()).stream; s.reset(); }
    check(!owner.expired() && owner.lock()->Inspect().accepting,"budget died before external stream");
    {auto p=packet(retained->packet_allocation(),16);check(owner.lock()->Inspect().used==16,"retained stream unbound");}
    retained.reset(); check(owner.expired(),"budget object retained after stream");
}
void registryFault(int fault) {
    auto s=service(); core::StreamRegistry registry(s);
    auto existing=registry.Acquire("existing",spec()); const auto source=spec(); const std::string key="new";
    bool failed=false;
    ordinary_fault::after=fault;
    try { auto result=registry.Acquire(key,source); }
    catch(const std::bad_alloc&){failed=true;}
    ordinary_fault::after=-1;
    if(failed) check(registry.ActiveStreamCount()==1 && !registry.ReleaseLease(key),"partial registry publication");
    else check(registry.ReleaseLeaseAndTryRemoveIfIdle(key),"new lease rollback");
    check(registry.Acquire("existing",source).stream==existing.stream,"existing source damaged");
    check(!registry.ReleaseLeaseAndTryRemoveIfIdle("existing"),"existing lease lost");
    check(registry.ReleaseLeaseAndTryRemoveIfIdle("existing"),"existing final lease lost");
    existing.stream.reset();drained(s);
    std::printf("registryFault=%d injected=%d\n",fault,int(failed));
}
// 등록 실패만 검증하는 경계 fixture. 실제 영속 accepted-prefix는 별도 Writer native가 검증한다.
struct RejectStore final : recording::RecordingStorePort {
 bool FinalizeSegment(const recording::RecordingSegmentV1&,const std::string&,std::string*)override{throw std::runtime_error("unexpected finalize before registration");}
 bool PutEventLink(const recording::EventRecordingLinkV1&,std::string*)override{return false;}
 bool PutObservation(const recording::AnalysisObservationV1&,std::string*)override{return false;}
 bool RequestDeletion(const std::string&,const std::string&,std::string*)override{return false;}
 bool CompleteDeletion(const recording::RecordingTombstoneV1&,std::string*)override{return false;}
 std::vector<recording::RecordingSegmentV1> QuerySegments(const std::string&,std::int64_t,std::int64_t)const override{return {};}
};
struct RegistrationWriter final : recording::SegmentWriter {
 int& live; explicit RegistrationWriter(int& n):live(n){++live;} ~RegistrationWriter(){--live;}
 bool Start(const std::string&,const std::string&,const media::StreamDescriptor&,FinalizedCallback,std::string*)override{throw std::runtime_error("unexpected writer start");}
 void Push(const media::Packet&,std::int64_t)override{throw std::runtime_error("unexpected packet acceptance");}
 void Stop()override{}
 recording::WriterStopResult StopObserved()override{recording::WriterStopResult r;r.outcome=recording::StopOutcome::Completed;r.operation_complete=true;r.accepted_known=true;return r;}
};
void registration(const std::string& mode) {
    auto s=service();core::StreamRegistry registry(s);core::ResourceGuard guard(8,8);core::SessionManager manager(registry,guard);
    auto r=request(); auto hold=manager.AcquireAuxiliaryStream(r);check(hold.ok,"setup source");
    auto stream=hold.stream;
    {auto p=packet(s->Allocation(),16,true);stream->FanOut(p);}
    std::promise<void> entered, resume;auto release=resume.get_future().share();bool resumed=false;
    struct ExistingCleanup {
        std::shared_ptr<core::SharedStream>& stream;std::promise<void>& resume;bool& resumed;
        ~ExistingCleanup(){if(!resumed){resume.set_value();resumed=true;}if(stream)stream->StopAllSubscribers();}
    } cleanup{stream,resume,resumed};
    check(stream->AddSubscriber("existing",[&](const auto&){entered.set_value();release.wait();}),"existing subscriber");
    // 이미 전달된 priming callback의 charge를 유지해 다른 Owner의 정상 반환과 비교하지 않는다.
    check(entered.get_future().wait_for(std::chrono::seconds(3))==std::future_status::ready,"existing priming callback absent");
    auto fill=packet(s->Allocation(),s->Inspect()->cap-s->Inspect()->used);const auto used=s->Inspect()->used;
    if(mode=="client") {
        auto result=manager.CreateSession(r,[](const auto&){});check(!result.ok && result.message=="packet byte admission rejected","client admission not propagated");
        check(manager.ActiveSessionCount()==0 && guard.ActiveSessions()==0,"session count leak");
    } else if(mode=="recorder") {
        RejectStore store;int live=0;
        {recording::RecordingSessionService recorder(manager,store,[&]{return std::make_unique<RegistrationWriter>(live);});
         const auto result=recorder.StartChannel("channel","epoch",r,true);
         check(!result.ok,"Recorder admission incorrectly succeeded");
         const auto stopped=recorder.StopAll(recording::StopContext::Grace());recorder.JoinOwned();
         check(stopped.outcome==recording::StopOutcome::Failed && stopped.joined && stopped.unfinished==0 && recorder.ActiveChannelCount()==0,"Recorder failure/owner result lost");}
        check(live==0,"Recorder writer owner leak");
    } else {
        analysis::AnalysisSessionService analysis(manager);analysis::AnalysisProfile profile;
        auto lifecycle=ingress::MakeAnalysisSessionLifecycleApplicationAdapter(analysis);
        auto reads=ingress::MakeAnalysisSessionReadApplicationAdapter(analysis);
        auto media=ingress::MakeWebRtcMediaApplicationAdapter(manager);
        ingress::WebRtcHttpRuntimeConfig config;
        const char* temporary=std::getenv("TMPDIR");check(temporary,"owned TMPDIR missing");
        config.analysis_registry_path=std::string(temporary)+"/analysis-registry.json";
        // 실제 HTTP composition의 backend/config를 결속한다. Start/listener/네트워크 실행 없음.
        ingress::WebRtcHttpServer composition(*media,*lifecycle,*reads,config);
        check(!composition.IsRunning(),"native fixture started HTTP");
        auto result=analysis.AttachAnalysisTap(r,profile);check(!result.ok && result.message=="failed to attach analysis tap","analysis registration rejection");
        check(analysis.ActiveAnalysisTapCount()==0,"analysis owner left published");
        analysis.Shutdown();
    }
    check(stream->TotalSubscriberCount()==1 && registry.ActiveStreamCount()==1 && guard.ActiveStreams()==1,"existing owner removed or partial subscriber");
    const auto after=s->Inspect();
    std::printf("registrationRole=%s beforeUsed=%llu afterUsed=%llu live=%llu accepting=%d\n",mode.c_str(),
        (unsigned long long)used,(unsigned long long)after->used,(unsigned long long)after->live,int(after->accepting));
    check(after->used==used,"failed priming leaked allocation");
    resume.set_value();resumed=true;
    fill={};stream->RemoveSubscriber("existing");manager.DiscardAuxiliaryStream(hold);hold.stream.reset();stream.reset();
    check(registry.ActiveStreamCount()==0 && guard.ActiveStreams()==0,"aux lease leak");drained(s);
}
void sourceFailure(const std::string& mode) {
    auto s=service();core::StreamRegistry registry(s);core::ResourceGuard guard(8,mode=="count-limit"?0:8);core::SessionManager manager(registry,guard);
    if(mode=="closed-source")s->Close();
    auto result=manager.CreateSession(request(),[](const auto&){});
    check(!result.ok && !result.stream && guard.ActiveStreams()==0 && guard.ActiveSessions()==0 && registry.ActiveStreamCount()==0,"failed source leaked publication/count");
    check(manager.ActiveSessionCount()==0,"failed session registered");drained(s);
}
void whip() {
    auto s=service();core::StreamRegistry registry(s);core::ResourceGuard guard(8,8);core::SessionManager manager(registry,guard);
    auto app=ingress::MakeWebRtcMediaApplicationAdapter(manager);
    auto first=app->CreateSourceSession();check(bool(first),"WHIP adapter construction");s->Close();
    std::string error;check(!first->Start("session","packet-service-closed",&error)&&error=="packet byte admission rejected","WHIP used unbound service");
    auto second=app->CreateSourceSession();check(!second->Start("again","packet-service-closed",&error),"WHIP closed constructor bypass");
    first->Stop();first->Stop();second->Stop();check(!ingress::WebRtcSourceRegistry::Instance().Find("packet-service-closed"),"WHIP failed registration remained");
    first.reset();second.reset();app.reset();drained(s);
}
void serviceGeneration() {
    auto old=service(65536,7),fresh=service(65536,7);
    {core::StreamRegistry before(old),after(fresh);auto a=before.Acquire("same",spec()),b=after.Acquire("same",spec());
     auto p=packet(a.stream->packet_allocation(),16);old->Close();
     rejected([&]{b.stream->FanOut(p);},Status::ForeignOwner);
     check(old->Inspect()->used==16 && fresh->Inspect()->used==0,"generation state mixed");}
    drained(old);drained(fresh);
}
void concurrentService(bool close) {
    auto s=service(64);std::mutex mu;std::condition_variable cv;bool start=false,release=false;unsigned ready=0,done=0,accepted=0;
    std::vector<std::thread> threads;
    for(unsigned i=0;i<16;++i)threads.emplace_back([&]{
        {std::unique_lock l(mu);++ready;cv.notify_all();cv.wait(l,[&]{return start;});}
        std::optional<media::Packet> p;
        try{p=packet(s->Allocation(),8);}catch(const core::PacketAdmissionError& e){check(e.status()==Status::CapExceeded||(close&&e.status()==Status::Closed),"concurrent rejection kind");}
        {std::unique_lock l(mu);accepted+=bool(p);++done;cv.notify_all();cv.wait(l,[&]{return release;});}
    });
    {std::unique_lock l(mu);cv.wait(l,[&]{return ready==16;});start=true;cv.notify_all();}
    if(close)s->Close();
    {std::unique_lock l(mu);cv.wait(l,[&]{return done==16;});check(s->Inspect()->used==accepted*8&&s->Inspect()->peak<=64&&(close||accepted==8),"service global overadmission");release=true;cv.notify_all();}
    for(auto& t:threads)t.join();drained(s);
}
void fileService(const std::string& file) {
    auto s=service(4*1024*1024);core::StreamRegistry registry(s);core::ResourceGuard guard(8,8);core::SessionManager manager(registry,guard);
    auto r=request();r.query["file"]=file;
    std::mutex mu;std::condition_variable cv;unsigned count=0;bool valid=true;
    auto result=manager.CreateSession(r,[&](const auto& p){std::lock_guard l(mu);valid&=p.payload.get_allocator()==s->Allocation().payload;++count;cv.notify_all();});
    check(result.ok,result.message.c_str());
    struct Cleanup{core::SessionManager& manager;std::string id;~Cleanup(){manager.CloseSession(id);}}cleanup{manager,r.client_id};
    {std::unique_lock l(mu);check(cv.wait_for(l,std::chrono::seconds(5),[&]{return count>=3;}),"service File source callback absent");}
    auto held=manager.AcquireAuxiliaryStream(r);check(held.ok,"File cleanup lease");
    check(valid && manager.CloseSession(r.client_id),"service binding/close");
    manager.DiscardAuxiliaryStream(held);held.stream.reset();result.stream.reset();
    check(guard.ActiveSessions()==0&&guard.ActiveStreams()==0&&registry.ActiveStreamCount()==0,"File source registration leak");
    std::printf("fileSamples=%u aggregatePeakBytes=%llu\n",count,(unsigned long long)s->Inspect()->peak);drained(s);
}

using Boundary=core::SharedStream::AdmissionBoundary;
std::shared_ptr<Service> vpService(){return std::make_shared<Service>(core::PacketAdmissionOptions::ValidationProfile01());}
void vpMetricsDrained(const std::shared_ptr<Service>& s) {
    auto a=s->Allocation();const auto b=s->Close();check(b->drained(),"VP01 global not drained");
    std::uint64_t used=0,reserved=0,committed=0;
    for(const auto& m:a.telemetry->Owners()) {const auto x=m->Inspect();
        check(x.valid && x.used==0 && x.reserved==0 && x.committed==0 && x.live==0,"allocation origin not drained");
        used+=x.used;reserved+=x.reserved;committed+=x.committed;
        std::printf("owner=%s peak=%llu reservedPeak=%llu committedPeak=%llu allocations=%llu released=%llu rejected=%llu\n",m->name.c_str(),
            (unsigned long long)x.peak,(unsigned long long)x.peak_reserved,(unsigned long long)x.peak_committed,
            (unsigned long long)x.allocations,(unsigned long long)x.released,(unsigned long long)x.rejected);
    }
    check(used==b->used&&reserved==b->reserved&&committed==b->committed,"origin/global disagreement");
}
struct Pressure {
    std::shared_ptr<Service> service;media::Packet owner;std::shared_ptr<core::AllocationMetrics> metrics;
    explicit Pressure(std::shared_ptr<Service> s):service(std::move(s)),metrics(service->Allocation().telemetry->Owner("pressure")){}
    void Fill(std::uint64_t leave=0) {
        const auto b=service->Inspect();check(b&&b->cap==33554432&&b->used+leave<b->cap,"pressure precondition");
        core::AllocationScope scope(metrics);owner=media::MakePacket(service->Allocation());
        owner.payload.resize(b->cap-b->used-leave,0x5a);
        check(service->Inspect()->valid && service->Inspect()->used<=33554432,"pressure exceeded cap");
    }
    void Release(){owner={};check(metrics->Inspect().used==0,"pressure charge retained");}
};
struct EnqueuePressure final:core::SharedStream::ValidationObserver {
    Pressure pressure;std::string target;bool attempted=false,released=false;
    EnqueuePressure(std::shared_ptr<Service> s,std::string id):pressure(std::move(s)),target(std::move(id)){}
    void Input(const core::SharedStream&,const media::Packet&)override{}
    void BeforeEnqueue(const core::SharedStream&,const std::string& id,const media::Packet&)override{
        if(id==target&&!attempted){attempted=true;pressure.Fill();}
    }
    void EnqueueReturned(const core::SharedStream&,const std::string& id)override{
        if(id==target&&attempted&&!released){pressure.Release();released=true;}
    }
};
void vpConfig(){
    check(!app::GetAppConfig().packet_admission.validation_vp01 && !app::GetAppConfig().packet_admission.global_capacity_bytes,"production enabled");
    auto s=vpService();check(s->validation_vp01()&&s->Inspect()->cap==33554432,"VP01 config");
    auto bad=core::PacketAdmissionOptions::ValidationProfile01();bad.global_capacity_bytes=33554431;
    bool rejectedCap=false;try{Service wrong(bad);}catch(const std::invalid_argument&){rejectedCap=true;}check(rejectedCap,"VP01 cap mutable");vpMetricsDrained(s);
}
void vpMetrics(const std::string& mode){
    auto s=vpService();auto m=s->Allocation().telemetry->Owner("test-owner");
    {core::AllocationScope scope(m);auto a=s->Allocation();auto p=packet(a,16);auto copy=p;auto moved=std::move(copy);
     auto shared=std::make_shared<media::Packet>(std::move(moved));auto alias=shared;
     p.payload.reserve(32);auto x=m->Inspect();check(x.used==48&&x.peak==64&&x.reserved==0,"actual metric allocation/copy/growth");
     if(mode=="oom") {hook::owner=a.service_owner.get();hook::expected=80;hook::fail=true;bool caught=false;
       try{auto q=packet(a,32);}catch(const std::bad_alloc&){caught=true;}hook::owner=nullptr;
       check(caught&&m->Inspect().used==48&&m->Inspect().reserved==0,"metric OOM rollback");}
     {media::PacketQueue q(a.containers);q.push_back(p);check(m->Inspect().containers>0,"container domain missing");}
     check(m->Inspect().containers==0&&m->Inspect().used==48,"container refunds");
    }vpMetricsDrained(s);
}
void vpIsolation(const std::string& mode){
    auto s=vpService();
    {auto stream=std::make_shared<core::SharedStream>(spec(),s->Allocation());
     auto observer=std::make_shared<EnqueuePressure>(s,"failed");stream->SetValidationObserver(observer);
     std::promise<void> release;auto wait=release.get_future().share();std::atomic<int> good{0},bad{0};
     struct Safe {std::promise<void>& release;std::shared_ptr<core::SharedStream>& stream;~Safe(){release.set_value();stream->StopAllSubscribers();}}safe{release,stream};
     check(stream->AddSubscriber("healthy",[&](const auto&){++good;wait.wait();}),"healthy registration");
     if(mode=="recorder") check(stream->AddRecordingSubscriber("failed",[&](const auto&){++bad;}),"recorder registration");
     else if(mode=="analysis")check(stream->AddAnalysisSubscriber("failed",[&](const auto&){++bad;}),"analysis registration");
     else check(stream->AddSubscriber("failed",[&](const auto&){++bad;}),"client registration");
     auto p=packet(stream->packet_allocation(),8192);stream->FanOut(p);
     const auto failed=stream->SubscriberMemorySnapshot("failed"),healthy=stream->SubscriberMemorySnapshot("healthy");
     check(observer->attempted&&observer->released,"pressure not actually attempted/released");
     check(failed&&failed->failure&&failed->failure.status==Status::CapExceeded&&failed->failure.boundary==Boundary::ConsumerQueue,"consumer rejection attribution");
     check(healthy&&!healthy->failure&&!stream->SourceAdmissionFailure(),"failure leaked to healthy/source");
     check(healthy->queued.packets+healthy->callback.packets==1,"healthy packet skipped by producer");
     check(bad==0,"failed consumer received packet");
     check(!stream->AddSubscriber("failed",[](const auto&){}),"failed id allowed duplicate");
    }vpMetricsDrained(s);
}
void vpCache(){
    auto s=vpService();
    {auto a=std::make_shared<core::SharedStream>(spec("a"),s->Allocation()),b=std::make_shared<core::SharedStream>(spec("b"),s->Allocation());
     check(a->AddSubscriber("a",[](const auto&){}),"a register");check(b->AddSubscriber("b",[](const auto&){}),"b register");
     auto p=packet(a->packet_allocation(),16384,true);Pressure pressure(s);pressure.Fill();a->FanOut(p);
     check(a->SourceAdmissionFailure().status==Status::CapExceeded&&a->SourceAdmissionFailure().boundary==Boundary::SourceCache,"cache failure missing");
     check(a->SubscriberMemorySnapshot("a")->failure.boundary==Boundary::SourceCache,"shared failure not delivered");
     check(!b->SourceAdmissionFailure()&&!b->SubscriberMemorySnapshot("b")->failure,"other source falsely failed");
     check(a->CacheMemorySnapshot().video.capacity==0,"incomplete GOP retained");pressure.Release();a->StopAllSubscribers();b->StopAllSubscribers();
    }vpMetricsDrained(s);
}
void vpCallback(){
    auto s=vpService();
    {auto stream=std::make_shared<core::SharedStream>(spec(),s->Allocation());std::promise<void> entered;Pressure pressure(s);
     check(stream->AddSubscriber("callback",[&](const auto&){pressure.Fill();entered.set_value();auto p=packet(stream->packet_allocation(),1);}),"callback register");
     auto p=packet(stream->packet_allocation(),16);stream->FanOut(p);check(entered.get_future().wait_for(std::chrono::seconds(3))==std::future_status::ready,"callback absent");
     const auto end=std::chrono::steady_clock::now()+std::chrono::seconds(3);bool failed=false;
     while(std::chrono::steady_clock::now()<end){auto x=stream->SubscriberMemorySnapshot("callback");if(x&&x->failure){failed=x->failure.status==Status::CapExceeded;break;}std::this_thread::yield();}
     check(failed,"callback admission swallowed");stream->RemoveSubscriber("callback");pressure.Release();
    }vpMetricsDrained(s);
}
void vpSourceInput(const std::string& file){
    auto s=vpService();
    {core::StreamRegistry registry(s);core::ResourceGuard guard(16,2);core::SessionManager manager(registry,guard);
     auto r=request("vp-file");r.query["file"]=file;std::atomic<int> received{0},stopped{0};
     auto handle=manager.AcquireAuxiliaryStream(r);check(handle.ok,"source hold");
     auto created=manager.CreateSession(r,[&](const auto&){++received;},[&]{++stopped;});check(created.ok,created.message.c_str());
     const auto ready=std::chrono::steady_clock::now()+std::chrono::seconds(5);
     while(received<3&&std::chrono::steady_clock::now()<ready)std::this_thread::sleep_for(std::chrono::milliseconds(5));check(received>=3,"real source missing samples");
     // 실제 callback 처리 뒤 다음 media tick 이전의 검증 제어 thread에서 pressure를 소유한다.
     std::this_thread::sleep_for(std::chrono::milliseconds(5));Pressure pressure(s);pressure.Fill();
     const auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(3);
     while(!handle.stream->SourceAdmissionFailure()&&std::chrono::steady_clock::now()<deadline)std::this_thread::sleep_for(std::chrono::milliseconds(5));
     const auto failure=handle.stream->SourceAdmissionFailure();check(failure&&failure.status==Status::CapExceeded,"real source no CapExceeded");
     check(failure.boundary==Boundary::SourceInput,"source failure was not input allocation");
     check(manager.ProcessAdmissionFailures()==1&&stopped==1&&manager.ActiveSessionCount()==0,"source/client not cleaned");
     manager.DiscardAuxiliaryStream(handle);created.stream.reset();handle.stream.reset();pressure.Release();
     check(registry.ActiveStreamCount()==0&&guard.ActiveStreams()==0,"failed source retained");
     const auto budget=s->Allocation().service_owner;received=0;
     auto recovered=manager.CreateSession(r,[&](const auto&){++received;});check(recovered.ok,"manual recovery failed");
     const auto recovery=std::chrono::steady_clock::now()+std::chrono::seconds(5);
     while(received<3&&std::chrono::steady_clock::now()<recovery)std::this_thread::sleep_for(std::chrono::milliseconds(5));
     check(received>=3&&recovered.stream->packet_allocation().service_owner==budget,"new Budget or no recovery packets");
     auto held=manager.AcquireAuxiliaryStream(r);manager.CloseSession(r.client_id);manager.DiscardAuxiliaryStream(held);held.stream.reset();recovered.stream.reset();
     check(guard.ActiveSessions()==0&&guard.ActiveStreams()==0,"recovery count leak");
    }vpMetricsDrained(s);
}
#ifndef VP01_HELPERS_ONLY
int main(int argc,char**argv){try{
    check(argc>=2,"mode required");const std::string mode=argv[1];
    if(mode=="config")vpConfig();else if(mode=="metrics"||mode=="oom")vpMetrics(mode);
    else if(mode=="client"||mode=="analysis"||mode=="recorder")vpIsolation(mode);
    else if(mode=="cache")vpCache();else if(mode=="callback")vpCallback();
    else if(mode=="source-input"){check(argc==3,"File fixture required");gst_init(nullptr,nullptr);vpSourceInput(argv[2]);}
    else if(mode=="legacy-disabled")binding("disabled");else check(false,"unknown mode");
    check(hook::liveAllocations==0,"actual aligned allocation retained");std::printf("PASS VP01 %s\n",mode.c_str());return 0;
}catch(const std::exception& e){hook::owner=nullptr;std::fprintf(stderr,"FAIL VP01 %s\n",e.what());return 1;}}

#endif
