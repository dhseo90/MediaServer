// 파일 용도: 전체 Application Runtime과 구별되는 구성요소 직접 검사. 실제 동일 서비스/Writer factory 사용.
#define VP05_COMPONENT_ONLY
#include "vp01_runtime_controller.cpp"
#undef VP05_COMPONENT_ONLY
#include "recording/recording_runtime_composition.h"
#include "recording/recording_supervisor.h"
void consumerCase(const std::string& file){
 auto s=vpService();{
 core::StreamRegistry registry(s);core::ResourceGuard guard(10,2);core::SessionManager sessions(registry,guard);
 vp01::RtspFixture fixture;auto events=std::make_shared<vp01::StartupEvents>();
 auto a=request("rtsp0");a.query={{"url",fixture.Url()}};auto hold=sessions.AcquireAuxiliaryStream(a);check(hold.ok,"consumer RTSP hold");
 auto observer=std::make_shared<RuntimeObserver>(s,events,hold.stream_key);hold.stream->SetValidationObserver(observer);
 auto f=request("file-healthy");f.query={{"file",file}};auto other=sessions.AcquireAuxiliaryStream(f);std::atomic<unsigned> other_frames{0},healthy{0};
 auto other_observer=std::make_shared<RuntimeObserver>(s,events,other.stream_key);other.stream->SetValidationObserver(other_observer);observer->all_sources={hold.stream_key,other.stream_key};other_observer->all_sources=observer->all_sources;
 auto fs=sessions.CreateSession(f,[&](const auto&){++other_frames;});check(fs.ok,"other source start");
 auto native=std::make_unique<RtspNative>(s->Allocation());auto rtsp=sessions.CreateSession(a,[bridge=native->session](const auto& p){bridge->HandleSample(p);},[bridge=native->session]{bridge->Stop();});std::string error;check(rtsp.ok&&native->session->Start("rtsp0",rtsp.stream,&error),"real RTSP consumer");
 auto application=ingress::MakeWebRtcMediaApplicationAdapter(sessions);auto rtc=application->CreateEgressSession();ingress::WebRtcMediaApplicationRequest input;input.path=a.path;input.query=a.query;input.client_id="rtc0";check(rtc->Start("rtc0",input).ok,"actual rtc0 Start");auto peer=std::make_unique<vp01::Peer>();peer->Negotiate(*rtc);
 check(hold.stream->AddSubscriber("healthy",[&](const auto&){++healthy;}),"healthy subscriber");
 awaitCondition([&]{peer->Pump(*rtc);return peer->frames>=3&&native->frames>=3&&other_frames>=3&&healthy>=3;},"real consuming prerequisite",10);
 for(const auto& id:{"rtsp0","rtc0"}){
  const auto before=healthy.load();observer->Arm(id,1);awaitCondition([&]{return observer->Done();},"request-bound pressure absent");
  auto p=observer->pressure;check(!vp05::dispatch.timedout,"direct dispatch barrier deadline");check(p->requested&&p->returned&&p->result==Status::CapExceeded,"target real Reserve rejection");check(observer->Failure().boundary==Boundary::ConsumerQueue&&observer->Failure().status==Status::CapExceeded,"actual target failure publication");
  check(p->metrics->Inspect().used==0&&!p->owner.payload.capacity(),"prior phase pressure retained");check(sessions.ProcessAdmissionFailures()==1,"exact failed session removal");
  check(!hold.stream->SubscriberMemorySnapshot(id),"failed consumer retained");check(!hold.stream->SourceAdmissionFailure()&&!other.stream->SourceAdmissionFailure(),"incorrect source failure");awaitCondition([&]{return healthy>before;},"producer propagation/blocking");
  std::printf("PASS request-bound owner=%s requested=%llu usedAtReserve=%llu state=%p generation=%s\n",id,(unsigned long long)p->bytes,(unsigned long long)p->at_reserve.used,p->budget_state,p->generation.c_str());
 }
 rtc->Stop();peer.reset();rtc.reset();native.reset();rtsp.stream.reset();
 sessions.CloseSession(f.client_id);hold.stream->RemoveSubscriber("healthy");hold.stream->StopSource();other.stream->StopSource();sessions.DiscardAuxiliaryStream(hold);sessions.DiscardAuxiliaryStream(other);hold.stream.reset();other.stream.reset();fs.stream.reset();observer.reset();
 std::atomic_store(&vp05::reserve_observer,std::shared_ptr<vp05::ReserveObserver>{});awaitCondition([]{return ingress::webrtc_validation::Drained();},"WebRTC weak owner closure");
 }vpMetricsDrained(s);
 // 독립적인 동시 요청은 각 실제 Owner의 거절을 유지한다. 표적 오류로 재명명하지 않는다.
 auto t=vpService();{Pressure full(t);full.Fill();auto one=t->Allocation().telemetry->Owner("independent-A"),two=t->Allocation().telemetry->Owner("independent-B");std::atomic<unsigned> rejected{0};
 auto attempt=[&](auto owner){core::AllocationScope scope(owner);try{auto p=packet(t->Allocation(),17);}catch(const core::PacketAdmissionError& e){if(e.status()==Status::CapExceeded)++rejected;}};
 std::thread a(attempt,one),b(attempt,two);a.join();b.join();check(rejected==2&&one->Inspect().rejected==1&&two->Inspect().rejected==1,"independent actual failures conflated");full.Release();}vpMetricsDrained(t);
 std::puts("PASS independent global depletion owners=2");
}
void recordingCase(const std::string& file,const std::filesystem::path& root){
 auto s=vpService();std::string error;recording::RecordingRuntimeStorage storage(root/"recordings");check(storage.Open(&error),error.c_str());
 {core::StreamRegistry registry(s);core::ResourceGuard guard(10,2);core::SessionManager manager(registry,guard);
 recording::RetentionCoordinator::Options opts;opts.reserved_free_bytes=0;opts.media_root=root/"recordings";
 recording::RetentionCoordinator retention(storage.catalog(),[&](auto* bytes,auto* err){std::error_code ec;*bytes=std::filesystem::space(root/"recordings",ec).available;if(ec&&err)*err=ec.message();return !ec;},[&](const auto& path,auto* err){return recording::RemoveContainedMediaFile(root/"recordings",path,err);},opts);
 recording::RecordingSessionService recorder(manager,storage.catalog(),[&]{auto o=storage.WriterOptions(1000);o.validation_file_evidence_v2=true;
  o.admit_segment=[&](const auto& id,std::uint64_t minimum){auto d=retention.AdmitContinuousWrite(id,minimum,0);vp05::Log("{\"kind\":\"retention\",\"channel\":"+vp05::Q(id)+",\"allowed\":"+std::to_string(d.allowed)+",\"reason\":"+vp05::Q(d.message)+"}");return recording::SegmentAdmissionDecision{d.allowed,d.start_new_epoch,d.reserved_bytes};};
  o.report_segment_progress=[&](const auto& id,std::uint64_t bytes){retention.UpdateContinuousWriteProgress(id,bytes);};
  o.complete_reservation=[&](const auto& id,recording::ReservationCompletion c){if(c.disposition==recording::ReservationDisposition::Release){retention.CompleteContinuousWrite(id,c.bytes);return true;}return retention.RetainFailedContinuousWrite(id);};return std::make_unique<recording::GStreamerSegmentWriter>(o);});
 vp01::RtspFixture fixture;auto a=request();a.query={{"url",fixture.Url()}};auto f=request();f.query={{"file",file}};media::IngressRequest req[]={a,f};
 // 누락된 Application 정책 반례. 실제 두 Source에서 IDR 거절 + 이후 delta 거절을 분류한다.
 for(unsigned i=0;i<2;++i){auto id=std::to_string(9200+i);check(recorder.StartChannel(id,"missing-policy",req[i],true).ok,"missing policy Start");}
 awaitCondition([&]{std::lock_guard lock(vp05::log_mu);unsigned count[2]{};for(const auto& row:vp05::rows)if(row.find("SEGMENT_ADMISSION_DENIED")!=std::string::npos){if(row.find("9200")!=std::string::npos)++count[0];if(row.find("9201")!=std::string::npos)++count[1];}return count[0]>=2&&count[1]>=2;},"both actual missing-policy IDRs",6);
 for(unsigned i=0;i<2;++i){auto id=std::to_string(9200+i);auto stopped=recorder.StopChannel(id,recording::StopContext::Grace());check(stopped.joined&&stopped.owner_released&&stopped.writer.accepted==0&&stopped.writer.finalized==0&&stopped.rejected_before_accept>0,"missing policy accepted-zero counterexample");std::printf("PASS missing-policy source=%u admitted=%llu rejected=%llu accepted=%llu\n",i,(unsigned long long)stopped.recorder_admitted,(unsigned long long)stopped.rejected_before_accept,(unsigned long long)stopped.writer.accepted);}
 core::SessionManager::AuxiliaryStreamHandle holds[2];for(unsigned i=0;i<2;++i){holds[i]=manager.AcquireAuxiliaryStream(req[i]);check(holds[i].ok,"direct owned source hold");}
 auto& sources=ingress::SourceViewApplicationService::Instance();core::RecordingRuntimeConfigData cfg;cfg.recording_enabled=true;cfg.recording_retention_interval_ms=10000;recording::RecordingSupervisor supervisor(cfg,sources,recorder,retention,app::GetAppConfig().stream_route);check(supervisor.Start(&error),error.c_str());
 for(unsigned i=0;i<2;++i){std::string id=std::to_string(9100+i);std::ostringstream body;body<<"{\"sourceId\":"<<std::quoted(id)<<",\"displayName\":\"VP01 direct\",\"kind\":"<<std::quoted(i?"file":"rtsp")<<","<<(i?"\"file\":" : "\"rtspUrl\":")<<std::quoted(i?file:fixture.Url())<<",\"enabled\":true,\"recording\":{\"enabled\":true,\"continuousMaxBytes\":268435456,\"continuousMaxAgeMs\":3600000,\"eventMaxBytes\":268435456,\"eventMaxAgeMs\":3600000,\"revision\":1}}";auto result=sources.UpsertSource(id,body.str());check(result.status>=200&&result.status<300,result.body.c_str());}
 awaitCondition([&]{return vp05::Accepted("9100")>=30&&vp05::Accepted("9101")>=30&&storage.catalog().FinalizedSegmentIdsForStartup().size()>=2;},"Application policy recording accepts/segments",8);
 const auto stop=supervisor.Stop(recording::StopContext::Grace());check(stop.joined&&stop.owner_released&&stop.writer.accepted>0,"Application recording closure");recorder.JoinOwned();
 unsigned seen[2]{};for(const auto& id:storage.catalog().FinalizedSegmentIdsForStartup()){auto b=storage.catalog().FindSourceBinding(id);auto segment=storage.catalog().FindSegmentV2ById(id);check(b&&segment&&b->file_evidence_v2,"V2 source binding");unsigned i=segment->channel_id=="9100"?0:1;check(recording::ValidateRecordingSourceBindingForSegment(*b,*segment,&error),error.c_str());auto path=root/"recordings"/segment->channel_id/(id+"."+segment->container);int fd=open(path.c_str(),O_RDONLY|O_NOFOLLOW);bool ok=fd>=0&&recording::VerifyRecordingFileEvidenceFd(fd,*b,&error);if(fd>=0)close(fd);check(ok,error.c_str());for(const auto& sample:b->file_evidence_v2->samples)check(bool(sample.original_dts_ns)==bool(i)&&bool(sample.derived_dts_ns)==!bool(i),"original/derived DTS binding");++seen[i];}
 check(seen[0]&&seen[1],"both Source V2 files");for(auto& h:holds){h.stream->StopSource();manager.DiscardAuxiliaryStream(h);h.stream.reset();}check(registry.ActiveStreamCount()==0,"explicit owned Source cleanup");std::printf("PASS Application recording accepted=%llu segments=%u/%u\n",(unsigned long long)stop.writer.accepted,seen[0],seen[1]);
 }check(storage.Finish(&error),error.c_str());vpMetricsDrained(s);
}
int main(int argc,char** argv){try{check(argc==4,"mode file root");gst_init(nullptr,nullptr);std::filesystem::create_directories(argv[3]);try{if(std::string(argv[1])=="consumer")consumerCase(argv[2]);else recordingCase(argv[2],argv[3]);}catch(...){vp05::dispatch.Release();vp05::Write(std::string(argv[3])+"/observations.jsonl");throw;}vp05::Write(std::string(argv[3])+"/observations.jsonl");return 0;}catch(const std::exception& e){std::fprintf(stderr,"FAIL R05 %s\n",e.what());return 1;}}
