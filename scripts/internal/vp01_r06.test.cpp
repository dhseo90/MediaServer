// 파일 용도: 독립 소스와 공유 경로가 포함된 R06 구성요소 검사를 실행한다.
#define VP05_COMPONENT_ONLY
#include "vp01_runtime_controller.cpp"
#undef VP05_COMPONENT_ONLY
#include "recording/recording_runtime_composition.h"
struct ControlledSource final:core::SourceWorker {
 media::SourceSpec spec_;media::StreamDescriptor descriptor;bool running=false;
 ControlledSource(media::SourceSpec s,media::StreamDescriptor d):spec_(std::move(s)),descriptor(std::move(d)){}
 const media::SourceSpec& source_spec()const override{return spec_;}
 bool Start(const std::shared_ptr<core::SharedStream>& stream,std::string*)override{stream->SetDescriptor(descriptor);running=true;return true;}
 bool IsRunning()const override{return running;}void Stop()override{running=false;}
};
inline std::atomic<unsigned> readiness_cleanup_failures{0};
// 등록 소스마다 고유한 정규 위치가 필요하다. 승인된 미디어 바이트를 보존하고
// 이 fixture가 소유한 하드 링크만 제거한다.
struct ReadySourceLocator {
 std::filesystem::path path;
 ReadySourceLocator(const std::string& input,const std::string& channel):path(std::filesystem::path(input).parent_path()/("r07-source-"+channel+".mp4")){std::filesystem::create_hard_link(input,path);}
 ~ReadySourceLocator(){std::error_code error;if(!std::filesystem::remove(path,error)||error){++readiness_cleanup_failures;std::fprintf(stderr,"FAIL readiness source link cleanup\n");}}
};
struct ReadyStore {
 std::filesystem::path root;recording::RecordingRuntimeStorage storage;recording::RecordingCatalog& catalog;
 static recording::RecordingCatalog& Open(recording::RecordingRuntimeStorage& s){std::string error;check(s.Open(&error),error.c_str());return s.catalog();}
 explicit ReadyStore(std::filesystem::path p):root(std::move(p)),storage(root),catalog(Open(storage)){}
 ~ReadyStore(){std::string error;if(!storage.Finish(&error)){++readiness_cleanup_failures;std::fprintf(stderr,"FAIL readiness Store closure: %s\n",error.c_str());}}
};
struct ReadyFixture {
 std::string channel,file,epoch="epoch-1",generation;std::uint64_t ordinal=0;bool invalid_writer=false,registered=false;
 ReadySourceLocator locator;
 std::shared_ptr<Service> service=vpService();core::StreamRegistry registry{service};core::ResourceGuard guard{8,2};core::SessionManager manager{registry,guard};
 ReadyStore store;recording::RetentionCoordinator retention;std::unique_ptr<recording::RecordingSessionService> recorder;
 core::SessionManager::AuxiliaryStreamHandle hold;media::IngressRequest req;Encoded& input;
 ReadyFixture(std::string id,const std::string& f,const std::filesystem::path& root,Encoded& encoded,bool policy=true,bool badwriter=false,std::uint64_t expected_segment_bytes=64ULL*1024*1024):channel(std::move(id)),file(f),generation("r06-source-"+channel),invalid_writer(badwriter),locator(f,channel),store(root),retention(store.catalog,[&](auto* bytes,auto*){*bytes=std::filesystem::space(store.root).available;return true;},[&](const auto& p,auto* e){return recording::RemoveContainedMediaFile(store.root,p,e);},{0,expected_segment_bytes,root}),input(encoded){
  file=locator.path.string();
  std::string error;req=request();req.query={{"file",file}};hold=manager.AcquireAuxiliaryStream(req);check(hold.ok,"controlled source acquire");check(hold.stream->StartSource(std::make_unique<ControlledSource>(hold.source_spec,input.descriptor),&error),error.c_str());
  auto body=std::string("{\"sourceId\":")+vp05::Q(channel)+",\"displayName\":\"R06 readiness\",\"kind\":\"file\",\"file\":"+vp05::Q(file)+",\"enabled\":true}";
  auto reg=ingress::SourceViewApplicationService::Instance().UpsertSource(channel,body);check(reg.status>=200&&reg.status<300,reg.body.c_str());registered=true;
  if(policy)check(retention.UpdateChannelPolicy(channel,{268435456,3600000,268435456,3600000},&error),error.c_str());
  recorder=std::make_unique<recording::RecordingSessionService>(manager,store.catalog,[&]{auto o=store.storage.WriterOptions(invalid_writer?0:1000);o.validation_file_evidence_v2=true;
   o.admit_segment=[&](const auto& id,std::uint64_t bytes){auto d=retention.AdmitContinuousWrite(id,bytes,0);vp05::Log("{\"kind\":\"readiness-retention\",\"channel\":"+vp05::Q(id)+",\"allowed\":"+std::to_string(d.allowed)+",\"reason\":"+vp05::Q(d.message)+"}");return recording::SegmentAdmissionDecision{d.allowed,d.start_new_epoch,d.reserved_bytes};};
   o.complete_reservation=[&](const auto& id,recording::ReservationCompletion c){if(c.disposition==recording::ReservationDisposition::Release){retention.CompleteContinuousWrite(id,c.bytes);return true;}return retention.RetainFailedContinuousWrite(id);};return std::make_unique<recording::GStreamerSegmentWriter>(o);});
  Start();
 }
 void Start(){auto start=recorder->StartChannel(channel,epoch,req,true);check(start.ok,start.message.c_str());}
 vp06::ReadyState State(){return vp06::readiness.Snapshot(channel);}
 vp06::ReadyState Feed(std::size_t index){auto p=media::MakePacket(service->Allocation());const auto& src=input.packets.at(index);p=src; check(p.payload.size()==src.payload.size()&&!p.payload.get_allocator().enabled(),"empty Packet allocator propagation"); // regression: libc++ may return nullptr before replacing this allocator
  auto admitted=media::MakePacket(service->Allocation());admitted.kind=src.kind;admitted.codec=src.codec;admitted.track_id=src.track_id;admitted.is_key_frame=src.is_key_frame;admitted.pts=src.pts;admitted.dts=src.dts;admitted.payload.assign(src.payload.begin(),src.payload.end());admitted.observation=src.observation;admitted.observation->source_generation=generation;admitted.observation->ordinal=++ordinal;
  vp05::Source(generation,hold.stream_key);hold.stream->FanOut(admitted);return vp06::readiness.Wait(channel,[&](const auto& s){return s.ordinal==ordinal&&s.event=="PACKET_RETURNED"||s.failed;},vp06::Clock::now()+std::chrono::seconds(2));
 }
 recording::RecorderStopResult Stop(){auto r=recorder->StopChannel(channel,recording::StopContext::Grace());check(r.joined&&r.owner_released,"readiness fixture stop owner");return r;}
 ~ReadyFixture(){vp06::before_packet={};if(recorder){recorder->StopAll();recorder->JoinOwned();recorder.reset();}if(hold.stream){hold.stream->StopSource();manager.DiscardAuxiliaryStream(hold);hold.stream.reset();}if(registered){auto r=ingress::SourceViewApplicationService::Instance().DisableSource(channel);if(r.status<200||r.status>=300){++readiness_cleanup_failures;std::fprintf(stderr,"FAIL readiness source disable: %s\n",r.body.c_str());}}}
};

