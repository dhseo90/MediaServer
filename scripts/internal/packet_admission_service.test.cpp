// 파일 용도: 실제 service/registry/session/role adapter 검사. 합성 cap은 배포 승인값이 아니다.
#define main previous_budget_main
#include "packet_byte_budget.test.cpp"
#undef main
#include "app_config.h"
#include "core/packet_admission_service.h"
#include "core/session_manager.h"
#include "core/scope_exit.h"
#include "ingress/analysis_rule_registry.h"
#include "core/webrtc_source_registry.h"
#include "analysis/analysis_session_service.h"
#include "ingress/webrtc_media_application_adapter.h"
#include "ingress/webrtc_http_server.h"
#include "ingress/analysis_session_lifecycle_application_adapter.h"
#include "ingress/analysis_session_read_application_adapter.h"
#include "recording/recording_session_service.h"
#include <array>
#include <future>
#include <gst/gst.h>
#include "core/runtime_debug_counters.h"
#include "ingress/webrtc_egress_session.h"
#include "ingress/webrtc_transport_shutdown.h"

namespace ordinary_fault {
thread_local int after = -1;
thread_local bool deny = false;
thread_local bool measure = false;
thread_local std::size_t measured = 0;
thread_local std::size_t reject_size = 0;
thread_local unsigned rejected = 0;
}
void* operator new(std::size_t n) {
    if (ordinary_fault::measure) ordinary_fault::measured = n;
    if (ordinary_fault::reject_size != 0 && ordinary_fault::reject_size == n) {
        ordinary_fault::reject_size = 0;
        ordinary_fault::deny = true;
    }
    if (ordinary_fault::deny) {
        ++ordinary_fault::rejected;
        throw std::bad_alloc();
    }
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
// 실제 등록이 끝난 뒤 요청 스레드에서 이후의 모든 일반 할당을 거절한다.
class RegistrationFaultWorker final : public core::SourceWorker {
public:
    RegistrationFaultWorker(media::SourceSpec source, bool& stopped)
        : source_(std::move(source)), stopped_(stopped) {}
    const media::SourceSpec& source_spec() const override { return source_; }
    bool Start(const std::shared_ptr<core::SharedStream>&, std::string*) override { return true; }
    bool IsRunning() const override {
        if (armed && core::runtime_debug::g_shared_stream_subscriber_added_count.load() > baseline)
            ordinary_fault::deny = true;
        return !stopped_;
    }
    void Stop() override { stopped_ = true; }
    bool armed{false};
    std::uint64_t baseline{0};
private:
    media::SourceSpec source_;
    bool& stopped_;
};

// HTTP ID와 ingress ID를 분리해 adapter가 core 등록 뒤 복사하는 ID에서만 거절한다.
void adapterRegistrationFailure(bool keep_lease) {
    bool stopped = false;
    auto budget = service();
    core::StreamRegistry registry(budget);
    core::ResourceGuard guard(8, 8);
    core::SessionManager manager(registry, guard);
    auto media = ingress::MakeWebRtcMediaApplicationAdapter(manager);
    auto bridge = media->CreateEgressSession();
    const auto req = request("adapter-registration");
    auto held = manager.AcquireAuxiliaryStream(req);
    check(held.ok, "cannot acquire adapter fixture source");
    std::string error;
    check(held.stream->StartSource(std::make_unique<RegistrationFaultWorker>(held.source_spec, stopped), &error),
          "cannot start adapter fixture source");
    if (!keep_lease) check(registry.ReleaseLease(held.stream_key), "preparation lease missing");
    ingress::WebRtcMediaApplicationRequest input;
    input.client_id = req.client_id;
    input.path = req.path;
    input.query = req.query;
    input.protocol = "webrtc";
    const std::string external_id(8191, 's');
    std::string measured_copy;
    ordinary_fault::measure = true;
    measured_copy = external_id;
    ordinary_fault::measure = false;
    check(ordinary_fault::measured >= external_id.size(), "fixture ID did not allocate");
    const auto added = core::runtime_debug::g_shared_stream_subscriber_added_count.load();
    const auto removed = core::runtime_debug::g_shared_stream_subscriber_removed_count.load();
    ordinary_fault::rejected = 0;
    ordinary_fault::reject_size = ordinary_fault::measured;
    bool caught = false;
    try { bridge->Start(external_id, input); }
    catch (const std::bad_alloc&) { caught = true; }
    ordinary_fault::reject_size = 0;
    ordinary_fault::deny = false;
    check(caught && ordinary_fault::rejected == 1, "post-registration rollback allocated");
    check(core::runtime_debug::g_shared_stream_subscriber_added_count.load() == added + 1 &&
          core::runtime_debug::g_shared_stream_subscriber_removed_count.load() == removed + 1,
          "adapter registration was not drained exactly once");
    bridge->AbortStart();
    bridge->Stop();
    check(manager.ActiveSessionCount() == 0 && guard.ActiveSessions() == 0 &&
          held.stream->TotalSubscriberCount() == 0 && guard.ActiveStreams() == unsigned(keep_lease) &&
          registry.ActiveStreamCount() == unsigned(keep_lease) && stopped == !keep_lease, "adapter ownership leak");
    if (keep_lease) {
        media::StreamDescriptor supported;
        supported.tracks.push_back({"video", media::MediaKind::Video, media::CodecId::H264, "H264",
                                    "video/x-h264,stream-format=byte-stream,alignment=au", 90000, 0});
        held.stream->SetDescriptor(supported);
        auto next = media->CreateEgressSession();
        const auto recovered = next->Start("recovered-adapter", input);
        check(recovered.ok, "new WebRTC adapter failed after recoverable allocation rejection");
        next->Stop();
        const auto first = manager.CreateSession(req, [](const auto&){});
        check(first.ok && manager.CloseOwnedSession(req.client_id, first.registration, true), "fresh registration");
        const auto replacement = manager.CreateSession(req, [](const auto&){});
        check(replacement.ok && !manager.CloseOwnedSession(req.client_id, first.registration, true) &&
              manager.ActiveSessionCount() == 1 && manager.CloseOwnedSession(req.client_id, replacement.registration, true),
              "stale owner closed replacement");
        manager.DiscardAuxiliaryStream(held);
    }
    bridge.reset();
    held.stream.reset();
    drained(budget);
    std::printf("adapterPostRegistrationFault=1 repeatedClose=1 keepLease=%d\n", int(keep_lease));
}

void overlayReferenceRollback() {
    bool stopped = false;
    auto budget = service();
    core::StreamRegistry registry(budget);
    core::ResourceGuard guard(8, 8);
    core::SessionManager manager(registry, guard);
    analysis::AnalysisSessionService analysis_service(manager);
    // 제품과 같은 구성 객체와 디스크 규칙을 사용하고 HTTP listener는 시작하지 않는다.
    auto lifecycle = ingress::MakeAnalysisSessionLifecycleApplicationAdapter(analysis_service);
    auto reads = ingress::MakeAnalysisSessionReadApplicationAdapter(analysis_service);
    auto media = ingress::MakeWebRtcMediaApplicationAdapter(manager);
    auto* directory = g_dir_make_tmp("overlay-rollback-XXXXXX", nullptr);
    check(directory != nullptr, "cannot create isolated registry directory");
    core::ScopeExit remove_directory([&] { std::remove(directory); g_free(directory); });
    ingress::WebRtcHttpRuntimeConfig config;
    config.analysis_registry_path = std::string(directory) + "/analysis-registry.json";
    core::ScopeExit remove_registry([&] { std::remove(config.analysis_registry_path.c_str()); });
    const std::string rule = R"({"id":"overlay-rollback-control","enabled":false})";
    const auto registry_json = std::string(R"({"profiles":[],"vaRules":[],"vlmProfiles":[],"rules":[)") + rule + "]}";
    check(g_file_set_contents(config.analysis_registry_path.c_str(), registry_json.c_str(), -1, nullptr),
          "cannot write isolated analysis rule");
    ingress::WebRtcHttpServer composition(*media, *lifecycle, *reads, config);
    const auto rules = ingress::AnalysisRuleDocumentsSnapshot();
    check(!composition.IsRunning() && std::count(rules.begin(), rules.end(), rule) == 1,
          "isolated rule was not read through the registered product backend");
    auto req = request("overlay-holder");
    auto held = manager.AcquireAuxiliaryStream(req);
    check(held.ok, "overlay source lease");
    std::string error;
    check(held.stream->StartSource(std::make_unique<RegistrationFaultWorker>(held.source_spec, stopped), &error),
          "overlay source worker");
    analysis::AnalysisProfile profile;
    profile.detector_type = "dummy";
    profile.explicit_profile_requested = true;
    profile.allow_rule_profile_override = false;
    namespace debug = core::runtime_debug;
    const auto attached = debug::g_analysis_tap_attached_count.load();
    const auto detached = debug::g_analysis_tap_detached_count.load();
    auto first = analysis_service.AttachAnalysisTap(req, profile);
    auto second = analysis_service.AttachAnalysisTap(req, profile);
    check(first.ok && first.ref_count == 1 && second.ok && second.reused && second.ref_count == 2 &&
          second.tap_id == first.tap_id && held.stream->TotalSubscriberCount() == 1, "shared overlay setup");
    ordinary_fault::rejected = 0;
    core::ScopeExit restore_allocations([] { ordinary_fault::deny = false; });
    ordinary_fault::deny = true;
    const auto shared = analysis_service.DetachAnalysisTapRef(second.tap_id, false, true);
    const bool first_owner_alive = analysis_service.ActiveAnalysisTapCount() == 1 &&
        held.stream->TotalSubscriberCount() == 1 && debug::g_analysis_tap_ref_count.load() == 1;
    const auto last = analysis_service.DetachAnalysisTapRef(first.tap_id, false, true);
    const auto duplicate = analysis_service.DetachAnalysisTapRef(first.tap_id, false, true);
    ordinary_fault::deny = false;
    check(ordinary_fault::rejected == 0 && first_owner_alive && shared.ok && !shared.removed &&
          shared.ref_count == 1 && last.ok && last.removed && !duplicate.ok, "shared overlay rollback");
    check(analysis_service.ActiveAnalysisTapCount() == 0 && debug::g_analysis_tap_ref_count.load() == 0 &&
          debug::g_analysis_tap_attached_count.load() == attached + 2 &&
          debug::g_analysis_tap_detached_count.load() == detached + 2, "overlay counter restoration");
    check(held.stream->TotalSubscriberCount() == 0 && registry.ActiveStreamCount() == 1 &&
          guard.ActiveStreams() == 1 && guard.ActiveSessions() == 0 && held.stream->IsSourceRunning() && !stopped,
          "overlay rollback damaged another lease");
    const auto recovered = analysis_service.AttachAnalysisTap(req, profile);
    check(recovered.ok && !recovered.reused && recovered.tap_id != first.tap_id && recovered.ref_count == 1,
          "overlay re-registration failed");
    const auto closed = analysis_service.DetachAnalysisTapRef(recovered.tap_id, false, true);
    check(closed.ok && closed.removed && analysis_service.ActiveAnalysisTapCount() == 0 &&
          held.stream->TotalSubscriberCount() == 0 && debug::g_analysis_tap_ref_count.load() == 0 &&
          debug::g_analysis_tap_attached_count.load() == attached + 3 &&
          debug::g_analysis_tap_detached_count.load() == detached + 3, "re-registered overlay not released");
    manager.DiscardAuxiliaryStream(held);
    analysis_service.Shutdown();
    check(stopped && guard.ActiveStreams() == 0 && registry.ActiveStreamCount() == 0, "last overlay lease retained");
    held.stream.reset();
    drained(budget);
    std::puts("overlaySharedRef=1 zeroAllocationRollback=1 independentLease=1 registryReadback=1 "
              "duplicateClose=1 counterRestored=1 freshRegistration=1");
}

void persistentRegistrationFailure(bool keep_lease) {
    bool stopped = false;
    auto budget = service();
    core::StreamRegistry registry(budget);
    core::ResourceGuard guard(8, 8);
    core::SessionManager manager(registry, guard);
    auto req = request("persistent-allocation-failure-client");
    req.query["file"] = "long-source-key-for-session-registration-rollback.mp4";
    auto held = manager.AcquireAuxiliaryStream(req);
    check(held.ok, "could not prepare shared source");
    auto worker = std::make_unique<RegistrationFaultWorker>(held.source_spec, stopped);
    auto* probe = worker.get();
    std::string error;
    check(held.stream->StartSource(std::move(worker), &error), "start source fixture");
    if (!keep_lease) check(registry.ReleaseLease(held.stream_key), "release preparation lease");
    probe->baseline = core::runtime_debug::g_shared_stream_subscriber_added_count.load();
    const auto removed = core::runtime_debug::g_shared_stream_subscriber_removed_count.load();
    probe->armed = true;
    ordinary_fault::rejected = 0;
    bool caught = false;
    try { manager.CreateSession(req, [](const auto&) {}); }
    catch (const std::bad_alloc&) { caught = true; }
    ordinary_fault::deny = false;
    check(caught && ordinary_fault::rejected == 1, "rollback attempted another ordinary allocation");
    check(core::runtime_debug::g_shared_stream_subscriber_removed_count.load() == removed + 1,
          "registered subscriber was not removed once");
    check(manager.ActiveSessionCount() == 0 && guard.ActiveSessions() == 0 &&
          held.stream->TotalSubscriberCount() == 0, "partial session registration");
    check(registry.ActiveStreamCount() == unsigned(keep_lease) &&
          guard.ActiveStreams() == unsigned(keep_lease) && stopped == !keep_lease,
          "rollback changed independent lease or retained last stream");
    if (keep_lease) {
        probe->armed = false;
        auto healthy = manager.CreateSession(req, [](const auto&) {});
        check(healthy.ok && manager.CloseSession(req.client_id) && !manager.CloseSession(req.client_id),
              "registration recovery or duplicate close failed");
        manager.DiscardAuxiliaryStream(held);
    }
    held.stream.reset();
    check(stopped && !registry.ReleaseLease(held.stream_key) &&
          registry.ActiveStreamCount() == 0 && guard.ActiveStreams() == 0, "last source lease retained");
    drained(budget);
}

void iceReferenceFailure() {
    gst_init(nullptr, nullptr);
    for (int fault : {-1, 0, 1}) {
        auto* bin = gst_bin_new(nullptr);
        GstElement* children[3]{};
        unsigned finalized = 0;
        for (auto& child : children) {
            child = gst_element_factory_make("nicesrc", nullptr);
            check(child && gst_bin_add(GST_BIN(bin), child), "nicesrc test input");
            g_object_weak_ref(G_OBJECT(child), [](gpointer ptr, GObject*) {
                ++*static_cast<unsigned*>(ptr);
            }, &finalized);
        }
        const auto baseline = GST_OBJECT_REFCOUNT_VALUE(children[0]);
        ordinary_fault::after = fault;
        const bool complete = ingress::detail::StopIceReceiveTasks(bin);
        ordinary_fault::after = -1;
        check(complete == (fault < 0), "ICE allocation outcome");
        for (auto* child : children)
            check(GST_OBJECT_REFCOUNT_VALUE(child) == baseline, "ICE element reference retained");
        gst_object_unref(bin);
        check(finalized == 3, "ICE iterator, GValue or partial collection retained object");
    }
}

void quarantinedStop() {
    gst_init(nullptr, nullptr);
    auto stream = std::make_shared<core::SharedStream>(spec());
    media::StreamDescriptor descriptor;
    descriptor.tracks.push_back({"video", media::MediaKind::Video, media::CodecId::H264, "H264",
                                 "video/x-h264,stream-format=byte-stream,alignment=au", 90000, 0});
    stream->SetDescriptor(descriptor);
    auto session = std::make_shared<ingress::WebRtcEgressSession>();
    bool attached = false;
    session->SetPipelineAttachment([&](void*, std::string*) {
        attached = true;
        ordinary_fault::rejected = 0;
        ordinary_fault::deny = true;
        return false;  // 제품 Start가 부분 구성된 파이프라인을 Stop한다.
    });
    const bool started = session->Start("quarantined-stop", stream, nullptr);
    session->Stop();
    session.reset();
    ordinary_fault::deny = false;
    check(!started && attached && ordinary_fault::rejected > 0, "partial-start shutdown fault absent");
    auto next = std::make_shared<ingress::WebRtcEgressSession>();
    std::string error;
    check(!next->Start("after-quarantine", stream, &error) &&
          error == "WebRTC cleanup quarantine active; restart required", "quarantine did not block restart");
}

// 제품 Stop이 관측한 SDK 상태와 마지막 참조의 실제 소멸을 함께 확인한다.
struct ShutdownObservation {
    GstStateChangeReturn set_result;
    GstStateChangeReturn get_result;
    GstState current;
    GstState pending;
    bool should_release;
    unsigned null_calls{};
    unsigned bounded_reads{};
    unsigned destroyed{};
    // READY를 시도해야 하는 과거 PLAYING 실패 사례에만 지정한다.
    struct Ready {
        GstStateChangeReturn request;
        GstStateChangeReturn completion;
        GstState current;
        GstState pending;
        unsigned requests{};
        unsigned confirmations{};
    };
    Ready* ready{};
};
struct LocalShutdownPipeline { GstPipeline parent; ShutdownObservation* observation; };
struct LocalShutdownPipelineClass { GstPipelineClass parent; };
G_DEFINE_TYPE(LocalShutdownPipeline, local_shutdown_pipeline, GST_TYPE_PIPELINE)
static void local_shutdown_pipeline_init(LocalShutdownPipeline* self) { self->observation = nullptr; }
static void local_shutdown_pipeline_class_init(LocalShutdownPipelineClass* type) {
    auto* klass = GST_ELEMENT_CLASS(type);
    klass->set_state = [](GstElement* element, GstState target) {
        auto* obs = reinterpret_cast<LocalShutdownPipeline*>(element)->observation;
        if (!obs) return GST_STATE_CHANGE_FAILURE;
        if (target == GST_STATE_READY && obs->ready) {
            ++obs->ready->requests;
            return obs->ready->request;
        }
        if (target != GST_STATE_NULL) return GST_STATE_CHANGE_FAILURE;
        ++obs->null_calls;
        return obs->set_result;
    };
    klass->get_state = [](GstElement* element, GstState* state, GstState* pending, GstClockTime timeout) {
        auto* obs = reinterpret_cast<LocalShutdownPipeline*>(element)->observation;
        const bool final = obs && obs->null_calls;
        if (!final && obs && obs->ready) {
            auto& ready = *obs->ready;
            if (!ready.requests) {
                if (state) *state = GST_STATE_PLAYING;
                if (pending) *pending = GST_STATE_VOID_PENDING;
                return GST_STATE_CHANGE_FAILURE;
            }
            if (timeout == 5 * GST_SECOND) ++ready.confirmations;
            if (state) *state = ready.current;
            if (pending) *pending = ready.pending;
            return ready.completion;
        }
        if (state) *state = final ? obs->current : GST_STATE_READY;
        if (pending) *pending = final ? obs->pending : GST_STATE_VOID_PENDING;
        if (final && timeout == 5 * GST_SECOND) ++obs->bounded_reads;
        return final ? obs->get_result : GST_STATE_CHANGE_SUCCESS;
    };
}
namespace ingress {
struct WebRtcShutdownProbe {
    static void Attach(WebRtcEgressSession& session, ShutdownObservation& observation) {
        auto* pipeline = static_cast<LocalShutdownPipeline*>(g_object_new(local_shutdown_pipeline_get_type(), nullptr));
        pipeline->observation = &observation;
        session.pipeline_ = GST_ELEMENT(pipeline);
        session.audio_appsrc_ = gst_bin_new(nullptr);
        session.video_appsrc_ = gst_bin_new(nullptr);
        for (auto* element : {session.pipeline_, session.audio_appsrc_, session.video_appsrc_}) {
            gst_object_ref_sink(element);
            g_object_weak_ref(G_OBJECT(element), [](gpointer data, GObject*) {
                ++static_cast<ShutdownObservation*>(data)->destroyed;
            }, &observation);
        }
        session.started_ = true;
        session.callback_generation_ = 1;
        session.stopping_gstreamer_callbacks_ = false;
    }
    static bool Running(const WebRtcEgressSession& session) { return session.started_.load(); }
};
}  // namespace ingress

void finalNullShutdown() {
    gst_init(nullptr, nullptr);
    using S = ingress::WebRtcEgressSession;
    using Probe = ingress::WebRtcShutdownProbe;
    // 미확정 owner는 프로세스 종료까지 관측 대상을 참조한다.
    static ShutdownObservation scenarios[] = {
        {GST_STATE_CHANGE_SUCCESS, GST_STATE_CHANGE_SUCCESS, GST_STATE_NULL, GST_STATE_VOID_PENDING, true},
        {GST_STATE_CHANGE_ASYNC, GST_STATE_CHANGE_SUCCESS, GST_STATE_NULL, GST_STATE_VOID_PENDING, true},
        {GST_STATE_CHANGE_FAILURE, GST_STATE_CHANGE_SUCCESS, GST_STATE_NULL, GST_STATE_VOID_PENDING, false},
        {GST_STATE_CHANGE_ASYNC, GST_STATE_CHANGE_ASYNC, GST_STATE_READY, GST_STATE_NULL, false},
        {GST_STATE_CHANGE_SUCCESS, GST_STATE_CHANGE_FAILURE, GST_STATE_NULL, GST_STATE_VOID_PENDING, false},
        {GST_STATE_CHANGE_SUCCESS, GST_STATE_CHANGE_SUCCESS, GST_STATE_READY, GST_STATE_VOID_PENDING, false},
        {GST_STATE_CHANGE_SUCCESS, GST_STATE_CHANGE_SUCCESS, GST_STATE_NULL, GST_STATE_READY, false}
    };
    // 이전 PLAYING 실패와 새 READY 요청 거부·미완료를 구별한다.
    static ShutdownObservation::Ready ready_cases[] = {
        {GST_STATE_CHANGE_SUCCESS, GST_STATE_CHANGE_SUCCESS, GST_STATE_READY, GST_STATE_VOID_PENDING},
        {GST_STATE_CHANGE_ASYNC, GST_STATE_CHANGE_SUCCESS, GST_STATE_READY, GST_STATE_VOID_PENDING},
        {GST_STATE_CHANGE_FAILURE, GST_STATE_CHANGE_SUCCESS, GST_STATE_READY, GST_STATE_VOID_PENDING},
        {GST_STATE_CHANGE_ASYNC, GST_STATE_CHANGE_ASYNC, GST_STATE_PLAYING, GST_STATE_READY},
        {GST_STATE_CHANGE_SUCCESS, GST_STATE_CHANGE_FAILURE, GST_STATE_READY, GST_STATE_VOID_PENDING},
        {GST_STATE_CHANGE_SUCCESS, GST_STATE_CHANGE_SUCCESS, GST_STATE_PLAYING, GST_STATE_VOID_PENDING},
        {GST_STATE_CHANGE_SUCCESS, GST_STATE_CHANGE_SUCCESS, GST_STATE_READY, GST_STATE_PAUSED}
    };
    static ShutdownObservation prior_failure[std::size(ready_cases)]{};
    for (std::size_t i = 0; i < std::size(ready_cases); ++i) {
        auto& obs = prior_failure[i];
        auto& ready = ready_cases[i];
        obs.set_result = obs.get_result = GST_STATE_CHANGE_SUCCESS;
        obs.current = GST_STATE_NULL;
        obs.pending = GST_STATE_VOID_PENDING;
        obs.ready = &ready;
        auto owner = std::make_shared<S>();
        Probe::Attach(*owner, obs);
        owner->Stop();
        owner->Stop();
        owner.reset();
        const bool confirmed = i < 2;
        check(ready.requests == 1 && ready.confirmations == (ready.request == GST_STATE_CHANGE_FAILURE ? 0u : 1u),
              "new READY request or bounded confirmation count");
        check(obs.null_calls == (confirmed ? 1u : 0u) && obs.destroyed == (confirmed ? 3u : 0u),
              "uncertain READY or final references");
        std::printf("prior-state case=%zu ready_calls=%u reads=%u final=%u released=%u\n",
                    i, ready.requests, ready.confirmations, obs.null_calls, obs.destroyed);
    }
    std::array<std::shared_ptr<S>, std::size(scenarios)> owners;
    for (std::size_t i = 0; i < owners.size(); ++i) {
        owners[i] = std::make_shared<S>();
        Probe::Attach(*owners[i], scenarios[i]);
    }
    for (std::size_t i = 0; i < owners.size(); ++i) {
        auto& owner = owners[i];
        auto& obs = scenarios[i];
        if (i == 0) {
            check(!owner->TryBeginGStreamerCallback(0), "old callback accepted");
            check(owner->TryBeginGStreamerCallback(1), "active callback refused");
            auto stop = std::async(std::launch::async, [&owner] { owner->Stop(); });
            const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(2);
            while (Probe::Running(*owner) && std::chrono::steady_clock::now() < deadline)
                std::this_thread::yield();
            const bool waiting = !Probe::Running(*owner) &&
                stop.wait_for(std::chrono::milliseconds(0)) != std::future_status::ready;
            owner->EndGStreamerCallback();
            stop.get();
            check(waiting, "stop did not drain active callback");
        } else {
            ordinary_fault::rejected = 0;
            ordinary_fault::deny = true;
            owner->Stop();
            ordinary_fault::deny = false;
            check(ordinary_fault::rejected == 0, "final ownership transfer allocated");
        }
        check(!owner->TryBeginGStreamerCallback(1), "callback accepted after stop");
        owner->Stop();
        owner.reset();
        check(obs.null_calls == 1, "missing or duplicate final NULL request");
        check(obs.bounded_reads == (obs.set_result == GST_STATE_CHANGE_FAILURE ? 0u : 1u),
              "final confirmation deadline mismatch");
        check(obs.destroyed == (obs.should_release ? 3u : 0u), "unexpected final owner release");
        std::printf("final-null case=%zu bounded_reads=%u released=%u\n", i, obs.bounded_reads, obs.destroyed);
    }
    auto next = std::make_shared<S>();
    std::string error;
    check(!next->Start("after-final-null", {}, &error) &&
          error == "WebRTC cleanup quarantine active; restart required", "quarantine allowed new start");
}

void concurrentRemoval() {
    auto stream = std::make_shared<core::SharedStream>(spec());
    const std::string id = "same-client";
    check(stream->AddSubscriber(id, [](const auto&) {}), "concurrent removal setup");
    const auto before = core::runtime_debug::g_shared_stream_subscriber_removed_count.load();
    std::promise<void> start;
    auto ready = start.get_future().share();
    std::thread other([&] { ready.wait(); stream->RemoveSubscriber(id); });
    start.set_value();
    stream->RemoveSubscriber(id);
    other.join();
    check(stream->TotalSubscriberCount() == 0 &&
          core::runtime_debug::g_shared_stream_subscriber_removed_count.load() == before + 1,
          "concurrent subscriber removed more than once");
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
int main(int argc,char**argv){try{
    check(argc>=2,"case required");const std::string mode=argv[1];
    if(mode=="binding"||mode=="disabled")binding(mode);
    else if(mode=="boundary"||mode=="close"||mode=="oom")closeCase(mode);
    else if(mode=="ownership")ownership();
    else if(mode=="registry-fault"){check(argc==3,"fault index required");registryFault(std::stoi(argv[2]));}
    else if(mode=="client"||mode=="analysis"||mode=="recorder")registration(mode);
    else if(mode=="closed-source"||mode=="count-limit"||mode=="source-failure")sourceFailure(mode);
    else if(mode=="persistent-rollback"){persistentRegistrationFailure(false);persistentRegistrationFailure(true);adapterRegistrationFailure(false);adapterRegistrationFailure(true);overlayReferenceRollback();}
    else if(mode=="ice-ref")iceReferenceFailure();
    else if(mode=="quarantine-oom")quarantinedStop();
    else if(mode=="final-null")finalNullShutdown();
    else if(mode=="concurrent-remove")concurrentRemoval();
    else if(mode=="whip")whip();else if(mode=="generation")serviceGeneration();
    else if(mode=="concurrent"||mode=="close-race")concurrentService(mode=="close-race");
    else if(mode=="file"){check(argc==3,"file required");gst_init(nullptr,nullptr);fileService(argv[2]);}
    else check(false,"unknown case");
    check(hook::liveAllocations==0,"actual allocator storage leaked");std::printf("PASS %s\n",mode.c_str());return 0;
}catch(const std::exception&e){ordinary_fault::deny=false;ordinary_fault::after=-1;hook::owner=nullptr;std::fprintf(stderr,"FAIL %s\n",e.what());return 1;}}
