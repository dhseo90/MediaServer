// 파일 용도: 검증 실행 파일이 명시적으로 생성하는 컨트롤러다. 운영 CLI는 생성하지 않는다.
#define VP01_ROLES_HELPERS_ONLY
#include "vp01_roles.test.cpp"
#undef VP01_ROLES_HELPERS_ONLY
#include "application/media_server_application.h"
#include "vp01_phase_gate.h"
#include <iomanip>
#include "vp01_r05_pressure.h"
#include "vp01_r07_observation.h"
#include "ingress/source_view_application_service.h"
#include "analysis/siglip2_encoder.h"
using Context=media_server::application::ValidationContext;
struct RuntimeObserver final:core::SharedStream::ValidationObserver {
 std::mutex mu;vp01::Envelope envelope;std::shared_ptr<vp05::TargetPressure> pressure;
 std::string target;std::set<std::string> all_sources;
 std::shared_ptr<vp01::StartupEvents> startup;std::string sourceKey;
 explicit RuntimeObserver(std::shared_ptr<Service> s,std::shared_ptr<vp01::StartupEvents> e,std::string key):pressure(std::make_shared<vp05::TargetPressure>(std::move(s))),startup(std::move(e)),sourceKey(std::move(key)){}
 void Bind(const media::Packet& p,const std::string& sub={}){vp05::request={sourceKey,p.observation?p.observation->source_generation:"",sub,p.observation?p.observation->ordinal:0};}
 void Input(const core::SharedStream& stream,const media::Packet& p)override {
  vp05::dispatch.Producer(sourceKey);Bind(p);if(p.observation)vp05::Source(p.observation->source_generation,sourceKey);if(p.observation)startup->Add("source-first-packet",sourceKey+":"+p.observation->source_generation,"ordinal="+std::to_string(p.observation->ordinal)+" bytes="+std::to_string(p.payload.size()),true);
  std::lock_guard lock(mu);envelope.Add(stream,p);
 }
 void BeforeEnqueue(const core::SharedStream&,const std::string& id,const media::Packet& p)override {Bind(p,id);}
 void EnqueueReturned(const core::SharedStream& stream,const std::string& id)override {
  auto p=std::atomic_load(&pressure);if(id==p->subscription&&p->returned&&!p->dispatched){auto m=stream.SubscriberMemorySnapshot(id);if(m)p->failure=m->failure;p->dispatched=true;}
  vp05::request.subscription.clear();
 }
 void SourceFailed(const core::SharedStream&,const core::SharedStream::AdmissionFailure& value)override{auto p=std::atomic_load(&pressure);p->failure=value;p->dispatched=true;}
 bool Done()const{return std::atomic_load(&pressure)->dispatched;}
 core::SharedStream::AdmissionFailure Failure()const{return std::atomic_load(&pressure)->failure;}
 void Arm(std::string id,int kind){
  std::atomic_store(&vp05::reserve_observer,std::shared_ptr<vp05::ReserveObserver>{});vp05::dispatch.Arm(sourceKey,all_sources);
  auto next=std::make_shared<vp05::TargetPressure>(std::atomic_load(&pressure)->service);std::string generation;{std::lock_guard lock(mu);generation=envelope.generation;}
  next->Arm(sourceKey,generation,id,kind==2);target=std::move(id);std::atomic_store(&pressure,next);std::atomic_store(&vp05::reserve_observer,std::static_pointer_cast<vp05::ReserveObserver>(next));
 }
};
class Controller final:public media_server::application::ValidationController {
 struct Group {media::IngressRequest request;core::SessionManager::AuxiliaryStreamHandle hold;std::shared_ptr<RuntimeObserver> observer;
  vp06::Ticket recording_ticket;vp06::ReadyState normal_recording;std::size_t normal_segments=0;std::size_t normal_begin=0;std::string tap,channel,generation;std::unique_ptr<RtspNative> rtsp;std::shared_ptr<ingress::WebRtcMediaApplicationEgressSession> rtc;std::unique_ptr<vp01::Peer> peer;std::atomic<unsigned> late{0};};
 Group groups[2];std::unique_ptr<vp01::StartupTrace> startup;std::unique_ptr<vp01::RtspFixture> fixture;std::unique_ptr<ingress::WebRtcMediaApplicationService> media;
 std::filesystem::path root;std::string file,model,run;std::shared_ptr<Service> budget;const void* state{};vp01::PhaseGate gates;
 std::uint64_t phase_started=0,normal_started=0;unsigned phase=0,consumer=0;bool recovered=false,stopping=false;std::ofstream journal;
 std::vector<std::string> oldGenerations;std::size_t recordingAccepted=0;
 void Event(const char* status,const std::string& detail="") {journal<<"{\"runId\":"<<std::quoted(run)<<",\"phase\":"<<phase<<",\"status\":"<<std::quoted(status)<<",\"monoNs\":"<<vp01::Mono()<<",\"budgetState\":"<<std::quoted(std::to_string(reinterpret_cast<std::uintptr_t>(state)))<<",\"detail\":"<<std::quoted(detail)<<"}\n";journal.flush();check(bool(journal),"phase evidence I/O");}
 void Enter(unsigned p){phase=p;phase_started=vp01::Mono();gates.Enter(p);Event("RUNNING");}
 void Pass(){gates.Pass(phase);Event("PASS");}
 void Healthy(Context& c){auto b=c.admission->Inspect();check(b&&b->valid&&b->cap==33554432&&b->used<=b->cap&&state==c.admission->Allocation().service_owner.get(),"global budget identity/bound");}
 void Build(Context& c){
  for(unsigned i=0;i<2;++i){auto& g=groups[i];g.request=request("rtsp"+std::to_string(i));g.request.query=i?std::unordered_map<std::string,std::string>{{"file",file}}:std::unordered_map<std::string,std::string>{{"url",fixture->Url()}};
   g.hold=c.sessions.AcquireAuxiliaryStream(g.request);check(g.hold.ok,"runtime source acquire");g.observer=std::make_shared<RuntimeObserver>(budget,startup->events,g.hold.stream_key);g.hold.stream->SetValidationObserver(g.observer);
   g.channel=std::to_string(9100+i);startup->events->Add("recording-source-start",g.hold.stream_key);
   if(!recovered){std::ostringstream body;body<<"{\"sourceId\":"<<std::quoted(g.channel)<<",\"displayName\":\"VP01 verification\",\"kind\":"<<std::quoted(i?"file":"rtsp")<<","<<(i?"\"file\":" : "\"rtspUrl\":")<<std::quoted(i?file:fixture->Url())<<",\"enabled\":true,\"recording\":{\"enabled\":true,\"continuousMaxBytes\":268435456,\"continuousMaxAgeMs\":3600000,\"eventMaxBytes\":268435456,\"eventMaxAgeMs\":3600000,\"revision\":1}}";
    const auto registered=ingress::SourceViewApplicationService::Instance().UpsertSource(g.channel,body.str());check(registered.status==200||registered.status==201,registered.body.c_str());
   }else{check(c.recording.AcknowledgeAdmissionFailure(g.channel),"recording manual acknowledgment");auto rec=c.recording.StartChannel(g.channel,"recovered",g.request,true);check(rec.ok,rec.message.c_str());}g.recording_ticket=vp06::Bind(vp06::readiness.Snapshot(g.channel));check(!g.hold.stream->SourceAdmissionFailure(),"startup Source admission failure");startup->events->Add("recording-source-ready",g.hold.stream_key,"running="+std::to_string(g.hold.stream->IsSourceRunning()));
   analysis::AnalysisProfile p;p.explicit_profile_requested=true;p.allow_rule_profile_override=false;p.detector_type="yolo";p.model_path=model;p.profile_id="vp01-"+std::to_string(i);p.target_fps=2;p.max_queue_size=2;p.max_frame_age_ms=1000;p.adaptive_tuning_enabled=false;
   auto tap=c.analysis.AttachAnalysisTap(g.request,p);check(tap.ok,tap.message.c_str());g.tap=tap.tap_id;
   g.rtc=media->CreateEgressSession();ingress::WebRtcMediaApplicationRequest input;input.path=g.request.path;input.query=g.request.query;input.client_id="rtc"+std::to_string(i);auto started=g.rtc->Start(input.client_id,input);check(started.ok,started.message.c_str());g.peer=std::make_unique<vp01::Peer>();g.peer->Negotiate(*g.rtc);
   g.rtsp=std::make_unique<RtspNative>(budget->Allocation());auto created=c.sessions.CreateSession(g.request,[bridge=g.rtsp->session,events=startup->events,key=g.hold.stream_key](const auto& p){events->Add("shared-first-delivery",key+":"+(p.observation?p.observation->source_generation:"UNKNOWN"),"consumer=rtsp",true);bridge->HandleSample(p);},[bridge=g.rtsp->session]{bridge->Stop();});std::string error;check(created.ok&&created.stream==g.hold.stream&&g.rtsp->session->Start(g.request.client_id,created.stream,&error),"runtime RTSP native owner");
  }for(auto& g:groups)g.observer->all_sources={groups[0].hold.stream_key,groups[1].hold.stream_key};check(c.registry.ActiveStreamCount()==2&&groups[0].hold.stream!=groups[1].hold.stream,"runtime independent sources");
 }
 bool Consuming(Context& c){bool ready=true;for(auto& g:groups){if(g.peer&&g.rtc)g.peer->Pump(*g.rtc);auto t=c.analysis.AnalysisTapSnapshot(g.tap);ready&=g.peer&&g.peer->frames>=3&&g.rtsp&&g.rtsp->frames>=3&&t&&t->analyzed_packets>=2;
   std::lock_guard lock(g.observer->mu);ready&=g.observer->envelope.rows.size()>=30&&g.observer->envelope.idrs>=2;g.generation=g.observer->envelope.generation;}return ready;}
 bool RecordingReady(Context& c,bool expired=false){bool ready=true;for(auto& g:groups){
   check(!g.hold.stream->SourceAdmissionFailure(),"recording readiness: SOURCE_ADMISSION_FAILED");
   const auto snap=vp06::readiness.Snapshot(g.channel);const auto d=vp06::Evaluate(snap,g.recording_ticket,g.hold.stream_key,g.generation,expired);
   if(d.failed)throw std::runtime_error("recording readiness channel="+g.channel+" reason="+d.reason);
   if(d.ready)check(c.recording.IsChannelRecording(g.channel),"recording readiness: PRODUCT_OWNER_STATE_MISMATCH");ready&=d.ready;
  }return ready;}
 std::size_t Segments(Context& c,const std::string& channel){std::size_t n=0;for(const auto& id:c.catalog.FinalizedSegmentIdsForStartup()){auto s=c.catalog.FindSegmentV2ById(id);if(s&&s->channel_id==channel)++n;}return n;}
 void Normal(Context& c){check(RecordingReady(c),"normal recording readiness lost");for(auto& g:groups){check(g.hold.stream->TotalSubscriberCount()==4&&!g.hold.stream->SourceAdmissionFailure(),"normal owner count/failure");auto t=c.analysis.AnalysisTapSnapshot(g.tap);check(t&&t->decoder_errors==0&&t->queue_dropped_frames==0&&t->stale_queue_dropped_frames==0,"normal Analysis loss");for(const auto& id:{g.request.client_id,"rtc"+g.request.client_id.substr(4),g.tap,"recording:"+g.channel}){auto m=g.hold.stream->SubscriberMemorySnapshot(id);check(m&&!m->failure&&m->queued.discarded==0&&m->max_queue_wait_ns<=1000000000ULL,"normal admission/loss/latency");}}
  for(const auto& owner:budget->Allocation().telemetry->Owners())check(owner->Inspect().rejected==0,"normal allocation rejected");}
 void CloseGroup(Context& c,unsigned i){auto& g=groups[i];c.sessions.CloseSession("late"+std::to_string(i));c.sessions.CloseSession("rtsp"+std::to_string(i));c.sessions.CloseSession("rtc"+std::to_string(i));if(g.rtc)g.rtc->Stop();g.peer.reset();g.rtc.reset();g.rtsp.reset();if(!g.tap.empty())c.analysis.DetachAnalysisTap(g.tap);
  if(!g.channel.empty()){const auto r=c.recording.StopChannel(g.channel,recording::StopContext::Grace());check(r.joined&&r.owner_released&&r.writer.operation_complete&&!r.writer.reservation_retained,"recording terminal owner/prefix");recordingAccepted+=r.writer.accepted;}
  if(g.hold.stream){g.hold.stream->StopSource();g.hold.stream->StopAllSubscribers();c.sessions.DiscardAuxiliaryStream(g.hold);g.hold.stream.reset();}g.observer.reset();g.channel.clear();g.tap.clear();}
 void VerifyRecordings(Context& c,bool normal=false){std::size_t segments=0;std::set<std::string> generations[2];for(const auto& id:c.catalog.FinalizedSegmentIdsForStartup()){auto segment=c.catalog.FindSegmentV2ById(id);if(!segment||(segment->channel_id!="9100"&&segment->channel_id!="9101"))continue;
   const auto binding=c.catalog.FindSourceBinding(id);check(binding&&binding->file_evidence_v2&&!binding->file_evidence,"runtime V2 UNKNOWN");const auto& e=*binding->file_evidence_v2;std::string error;check(recording::ValidateRecordingSourceBindingForSegment(*binding,*segment,&error),error.c_str());
   const auto path=root/"recordings"/segment->channel_id/(id+"."+segment->container);int fd=::open(path.c_str(),O_RDONLY|O_NOFOLLOW);const bool ok=fd>=0&&recording::VerifyRecordingFileEvidenceFd(fd,*binding,&error);if(fd>=0)::close(fd);check(ok,error.c_str());
   const unsigned source=segment->channel_id=="9100"?0:1;for(const auto& sample:e.samples)check(bool(sample.original_dts_ns)==bool(source)&&bool(sample.derived_dts_ns)==!bool(source),"runtime original/derived DTS");generations[source].insert(binding->source_generation);
   std::ofstream out(root/("binding-"+id+".json"));out<<recording::SerializeRecordingSourceBindingV1(*binding);check(bool(out),"runtime binding output");++segments;}
  check(segments>0&&generations[0].size()==(normal?1:2)&&generations[1].size()==(normal?1:2)&&(normal?(vp05::Accepted("9100")>0&&vp05::Accepted("9101")>0):recordingAccepted>0),"recording prefix/generation coverage");Event("OBSERVED","V2 actual segments="+std::to_string(segments));}
public:
 explicit Controller(const std::filesystem::path& path):root(path),file(std::getenv("MEDIA_SERVER_VP01_FILE")),model(std::getenv("MEDIA_SERVER_VP01_MODEL")),run(std::getenv("MEDIA_SERVER_TEST_EXTERNAL_OWNER_RUN")),journal(root/"phases.jsonl"){}
 void Ready(Context& c)override{try{budget=c.admission;state=budget->Allocation().service_owner.get();Enter(1);check(std::getenv("MEDIA_SERVER_VP01_DEFAULT_DISABLED_VERIFIED")&&std::string(std::getenv("MEDIA_SERVER_VP01_DEFAULT_DISABLED_VERIFIED"))=="1","default disabled prelaunch observation missing");Pass();Enter(2);Healthy(c);check(budget->validation_vp01(),"explicit VP01 absent");Pass();Enter(3);startup=std::make_unique<vp01::StartupTrace>();fixture=std::make_unique<vp01::RtspFixture>(true,startup->events);media=ingress::MakeWebRtcMediaApplicationAdapter(c.sessions);Build(c);}catch(const std::exception& e){gates.Fail(e.what());Event("FAIL",e.what());throw;}}
 bool Tick(Context& c)override{try{Healthy(c);const bool expired=vp01::Mono()-phase_started>=90000000000ULL;if((phase==3||phase==10)&&expired)RecordingReady(c,true);check(!expired,"phase deadline");
  if(phase==3){const bool media_ready=Consuming(c);const bool recording_ready=RecordingReady(c);if(!media_ready||!recording_ready)return true;Normal(c);for(auto& g:groups)startup->events->Add("controller-source-ready",g.hold.stream_key,"generation="+g.generation);Pass();Enter(4);normal_started=vp01::Mono();for(auto& g:groups){std::lock_guard lock(g.observer->mu);g.normal_begin=g.observer->envelope.rows.size();g.normal_recording=vp06::readiness.Snapshot(g.channel);g.normal_segments=Segments(c,g.channel);}}
  else if(phase==4){Consuming(c);Normal(c);if(vp01::Mono()-normal_started<30000000000ULL)return true;for(unsigned i=0;i<2;++i){auto& g=groups[i];std::lock_guard lock(g.observer->mu);auto& e=g.observer->envelope;e.Write((root/("normal-source"+std::to_string(i)+".csv")).string());check(e.first_failure.empty(),e.first_failure.c_str());check(e.rows.size()>=g.normal_begin+450&&e.rows.back().pts-e.rows[g.normal_begin].pts+66666667LL>=30000000000LL,"normal 30-second AU/PTS coverage");Event("OBSERVED","source="+std::to_string(i)+" normalAUs="+std::to_string(e.rows.size()-g.normal_begin)+" generation="+e.generation);}for(auto& g:groups){check(vp06::NormalProgress(g.normal_recording,vp06::readiness.Snapshot(g.channel)),"normal recording accepted/rejected delta");check(Segments(c,g.channel)>g.normal_segments,"normal recording finalization absent");}VerifyRecordings(c,true);Event("OBSERVED","normal recording accepted RTSP="+std::to_string(vp05::Accepted("9100"))+" File="+std::to_string(vp05::Accepted("9101")));Pass();Enter(5);for(unsigned i=0;i<2;++i){auto& g=groups[i];auto r=g.request;r.client_id="late"+std::to_string(i);auto a=c.sessions.CreateSession(r,[&g](const auto&){++g.late;});check(a.ok&&a.stream==g.hold.stream&&!a.stream_created&&!c.sessions.CreateSession(r,[](const auto&){}).ok,"late join/duplicate registration");}}
  else if(phase==5){if(groups[0].late<3||groups[1].late<3)return true;for(auto& g:groups)check(g.hold.stream->TotalSubscriberCount()==5,"10 subscriptions");for(unsigned i=0;i<2;++i)c.sessions.CloseSession("late"+std::to_string(i));Pass();Enter(6);groups[0].observer->Arm("rtsp0",1);}
  else if(phase==6||phase==7){auto& g=groups[0];if(!g.observer->Done())return true;auto pressure=g.observer->pressure;
   const bool target=pressure->requested&&pressure->returned&&pressure->result==Status::CapExceeded;
   const bool published=g.observer->Failure().status==Status::CapExceeded&&g.observer->Failure().boundary==Boundary::ConsumerQueue;
   const bool producer=!g.hold.stream->SourceAdmissionFailure(),other=!groups[1].hold.stream->SourceAdmissionFailure();
   const bool released=pressure->metrics->Inspect().used==0&&!pressure->owner.payload.capacity();
   const bool removed=!g.hold.stream->SubscriberMemorySnapshot(g.observer->target);
   bool ownerDrained=true;for(const auto& m:budget->Allocation().telemetry->Owners())if(m->name=="queue:"+g.observer->target||m->name=="callback-copy:"+g.observer->target){const auto v=m->Inspect();ownerDrained&=v.valid&&v.used==0&&v.reserved==0&&v.committed==0&&v.live==0;}
   check(ownerDrained,"previous target queue/callback owner retained");
   vp05::Log("{\"kind\":\"consumer-conjuncts\",\"phase\":"+std::to_string(phase)+",\"target\":"+vp05::Q(g.observer->target)+",\"sourceGeneration\":"+vp05::Q(g.generation)+",\"targetCapExceeded\":"+std::to_string(target)+",\"failurePublished\":"+std::to_string(published)+",\"producerReturned\":"+std::to_string(producer)+",\"otherSourceUnaffected\":"+std::to_string(other)+",\"pressureReleased\":"+std::to_string(released)+",\"subscriberRemoved\":"+std::to_string(removed)+","+vp05::Budget(*budget->Inspect())+"}");
   check(!vp05::dispatch.timedout,"dispatch barrier deadline");check(pressure->error.empty(),pressure->error.c_str());check(target,"target allocation did not return actual CapExceeded");check(published,"target failure publication missing");check(producer,"target consumer escaped to source");check(other,"unrelated source failure");check(released,"pressure retained");check(removed,"target service cleanup pending");
   Event("OBSERVED","failureId="+std::to_string(g.observer->Failure().mono_ns)+" owner="+g.observer->target+" requestedBytes="+std::to_string(pressure->bytes));
   if(phase==6){Pass();Enter(7);}if(++consumer<4){const std::string ids[]={"rtsp0","rtc0",g.tap,"recording:"+g.channel};g.observer->Arm(ids[consumer],1);return true;}
   Pass();Enter(8);groups[1].observer->Arm({},2);}
  else if(phase==8){auto& g=groups[1];if(!g.observer->Done())return true;check(g.observer->pressure->error.empty()&&g.observer->Failure().status==Status::CapExceeded&&g.observer->Failure().boundary==Boundary::SourceCache,"source cache failure scope");check(!groups[0].hold.stream->SourceAdmissionFailure(),"unrelated source cache failure");Event("OBSERVED","failureId="+std::to_string(g.observer->Failure().mono_ns)+" source="+g.generation);Pass();Enter(9);for(auto& x:groups)check(x.observer->pressure->metrics->Inspect().used==0,"pressure retained");Pass();Enter(10);for(auto& x:groups)oldGenerations.push_back(x.generation);for(unsigned i=0;i<2;++i)CloseGroup(c,i);check(c.registry.ActiveStreamCount()==0&&budget->Inspect()->used==0,"pre-recovery owners");check(!recovered,"duplicate recovery");recovered=true;Build(c);}
  else if(phase==10){const bool media_ready=Consuming(c);const bool recording_ready=RecordingReady(c);if(!media_ready||!recording_ready)return true;for(unsigned i=0;i<2;++i)check(!groups[i].generation.empty()&&groups[i].generation!=oldGenerations[i],"source generation reused");Pass();Enter(11);for(unsigned i=0;i<2;++i){c.sessions.CloseSession("rtsp"+std::to_string(i));groups[i].rtsp.reset();}std::ofstream out(root/"network-ready.json");out<<"{\"rtspPort\":"<<app::GetAppConfig().rtsp_listen_port<<",\"fixturePort\":"<<fixture->port<<",\"route\":"<<std::quoted(app::GetAppConfig().stream_route)<<"}";check(bool(out),"network request output");}
  else if(phase==11){for(auto& g:groups)g.peer->Pump(*g.rtc);if(std::filesystem::exists(root/"network-fail"))throw std::runtime_error("network gate failure");if(!std::filesystem::exists(root/"network-pass"))return true;Pass();Enter(12);for(unsigned i=0;i<2;++i){auto t=c.analysis.AnalysisTapSnapshot(groups[i].tap);check(t&&t->analyzed_packets>=2&&t->queue_dropped_frames==0&&t->stale_queue_dropped_frames==0,"recovered ORT/loss");CloseGroup(c,i);}VerifyRecordings(c);{analysis::Siglip2Encoder encoder(std::getenv("MEDIA_SERVER_VP01_SIGLIP_MODEL"));check(encoder.InspectText("VP01 CAMERA").encoder_text=="vp01 camera","GLib actual normalization owner");check(encoder.TokenizeText("camera").size()==64,"GLib actual tokenizer owner");}Pass();Enter(13);check(c.registry.ActiveStreamCount()==0&&c.sessions.ActiveSessionCount()==0&&c.analysis.ActiveAnalysisTapCount()==0&&c.recording.ActiveChannelCount()==0,"runtime service owner closure");vpMetricsDrained(budget);awaitCondition([]{return ingress::webrtc_validation::Drained();},"WebRTC SDK owner closure");check(vp01::peer_cleanup_failures==0,"peer cleanup unconfirmed");ingress::webrtc_validation::Report();Pass();Enter(14);return false;}
  return true;
 }catch(const std::exception& e){gates.Fail(e.what());Event("FAIL",e.what());throw;}}
 void Stopping(Context& c)override{vp05::dispatch.Release();if(stopping)return;stopping=true;std::string cleanup_error;for(unsigned i=0;i<2;++i)try{CloseGroup(c,i);}catch(const std::exception& e){if(cleanup_error.empty())cleanup_error=e.what();}fixture.reset();media.reset();std::atomic_store(&vp05::reserve_observer,std::shared_ptr<vp05::ReserveObserver>{});vp05::Write((root/"request-recording.jsonl").string());vp06::readiness.Write((root/"recording-readiness.jsonl").string(),run);if(startup){startup->events->Write((root/"startup.jsonl").string());startup.reset();}Event("CONTROLLER_STOPPED");std::ofstream out(root/"controller.json");out<<"{\"phases\":[";for(unsigned i=0;i<14;++i){if(i)out<<',';out<<std::quoted(gates.state[i]);}out<<"],\"firstFailure\":"<<std::quoted(gates.first_failure)<<",\"runtimeExternalAndCleanupPending\":true}";if(!cleanup_error.empty())throw std::runtime_error(cleanup_error);}
};
#ifndef VP05_COMPONENT_ONLY
int main(int argc,char** argv){try{const auto* root=std::getenv("MEDIA_SERVER_VP01_OUTPUT");check(root&&std::getenv("MEDIA_SERVER_VP01_FILE")&&std::getenv("MEDIA_SERVER_VP01_MODEL")&&std::getenv("MEDIA_SERVER_TEST_EXTERNAL_OWNER_RUN"),"validation environment");
 check(!app::GetAppConfig().packet_admission.global_capacity_bytes&&!app::GetAppConfig().packet_admission.validation_vp01,"production admission enabled");setenv("MEDIA_SERVER_VP01_DEFAULT_DISABLED_VERIFIED","1",1);Controller controller(root);return media_server::application::RunMediaServerValidationApplication(argc,argv,controller);
}catch(const std::exception& e){std::fprintf(stderr,"[vp01-controller-first-failure] %s\n",e.what());return 1;}}

#endif