void VerifyReadyFiles(ReadyFixture& f,const std::vector<std::uint64_t>& expected,std::size_t expected_segments){
 std::vector<std::uint64_t> actual;std::size_t segments=0;std::string error;auto state=f.State();
 for(const auto& id:f.store.catalog.FinalizedSegmentIdsForStartup()){
  auto segment=f.store.catalog.FindSegmentV2ById(id);auto binding=f.store.catalog.FindSourceBinding(id);
  check(segment&&binding&&binding->file_evidence_v2,"actual V2 catalog/file evidence");
  check(segment->channel_id==f.channel&&binding->source_generation==f.generation&&segment->media_epoch_id==state.recording_generation,"recording/source/generation metadata");
  check(recording::ValidateRecordingSourceBindingForSegment(*binding,*segment,&error),error.c_str());
  auto path=f.store.root/f.channel/(id+"."+segment->container);int fd=::open(path.c_str(),O_RDONLY|O_NOFOLLOW);bool valid=fd>=0&&recording::VerifyRecordingFileEvidenceFd(fd,*binding,&error);if(fd>=0)::close(fd);check(valid,error.c_str());
  for(const auto& sample:binding->file_evidence_v2->samples){check(sample.original_dts_ns.has_value()&&!sample.derived_dts_ns.has_value(),"actual encoded original DTS preservation");actual.push_back(sample.ordinal);}
  ++segments;
 }
 std::sort(actual.begin(),actual.end());check(actual==expected&&segments==expected_segments,"accepted ordinals equal actual MP4 sample prefix");
 std::printf("PASS native V2 channel=%s samples=%zu segments=%zu exactAcceptedOrdinals=1\n",f.channel.c_str(),actual.size(),segments);
}
void progressionCases(const std::string& file,const std::filesystem::path& root){
 auto encoded=Encode(20,false,false,160,90,10,10,"avc");
 {ReadyFixture f("9701",file,root/"reservation-boundary",encoded,true,false,1);
  auto first=f.Feed(0);check(first.accepted==1,"tiny reservation first key accepted");auto delta=f.Feed(1);
  check(delta.accepted==1&&delta.rejected==first.rejected+1&&!delta.failed,"storage close rejects delta without input failure");
  bool boundary=false,closed=false;for(const auto& e:vp07::States())if(e.channel==f.channel){
   if(e.event=="STORAGE_BOUNDARY"&&e.ordinal==2)boundary=e.open&&e.reservation&&e.reserved==e.overhead+encoded.packets[0].payload.size()&&e.written==encoded.packets[0].payload.size()&&e.payload>0;
   if(e.event=="FINALIZE_END"&&e.ordinal==2)closed=!e.open&&e.reason=="STORAGE_RESERVATION_EXHAUSTED"&&e.finalized==1&&!e.input_failed&&!e.operation_failed&&!e.recovery;
  }check(boundary&&closed,"actual storage capacity cause and successful prefix finalization");
  auto resumed=f.Feed(10);check(resumed.accepted==2&&resumed.rejected==delta.rejected,"next actual IDR restarts segment");auto stopped=f.Stop();check(stopped.Succeeded()&&stopped.writer.accepted==2&&stopped.writer.finalized==2&&stopped.writer.operation_complete&&!stopped.writer.reservation_retained,"tiny reservation two finalized segments");VerifyReadyFiles(f,{1,3},2);
  std::printf("PASS R06 causal reproduction reserved=%zu overhead=1048576 payload=%zu delta=%zu accepted=2 rejected=1 finalized=2\n",1048576+encoded.packets[0].payload.size(),encoded.packets[0].payload.size(),encoded.packets[1].payload.size());
 }
 {ReadyFixture f("9702",file,root/"invalid-decode-order",encoded);auto first=f.Feed(0);auto saved=encoded.packets[1];encoded.packets[1].observation->dts_ns=encoded.packets[0].observation->dts_ns;auto bad=f.Feed(1);encoded.packets[1]=std::move(saved);check(first.accepted==1&&bad.failed&&bad.reason=="decode-order-unavailable"&&bad.accepted==1,"actual invalid DTS rejected preserves prefix");}
 {ReadyFixture f("9703",file,root/"source-conflict",encoded);f.Feed(0);f.generation+="-conflict";auto bad=f.Feed(1);check(bad.failed&&bad.accepted==1,"same order foreign source identity rejected");}
 check(readiness_cleanup_failures==0,"progression owner closure");
}

