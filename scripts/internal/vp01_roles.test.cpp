// 파일 용도: 실제 서비스 소유자를 검사하는 구성요소 suite다. 제품 전체 단회 실행은 별도다.
#define VP01_HELPERS_ONLY
#include "vp01_admission.test.cpp"
#undef VP01_HELPERS_ONLY
#include "recording_media_test_fixture.h"
#include "vp01_native_peer.h"
#include "vp01_envelope.h"
#include "vp01_rtsp_fixture.h"
#include "ingress/rtsp_egress_session.h"
#include <filesystem>
#include <set>
#include <fcntl.h>
#include <unistd.h>
#include "recording/recording_file_evidence.h"
using namespace std::chrono_literals;
struct Loop {GMainLoop* loop=g_main_loop_new(nullptr,FALSE);std::thread thread{[this]{g_main_loop_run(loop);}};~Loop(){g_main_loop_quit(loop);thread.join();g_main_loop_unref(loop);}};
struct LivePressure final:core::SharedStream::ValidationObserver {
    Pressure pressure;std::string target;std::atomic<bool> armed{false},done{false};std::string error;
    explicit LivePressure(std::shared_ptr<Service> s):pressure(std::move(s)){}
    void Input(const core::SharedStream&,const media::Packet&)override{}
    void BeforeEnqueue(const core::SharedStream&,const std::string& id,const media::Packet&)override {
        if(id==target&&armed.exchange(false)){try{pressure.Fill();}catch(const std::exception& e){error=e.what();done=true;}}
    }
    void EnqueueReturned(const core::SharedStream&,const std::string& id)override {
        if(id==target&&pressure.owner.payload.size()){pressure.Release();done=true;}
    }
};
struct AnalysisObserver final:analysis::AnalysisResultObserver {
    std::atomic<unsigned> results{0},failures{0};
    std::atomic<bool> hold{false},entered{false},timedout{false};std::mutex mu;std::condition_variable cv;
    std::size_t selected=0,completed=0,cancelled=0;
    void Release(){{std::lock_guard lock(mu);hold=false;}cv.notify_all();}
    void OnAdmissionQueueStopped(std::size_t s,std::size_t c,std::size_t n)override{selected=s;completed=c;cancelled=n;Release();}
    analysis::AnalysisObservationContext CaptureContext(const std::string&,std::int64_t)override{return {};}
    void OnResult(const analysis::AnalysisResult&)override{++results;if(hold){entered=true;std::unique_lock lock(mu);if(!cv.wait_for(lock,5s,[&]{return !hold.load();}))timedout=true;}}
    void OnStopped(const std::string&,const std::string& reason)override{if(reason=="packet-admission-failed")++failures;}
};
struct AnalysisComposition {
 std::unique_ptr<ingress::AnalysisSessionLifecycleApplicationService> lifecycle;
 std::unique_ptr<ingress::AnalysisSessionReadApplicationService> reads;
 std::unique_ptr<ingress::WebRtcMediaApplicationService> media;
 std::unique_ptr<ingress::WebRtcHttpServer> server;
 AnalysisComposition(core::SessionManager& manager,analysis::AnalysisSessionService& analysis,const std::string& root)
  :lifecycle(ingress::MakeAnalysisSessionLifecycleApplicationAdapter(analysis)),reads(ingress::MakeAnalysisSessionReadApplicationAdapter(analysis)),media(ingress::MakeWebRtcMediaApplicationAdapter(manager)) {
   ingress::WebRtcHttpRuntimeConfig config;config.analysis_registry_path=root+"/analysis-registry.json";
   server=std::make_unique<ingress::WebRtcHttpServer>(*media,*lifecycle,*reads,config);check(!server->IsRunning(),"component fixture started HTTP");
 }
};
struct RtspNative {
    GstElement* pipeline{};std::shared_ptr<ingress::RtspEgressSession> session;std::atomic<unsigned> frames{0};
    explicit RtspNative(media::PacketAllocation a){
        pipeline=gst_parse_launch("appsrc name=video_src is-live=true format=time block=false ! h264parse ! avdec_h264 ! fakesink name=out sync=false async=false signal-handoffs=true",nullptr);check(pipeline,"rtsp native pipeline");
        auto* out=gst_bin_get_by_name(GST_BIN(pipeline),"out");g_signal_connect(out,"handoff",G_CALLBACK(+[](GstElement*,GstBuffer*,GstPad*,gpointer data){++*static_cast<std::atomic<unsigned>*>(data);}),&frames);gst_object_unref(out);
        session=std::make_shared<ingress::RtspEgressSession>(pipeline,ingress::VideoCodec::H264,media::CodecId::Unknown,a);
        check(gst_element_set_state(pipeline,GST_STATE_PLAYING)!=GST_STATE_CHANGE_FAILURE,"rtsp native play");
    }
    ~RtspNative(){session.reset();gst_element_set_state(pipeline,GST_STATE_NULL);gst_object_unref(pipeline);}
};
template<class F> void awaitCondition(F condition,const char* why,int seconds=5){auto deadline=std::chrono::steady_clock::now()+std::chrono::seconds(seconds);while(std::chrono::steady_clock::now()<deadline){if(condition())return;std::this_thread::sleep_for(10ms);}check(false,why);}
void verifyStore(Store& store,const std::string& channel,int expectedOriginal) {
 std::size_t samples=0,segments=0;for(const auto& segment:store.Segments()){if(segment.channel_id!=channel)continue;++segments;
  const auto b=store.catalog.FindSourceBinding(segment.segment_id);check(b&&b->file_evidence_v2&&!b->file_evidence,"V2 actual segment evidence absent/UNKNOWN");
  const auto& e=*b->file_evidence_v2;for(const auto& sample:e.samples){++samples;check(bool(sample.original_dts_ns)==bool(expectedOriginal),"original DTS presence changed");check(bool(sample.derived_dts_ns)==!bool(expectedOriginal),"derived DTS evidence mismatch");}
  const auto file=store.root/channel/(segment.segment_id+"."+segment.container);int fd=::open(file.c_str(),O_RDONLY|O_NOFOLLOW);std::string error;const bool verified=fd>=0&&recording::VerifyRecordingFileEvidenceFd(fd,*b,&error);if(fd>=0)::close(fd);check(verified,error.c_str());
  std::ofstream binding(file.string()+".binding.json");binding<<recording::SerializeRecordingSourceBindingV1(*b);check(bool(binding),"binding evidence write");
  std::printf("fileEvidenceV2 channel=%s segment=%s samples=%zu mediaScale=%u movieScale=%u mediaDuration=%lld movieDuration=%lld originalDts=%d verified=1\n",channel.c_str(),segment.segment_id.c_str(),e.samples.size(),e.timescale,e.movie_timescale,(long long)e.media_duration,(long long)e.movie_duration,expectedOriginal);
 }check(segments>0&&samples>0,"no actual V2 samples");
}
void role(const std::string& mode,const std::string& file,const std::string& root,const std::string& model){
 auto s=vpService();Loop loop;
 {
  core::StreamRegistry registry(s);core::ResourceGuard guard(16,2);core::SessionManager manager(registry,guard);
  auto request1=request("healthy");request1.query["file"]=file;
  auto hold=manager.AcquireAuxiliaryStream(request1);check(hold.ok,"role acquire");auto observe=std::make_shared<LivePressure>(s);hold.stream->SetValidationObserver(observe);
  std::atomic<unsigned> healthy{0};auto keep=manager.CreateSession(request1,[&](const auto&){++healthy;});check(keep.ok,"healthy start");
  struct Cleanup{core::SessionManager& manager;core::SessionManager::AuxiliaryStreamHandle& hold;~Cleanup(){manager.CloseSession("healthy");if(hold.stream){hold.stream->StopSource();hold.stream->StopAllSubscribers();manager.DiscardAuxiliaryStream(hold);}}}cleanup{manager,hold};
  awaitCondition([&]{return healthy>=3;},"actual input absent");const auto source=hold.stream.get();const auto budget=s->Allocation().service_owner;
  auto runPressure=[&](const std::string& id){observe->target=id;observe->armed=true;awaitCondition([&]{return observe->done.load();},"pressure event absent");check(observe->error.empty(),observe->error.c_str());auto failure=hold.stream->SubscriberMemorySnapshot(id);check(failure&&failure->failure.status==Status::CapExceeded&&failure->failure.boundary==Boundary::ConsumerQueue,"actual role queue attribution");check(!hold.stream->SourceAdmissionFailure(),"consumer failure escalated to Source");check(!hold.stream->SubscriberMemorySnapshot("healthy")->failure,"healthy owner falsely failed");const auto before=healthy.load();awaitCondition([&]{return healthy>before;},"shared Producer stopped by consumer");};
  if(mode=="analysis-live") {
   auto observer=std::make_shared<AnalysisObserver>();analysis::AnalysisSessionService service(manager,observer);AnalysisComposition composition(manager,service,root);analysis::AnalysisProfile profile;profile.explicit_profile_requested=true;profile.allow_rule_profile_override=false;profile.detector_type="yolo";profile.model_path=model;profile.profile_id="vp01";profile.target_fps=2;profile.max_queue_size=2;profile.max_frame_age_ms=1000;profile.adaptive_tuning_enabled=false;
   auto tap=service.AttachAnalysisTap(request1,profile);check(tap.ok,tap.message.c_str());awaitCondition([&]{auto t=service.AnalysisTapSnapshot(tap.tap_id);return t&&t->analyzed_packets>=2&&observer->results>=2;},"real ORT analysis missing",10);
   const auto normal=*service.AnalysisTapSnapshot(tap.tap_id);check(normal.decoder_errors==0&&normal.queue_dropped_frames==0&&normal.stale_queue_dropped_frames==0,"normal analysis loss");
   check(normal.sample_dropped_frames>0,"sampling exclusions missing");
   observer->hold=true;struct ReleaseObserver{std::shared_ptr<AnalysisObserver> p;~ReleaseObserver(){p->Release();}} release{observer};
   awaitCondition([&]{auto t=service.AnalysisTapSnapshot(tap.tap_id);return observer->entered&&t&&t->pending_frames>=1;},"selected queued frame missing");
   runPressure(tap.tap_id);check(service.ProcessAdmissionFailures()==1&&service.ActiveAnalysisTapCount()==0&&observer->failures==1,"analysis gap/failure cleanup");
   check(!observer->timedout&&observer->cancelled>0&&observer->selected>observer->completed&&observer->selected-observer->completed==observer->cancelled,"selected loss/cancellation missing");
   std::printf("analysis selected=%zu completed=%zu selectedUncompleted=%zu queueCancelled=%zu afterFailureTapAbsent=1\n",observer->selected,observer->completed,observer->selected-observer->completed,observer->cancelled);
   const auto failedResults=observer->results.load(),healthyAfterFailure=healthy.load();awaitCondition([&]{return healthy>healthyAfterFailure;},"post-failure producer progress");check(observer->results==failedResults&&!service.AnalysisTapSnapshot(tap.tap_id),"failed tap silently processed more frames");
   auto recovery=service.AttachAnalysisTap(request1,profile);check(recovery.ok&&recovery.tap_id!=tap.tap_id,"new analysis owner missing");const auto before=observer->results.load();awaitCondition([&]{return observer->results>=before+2;},"ORT recovery missing",10);check(service.DetachAnalysisTap(recovery.tap_id),"analysis recovery detach");service.Shutdown();
   std::printf("analysis actualORT=1 normalSampled=%zu normalAnalyzed=%zu normalSamplingExcluded=%zu failureGap=1 manualRecovery=1\n",normal.sampled_frames,normal.analyzed_packets,normal.sample_dropped_frames);
  } else if(mode=="recorder-live") {
   Store store(root);recording::RecordingSessionService recorder(manager,store.catalog,[&]{recording::GStreamerSegmentWriter::Options o{store.root,1000};o.validation_file_evidence_v2=true;o.managed_journal=&store.journal;o.managed_catalog=&store.catalog;o.managed_store_id="probe-store";return std::make_unique<recording::GStreamerSegmentWriter>(o);});
   auto start=recorder.StartChannel("vp01-record","before",request1,true);check(start.ok,start.message.c_str());awaitCondition([&]{return !store.Segments().empty();},"real recording segment missing",8);
   runPressure("recording:vp01-record");check(recorder.ProcessAdmissionFailures()==1,"recording failure not processed");auto stopped=recorder.StopChannel("vp01-record",recording::StopContext::Grace());
   check(stopped.outcome==recording::StopOutcome::Failed&&stopped.joined&&stopped.owner_released&&stopped.writer.accepted_known&&stopped.writer.accepted>0&&stopped.writer.operation_complete&&!stopped.writer.reservation_retained,"recorder failed prefix owner");
   check(stopped.enqueued==stopped.dequeued&&stopped.cancelled==0&&stopped.failed_after_accept==0,"accepted queue prefix lost");
   auto before=store.Segments();std::set<std::string> generation;for(const auto& segment:before)generation.insert(segment.media_epoch_id);
   check(!recorder.StartChannel("vp01-record","unapproved",request1,true).ok,"automatic admission retry allowed");check(recorder.AcknowledgeAdmissionFailure("vp01-record"),"manual ack refused");check(recorder.StartChannel("vp01-record","after",request1,true).ok,"manual recording recovery refused");awaitCondition([&]{return store.Segments().size()>before.size();},"recording recovery segment absent",8);
   auto final=recorder.StopChannel("vp01-record",recording::StopContext::Grace());check(final.Succeeded()&&final.joined&&final.owner_released,"recording recovery cleanup");recorder.JoinOwned();auto after=store.Segments();bool newGeneration=false;for(const auto& segment:after)newGeneration|=!generation.count(segment.media_epoch_id);check(newGeneration,"recording generation reused");verifyStore(store,"vp01-record",1);std::string error;check(store.journal.Finish(&error),error.c_str());std::printf("recording before=%zu after=%zu accepted=%llu finalized=%llu manualRecovery=1 newGeneration=1\n",before.size(),after.size(),(unsigned long long)stopped.writer.accepted,(unsigned long long)stopped.writer.finalized);
  } else if(mode=="webrtc-live") {
   auto application=ingress::MakeWebRtcMediaApplicationAdapter(manager);ingress::WebRtcMediaApplicationRequest input;input.path=request1.path;input.query=request1.query;input.client_id="vp-webrtc";auto session=application->CreateEgressSession();auto start=session->Start(input.client_id,input);check(start.ok,start.message.c_str());
   auto peer=std::make_unique<vp01::Peer>();peer->Negotiate(*session);awaitCondition([&]{peer->Pump(*session);return peer->frames>=3;},"actual native WebRTC decode absent",10);
   runPressure(input.client_id);check(manager.ProcessAdmissionFailures()==1&&manager.ActiveSessionCount()==1,"WebRTC admission session not removed");session->Stop();session->Stop();peer->Stop();peer->Stop();peer.reset();session.reset();
   input.client_id="vp-webrtc-recovered";session=application->CreateEgressSession();check(session->Start(input.client_id,input).ok,"WebRTC manual recovery");peer=std::make_unique<vp01::Peer>();peer->Negotiate(*session);awaitCondition([&]{peer->Pump(*session);return peer->frames>=3;},"WebRTC recovered decode absent",10);std::atomic<bool> race{true};std::thread callback([&]{while(race){session->TakePendingLocalIceCandidates();std::this_thread::yield();}});
   manager.CloseSession(input.client_id);session->Stop();race=false;callback.join();session->Stop();peer->Stop();peer->Stop();peer.reset();session.reset();
   auto invalid=application->CreateEgressSession();auto bad=input;bad.query={{"file","vp01-intentionally-missing.mp4"}};check(!invalid->Start("vp01-start-fail",bad).ok,"Start failure prerequisite");invalid->Stop();invalid->Stop();invalid.reset();
   try {awaitCondition([]{return ingress::webrtc_validation::Drained();},"SDK weak owners remain");}catch(...){ingress::webrtc_validation::Report();throw;}ingress::webrtc_validation::Report();std::printf("webrtc actualNativePeer=1 decodedBeforeAndAfter=1 manualRecovery=1\n");
  } else if(mode=="rtsp-live") {
   auto native=std::make_unique<RtspNative>(s->Allocation());auto r=request1;r.client_id="vp-rtsp";auto created=manager.CreateSession(r,[session=native->session](const auto& p){session->HandleSample(p);},[session=native->session]{session->Stop();});check(created.ok,"RTSP native registration");std::string error;check(native->session->Start(r.client_id,created.stream,&error),error.c_str());awaitCondition([&]{return native->frames>=3;},"RTSP native decode");runPressure(r.client_id);check(manager.ProcessAdmissionFailures()==1,"RTSP failure cleanup");native.reset();created.stream.reset();
   native=std::make_unique<RtspNative>(s->Allocation());r.client_id="vp-rtsp-recovered";created=manager.CreateSession(r,[session=native->session](const auto& p){session->HandleSample(p);});check(created.ok&&native->session->Start(r.client_id,created.stream,&error),"RTSP recovery Start");awaitCondition([&]{return native->frames>=3;},"RTSP recovery decode");manager.CloseSession(r.client_id);native.reset();created.stream.reset();std::printf("rtsp actualNativeBridge=1 decodedBeforeAndAfter=1 manualRecovery=1 networkE2E=0\n");
  } else check(false,"unknown actual role");
  check(source==hold.stream.get()&&hold.stream->packet_allocation().service_owner==budget,"shared Source/Budget changed");check(hold.stream->TotalSubscriberCount()==1,"role left subscription");manager.CloseSession("healthy");hold.stream->StopSource();manager.DiscardAuxiliaryStream(hold);keep.stream.reset();hold.stream.reset();observe.reset();check(registry.ActiveStreamCount()==0&&guard.ActiveSessions()==0&&guard.ActiveStreams()==0,"role owner count leak");
 }
 vpMetricsDrained(s);
}
struct EnvelopeObserver final:core::SharedStream::ValidationObserver {
 std::mutex mu;vp01::Envelope envelope;
 void Input(const core::SharedStream& stream,const media::Packet& p)override{std::lock_guard lock(mu);envelope.Add(stream,p);}
};
void topology(const std::string& file,const std::string& root,const std::string& model){
 auto s=vpService();vp01::RtspFixture fixture;std::printf("fixturePort=%d\n",fixture.port);
 {
  core::StreamRegistry registry(s);core::ResourceGuard guard(10,2);core::SessionManager manager(registry,guard);
  Store store(root);recording::RecordingSessionService recorder(manager,store.catalog,[&]{recording::GStreamerSegmentWriter::Options o{store.root,1000};o.validation_file_evidence_v2=true;o.managed_journal=&store.journal;o.managed_catalog=&store.catalog;o.managed_store_id="probe-store";return std::make_unique<recording::GStreamerSegmentWriter>(o);});
  auto resultObserver=std::make_shared<AnalysisObserver>();analysis::AnalysisSessionService analysis(manager,resultObserver);AnalysisComposition composition(manager,analysis,root);auto webrtc=ingress::MakeWebRtcMediaApplicationAdapter(manager);
  struct Group {media::IngressRequest request;core::SessionManager::AuxiliaryStreamHandle hold;std::shared_ptr<EnvelopeObserver> observer;std::string tap,channel;std::unique_ptr<RtspNative> rtsp;std::shared_ptr<ingress::WebRtcMediaApplicationEgressSession> rtc;std::unique_ptr<vp01::Peer> peer;std::atomic<unsigned> late{0};};
  Group groups[2];
  struct Cleanup {Group* groups;core::SessionManager& manager;analysis::AnalysisSessionService& analysis;recording::RecordingSessionService& recorder;~Cleanup(){for(unsigned i=0;i<2;++i){auto& g=groups[i];manager.CloseSession("late"+std::to_string(i));manager.CloseSession("rtsp"+std::to_string(i));manager.CloseSession("rtc"+std::to_string(i));if(g.rtc)g.rtc->Stop();g.peer.reset();g.rtc.reset();g.rtsp.reset();if(!g.tap.empty())analysis.DetachAnalysisTap(g.tap);if(!g.channel.empty())recorder.StopChannel(g.channel);if(g.hold.stream){g.hold.stream->StopSource();manager.DiscardAuxiliaryStream(g.hold);g.hold.stream.reset();}}}} cleanup{groups,manager,analysis,recorder};
  for(unsigned i=0;i<2;++i){auto& g=groups[i];g.request=request("rtsp"+std::to_string(i));g.request.query=i?std::unordered_map<std::string,std::string>{{"file",file}}:std::unordered_map<std::string,std::string>{{"url",fixture.Url()}};
   g.hold=manager.AcquireAuxiliaryStream(g.request);check(g.hold.ok,"topology acquire");g.observer=std::make_shared<EnvelopeObserver>();g.hold.stream->SetValidationObserver(g.observer);
   g.channel="channel-"+std::to_string(i);auto rec=recorder.StartChannel(g.channel,"vp01-normal",g.request,true);check(rec.ok,rec.message.c_str());
   analysis::AnalysisProfile p;p.explicit_profile_requested=true;p.allow_rule_profile_override=false;p.detector_type="yolo";p.model_path=model;p.profile_id="vp01-"+std::to_string(i);p.target_fps=2;p.max_queue_size=2;p.max_frame_age_ms=1000;p.adaptive_tuning_enabled=false;
   auto tap=analysis.AttachAnalysisTap(g.request,p);check(tap.ok,tap.message.c_str());g.tap=tap.tap_id;
   g.rtc=webrtc->CreateEgressSession();ingress::WebRtcMediaApplicationRequest input;input.path=g.request.path;input.query=g.request.query;input.client_id="rtc"+std::to_string(i);auto start=g.rtc->Start(input.client_id,input);check(start.ok,start.message.c_str());g.peer=std::make_unique<vp01::Peer>();g.peer->Negotiate(*g.rtc);
   g.rtsp=std::make_unique<RtspNative>(s->Allocation());auto created=manager.CreateSession(g.request,[bridge=g.rtsp->session](const auto& p){bridge->HandleSample(p);});std::string error;check(created.ok&&created.stream==g.hold.stream&&g.rtsp->session->Start(g.request.client_id,created.stream,&error),"topology RTSP native");
  }
  check(groups[0].hold.stream!=groups[1].hold.stream&&registry.ActiveStreamCount()==2&&guard.ActiveStreams()==2,"independent 2 Sources");
  awaitCondition([&]{bool ready=true;for(auto& g:groups){g.peer->Pump(*g.rtc);auto tap=analysis.AnalysisTapSnapshot(g.tap);ready&=g.peer->frames>=3&&g.rtsp->frames>=3&&tap&&tap->analyzed_packets>=2;{std::lock_guard lock(g.observer->mu);ready&=g.observer->envelope.rows.size()>=30&&g.observer->envelope.idrs>=2;}}return ready;},"actual eight owners not consuming",10);
  for(auto& g:groups)check(g.hold.stream->TotalSubscriberCount()==4&&g.hold.stream->AnalysisSubscriberCount()==1&&g.hold.stream->RecordingSubscriberCount()==1,"8 subscriptions topology");
  for(unsigned i=0;i<2;++i){auto& g=groups[i];auto r=g.request;r.client_id="late"+std::to_string(i);auto join=manager.CreateSession(r,[&g](const auto&){++g.late;});check(join.ok&&join.stream==g.hold.stream&&!join.stream_created,"latejoin created duplicate Source");check(!manager.CreateSession(r,[](const auto&){}).ok,"duplicate subscription accepted");}
  for(auto& g:groups)check(g.hold.stream->TotalSubscriberCount()==5,"10 simultaneous subscriptions");awaitCondition([&]{return groups[0].late>=3&&groups[1].late>=3;},"latejoin actual replay/consume");
  for(unsigned i=0;i<2;++i){auto& g=groups[i];std::lock_guard lock(g.observer->mu);g.observer->envelope.Write(root+"/source"+std::to_string(i)+".csv");}
  for(unsigned i=0;i<2;++i){auto& g=groups[i];auto stopped=recorder.StopChannel(g.channel,recording::StopContext::Grace());check(stopped.Succeeded()&&stopped.joined&&stopped.owner_released,"normal recording stop");verifyStore(store,g.channel,i?1:0);}
  for(unsigned i=0;i<2;++i){auto& g=groups[i];g.peer->Pump(*g.rtc);auto tap=analysis.AnalysisTapSnapshot(g.tap);check(tap&&tap->decoder_errors==0&&tap->queue_dropped_frames==0&&tap->stale_queue_dropped_frames==0,"normal Analysis loss");
   std::lock_guard lock(g.observer->mu);auto& e=g.observer->envelope;e.Write(root+"/source"+std::to_string(i)+".csv");std::printf("source=%u AUs=%zu peakAU=%llu peakGOP=%llu peakBurst=%.3Lf configs=%llu maxIDRFrames=%llu envelope=%s\n",i,e.rows.size(),(unsigned long long)e.peak_au,(unsigned long long)e.peak_gop,e.peak_burst,(unsigned long long)e.configs,(unsigned long long)e.max_key_interval,e.first_failure.empty()?"PASS":e.first_failure.c_str());std::printf("source=%u originalPtsMissing=%llu originalDtsMissing=%llu\n",i,(unsigned long long)e.missing_original_pts,(unsigned long long)e.missing_original_dts);check(e.first_failure.empty(),e.first_failure.c_str());check(e.idrs>=2&&e.rows.size()>=30,"envelope measurement too short");
   for(const auto& id:{"late"+std::to_string(i),"rtsp"+std::to_string(i),"rtc"+std::to_string(i),g.tap}){auto memory=g.hold.stream->SubscriberMemorySnapshot(id);check(memory&&!memory->failure&&memory->queued.discarded==0&&memory->max_queue_wait_ns<=1000000000ULL,"normal role queue/loss");}
  }
  check(s->Inspect()->cap==33554432&&s->Inspect()->valid,"topology budget");std::printf("topology actualSources=2 actualSubscriptions=8 overlap=10 sourceWorkerShared=1 budgetPeak=%llu\n",(unsigned long long)s->Inspect()->peak);
 }
 vpMetricsDrained(s);
}
void envelopeNegative(const std::string& file){
 auto budget=vpService();Loop loop;
 {core::StreamRegistry registry(budget);core::ResourceGuard guard(2,1);core::SessionManager manager(registry,guard);auto r=request("envelope-negative");r.query["file"]=file;auto hold=manager.AcquireAuxiliaryStream(r);check(hold.ok,"negative source acquire");
  std::atomic<bool> done{false},pass{false};auto created=manager.CreateSession(r,[&](const media::Packet& packet){if(done)return;vp01::Envelope normal;normal.Add(*hold.stream,packet);if(!normal.first_failure.empty()){done=true;return;}auto oversized=packet;oversized.payload.reserve(262145);vp01::Envelope invalid;invalid.Add(*hold.stream,oversized);pass=invalid.first_failure=="AU-capacity";done=true;});
  check(created.ok,"negative source start");awaitCondition([&]{return done.load();},"negative actual source absent");const bool ok=pass;manager.CloseSession(r.client_id);hold.stream->StopSource();manager.DiscardAuxiliaryStream(hold);created.stream.reset();hold.stream.reset();check(ok,"actual capacity violation not rejected");}
 vpMetricsDrained(budget);std::printf("PASS PROFILE_INPUT_INVALID actual allocated capacity > 256KiB\n");
}
#ifndef VP01_ROLES_HELPERS_ONLY
int main(int argc,char** argv){try{check(argc==5,"mode file root model");gst_init(nullptr,nullptr);if(std::string(argv[1])=="envelope-negative")envelopeNegative(argv[2]);else if(std::string(argv[1])=="topology")topology(argv[2],argv[3],argv[4]);else role(argv[1],argv[2],argv[3],argv[4]);check(vp01::peer_cleanup_failures==0,"native peer close was not confirmed");std::printf("PASS VP01 actual-role %s\n",argv[1]);return 0;}catch(const std::exception& e){std::fprintf(stderr,"FAIL VP01 actual-role %s\n",e.what());return 1;}}

#endif