void readinessCases(const std::string& file,const std::filesystem::path& root){
 auto a=vpService(),b=vpService();{
  auto x=media::MakePacket(a->Allocation()),y=media::MakePacket(b->Allocation());y.payload.assign(8,42);x=y;check(a->Inspect()->used==0&&b->Inspect()->used==16,"empty cross-Budget Packet copy accounting");
  media::Packet disabled;disabled.payload.assign(3,9);auto z=media::MakePacket(a->Allocation());z=disabled;check(!z.payload.get_allocator().enabled()&&z.payload.size()==3,"enabled-to-disabled empty copy");
  auto empty=media::MakePacket(a->Allocation());x=empty;check(b->Inspect()->used==8&&x.payload.empty(),"nonempty replacement releases original Budget");
  auto allocator=a->Allocation().payload;auto* zero=allocator.allocate(0);allocator.deallocate(zero,0);check(a->Inspect()->used==0,"actual zero-size allocation release");
 }vpMetricsDrained(a);vpMetricsDrained(b);std::puts("PASS actual empty/nonempty cross-Budget copy, disabled propagation, allocated-zero release");
 auto encoded=Encode(20,false,false,160,90,10,10,"avc");unsigned passed=0,failed=0;
 auto run=[&](const char* name,auto fn){try{fn();}catch(const std::exception& e){++failed;std::fprintf(stderr,"FAIL readiness case=%s reason=%s\n",name,e.what());}};
 auto pass=[&](const char* name,bool ok){check(ok,name);++passed;std::printf("PASS readiness %s\n",name);};
 run("normal",[&]{
  ReadyFixture f("9601",file,root/"normal",encoded);auto s=f.State();auto ticket=vp06::Bind(s);
  pass("registered-policy-start-requested",s.registered&&s.policy&&s.start_returned&&!s.writer_started&&s.accepted==0&&!f.recorder->IsChannelRecording(f.channel));
  auto none=vp06::Evaluate(s,ticket,f.hold.stream_key,{});pass("no-callback-not-ready",!none.ready&&!none.failed&&none.reason=="CALLBACK_NOT_OBSERVED");
  auto delta=f.Feed(1);auto waiting=vp06::Evaluate(delta,ticket,f.hold.stream_key,f.generation);pass("real-delta-waits-keyframe",!waiting.ready&&!waiting.failed&&waiting.reason=="KEYFRAME_NOT_OBSERVED");
  auto expiry=vp06::Evaluate(delta,ticket,f.hold.stream_key,f.generation,true);pass("existing-deadline-classification",expiry.failed&&expiry.reason=="KEYFRAME_NOT_OBSERVED");
  auto first=f.Feed(0);auto ready=vp06::Evaluate(first,ticket,f.hold.stream_key,f.generation);pass("real-keyframe-writer-first-accept",ready.ready&&!first.recording_generation.empty()&&first.recording_generation!=first.epoch&&first.writer_impl!=0&&first.accepted==1&&f.recorder->IsChannelRecording(f.channel));
  bool separate=false;for(const auto& e:vp06::readiness.History())if(e.channel==f.channel&&e.event=="WRITER_READY"&&e.writer_started&&e.accepted==0)separate=!vp06::Evaluate(e,ticket,f.hold.stream_key,f.generation).ready;
  pass("writer-ready-separate-from-accept",separate);
  auto begin=vp06::Clock::now();auto late=vp06::readiness.Wait(f.channel,[](const auto& x){return x.accepted>0;},begin+std::chrono::seconds(1));pass("callback-before-observer-no-lost-wakeup",late.accepted==1&&vp06::Clock::now()-begin<std::chrono::milliseconds(100));
  pass("duplicate-ready-query-no-increment",vp06::Evaluate(f.State(),ticket,f.hold.stream_key,f.generation).ready&&f.State().accepted==1);
  auto more=f.Feed(1);pass("normal-accepted-progress",vp06::NormalProgress(first,more));
  for(std::size_t index=2;index<encoded.packets.size();++index){auto after=f.Feed(index);check(vp06::NormalProgress(more,after),"every normal open-segment packet advances accepted");more=after;}
  auto old=more;auto stopped=f.Stop();check(stopped.Succeeded()&&stopped.writer.accepted==20&&stopped.writer.finalized==2&&stopped.writer.operation_complete&&!stopped.writer.reservation_retained,"normal accepted20 finalized2");std::vector<std::uint64_t> ordinals;for(unsigned n=2;n<=21;++n)ordinals.push_back(n);VerifyReadyFiles(f,ordinals,2);std::puts("PASS sustained Recording accepted20 rejectedStartup1 finalized2");pass("stop-dominates-prior-ready",vp06::Evaluate(f.State(),ticket,f.hold.stream_key,f.generation).reason=="RECORDER_STOPPED");
  f.hold.stream->StopSource();std::string source_error;check(f.hold.stream->StartSource(std::make_unique<ControlledSource>(f.hold.source_spec,encoded.descriptor),&source_error),source_error.c_str());
  f.epoch="epoch-2";f.Start();auto fresh=f.State();auto next=vp06::Bind(fresh);
  pass("prior-generation-cannot-ready-new-owner",vp06::Evaluate(old,next,f.hold.stream_key,f.generation).failed);
  pass("new-owner-accepted-zero-not-normal",fresh.accepted==0&&!vp06::NormalProgress(old,fresh)&&!vp06::Evaluate(fresh,next,f.hold.stream_key,f.generation).ready);
  f.generation+="-new";f.ordinal=0;auto current=f.Feed(0);pass("source-generation-binding",vp06::Evaluate(current,next,f.hold.stream_key,f.generation).ready&&vp06::Evaluate(current,next,f.hold.stream_key,old.generation).failed);
 });
 run("policy",[&]{
  ReadyFixture f("9602",file,root/"missing-policy",encoded,false);auto s=f.State();auto d=vp06::Evaluate(s,vp06::Bind(s),f.hold.stream_key,{});pass("missing-policy-explicit-fail",d.failed&&d.reason=="POLICY_NOT_READY");f.Feed(0);pass("actual-policy-rejection-no-accept",f.State().accepted==0);
 });
 run("registration",[&]{
  auto result=ingress::SourceViewApplicationService::Instance().UpsertSource("invalid-r06","{}");auto s=vp06::readiness.Snapshot("invalid-r06");pass("actual-registration-failure",result.status>=400&&vp06::Evaluate(s,vp06::Bind(s),{},{}).reason=="SOURCE_REGISTRATION_FAILED");
 });
 run("writer-failure",[&]{
  ReadyFixture f("9603",file,root/"writer-fail",encoded,true,true);auto s=f.Feed(0);pass("actual-writer-start-failure",s.failed&&s.reason=="WRITER_START_FAILED"&&!s.writer_started&&s.accepted==0);
 });
 run("stop-race",[&]{
  ReadyFixture f("9604",file,root/"stop-race",encoded);std::mutex mu;std::condition_variable cv;bool entered=false,release=false;
  vp06::before_packet=[&](const auto& ch){if(ch!=f.channel)return;std::unique_lock lock(mu);entered=true;cv.notify_all();check(cv.wait_for(lock,std::chrono::seconds(2),[&]{return release;}),"callback release deadline");};
  auto input=std::async(std::launch::async,[&]{return f.Feed(0);});{std::unique_lock lock(mu);check(cv.wait_for(lock,std::chrono::seconds(1),[&]{return entered;}),"real callback entry");}
  auto stop=std::async(std::launch::async,[&]{f.Stop();});auto terminal=vp06::readiness.Wait(f.channel,[](const auto& x){return x.stopped;},vp06::Clock::now()+std::chrono::seconds(1));
  pass("stop-wakes-readiness-before-callback",terminal.stopped&&vp06::Evaluate(terminal,vp06::Bind(terminal),f.hold.stream_key,{}).failed);
  {std::lock_guard lock(mu);release=true;}cv.notify_all();(void)input.get();stop.get();vp06::before_packet={};pass("callback-stop-race-no-late-ready",f.State().stopped&&!vp06::Evaluate(f.State(),vp06::Bind(f.State()),f.hold.stream_key,f.generation).ready);
 });
 check(readiness_cleanup_failures==0,"all readiness Stores closed");std::printf("readiness assertionsPassed=%u groupsFailed=%u\n",passed,failed);check(failed==0,"readiness independent groups failed");
}
void sourceRecovery(const std::string& file){auto s=vpService();const void* identity=s->Allocation().service_owner.get();std::string first;
 for(unsigned cycle=0;cycle<2;++cycle){core::StreamRegistry registry(s);core::ResourceGuard guard(8,2);core::SessionManager manager(registry,guard);auto req=request("recover-client");req.query={{"file",file}};auto hold=manager.AcquireAuxiliaryStream(req);check(hold.ok,"recovery source acquire");auto o=std::make_shared<RuntimeObserver>(s,std::make_shared<vp01::StartupEvents>(),hold.stream_key);o->all_sources={hold.stream_key};hold.stream->SetValidationObserver(o);std::atomic<unsigned> frames{0};auto owner=manager.CreateSession(req,[&](const auto&){++frames;});check(owner.ok,"recovery Source start");awaitCondition([&]{return frames>=3;},"recovery actual source ready");
 std::string generation;{std::lock_guard lock(o->mu);generation=o->envelope.generation;}if(!cycle){first=generation;o->Arm({},2);awaitCondition([&]{return o->Done();},"actual SourceCache request");auto p=o->pressure;check(p->requested&&p->returned&&p->result==Status::CapExceeded&&o->Failure().boundary==Boundary::SourceCache,"Source cache exact scope");check(p->metrics->Inspect().used==0&&manager.ProcessAdmissionFailures()==1,"Source failure owner cleanup");}else check(generation!=first&&identity==s->Allocation().service_owner.get(),"manual recovery generation/state");
 manager.CloseSession(req.client_id);hold.stream->StopSource();manager.DiscardAuxiliaryStream(hold);owner.stream.reset();hold.stream.reset();o.reset();std::atomic_store(&vp05::reserve_observer,std::shared_ptr<vp05::ReserveObserver>{});check(registry.ActiveStreamCount()==0&&s->Inspect()->used==0,"recovery source charges");}
 vpMetricsDrained(s);std::puts("PASS source-cache exact request, owner drain, same Budget/new source generation manual recovery");}
void external(const std::string& model){analysis::Siglip2Encoder encoder(model);check(encoder.InspectText("VP01 CAMERA").encoder_text=="vp01 camera","actual GLib lowercase");check(encoder.TokenizeText("camera").size()==64,"actual tokenizer owner");auto values=encoder.EncodeText("camera");check(!values.empty(),"actual ORT text inference");std::puts("PASS actual SigLIP2 session/tokenizer/GLib/ORT owner path");}
int main(int argc,char** argv){check(argc==5,"R06 mode file root model");std::filesystem::create_directories(argv[3]);int code=0;try{gst_init(nullptr,nullptr);if(std::string(argv[1])=="readiness")readinessCases(argv[2],argv[3]);else if(std::string(argv[1])=="progression")progressionCases(argv[2],argv[3]);else if(std::string(argv[1])=="source-recovery")sourceRecovery(argv[2]);else external(argv[4]);}catch(const std::exception& e){std::fprintf(stderr,"FAIL R06 %s\n",e.what());code=1;}vp05::dispatch.Release();vp06::readiness.Write(std::string(argv[3])+"/readiness.jsonl",std::getenv("MEDIA_SERVER_TEST_RUN_ID")?std::getenv("MEDIA_SERVER_TEST_RUN_ID"):"direct");vp05::Write(std::string(argv[3])+"/observations.jsonl");return code;}
