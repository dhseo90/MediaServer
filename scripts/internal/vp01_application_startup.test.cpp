// 파일 용도: 실제 제품 SessionManager와 SourceWorker를 사용자 컨텍스트의 RTSP 서버와 함께 검증한다.
// 이전 동작의 반례를 재현하기 위해 전역 기본 컨텍스트를 유휴 상태로 둔다.
#define VP01_ROLES_HELPERS_ONLY
#include "vp01_roles.test.cpp"
#undef VP01_ROLES_HELPERS_ONLY
#include "ingress/gstreamer_rtsp_server.h"

struct StartupObserver final:core::SharedStream::ValidationObserver {
 std::shared_ptr<vp01::StartupEvents> events;std::string key;std::atomic<unsigned> packets{0};std::mutex mu;std::string generation;
 StartupObserver(std::shared_ptr<vp01::StartupEvents> e,std::string k):events(std::move(e)),key(std::move(k)){}
 void Input(const core::SharedStream&,const media::Packet& p)override{
  if(!p.observation)return;{std::lock_guard lock(mu);generation=p.observation->source_generation;}
  events->Add("source-first-packet",key,"generation="+p.observation->source_generation+" ordinal="+std::to_string(p.observation->ordinal)+" bytes="+std::to_string(p.payload.size()),true);++packets;
 }
};
void startupCase(const std::string& mode,const std::string& file,const std::filesystem::path& root){
 std::filesystem::create_directories(root);vp01::StartupTrace trace;auto s=vpService();
 try{
  {core::StreamRegistry registry(s);core::ResourceGuard guard(10,2);core::SessionManager sessions(registry,guard);analysis::AnalysisSessionService analysis(sessions);
   ingress::GStreamerRtspServer product(sessions,analysis);std::string error;check(app::GetAppConfig().gst_attach_context!="default"&&app::GetAppConfig().gst_attach_context!="1","test requires actual custom Application RTSP context");check(product.Start(0,&error),error.c_str());
   vp01::RtspFixture fixture(mode!="legacy-unpumped",trace.events);std::printf("fixturePort=%d mode=%s\n",fixture.port,mode.c_str());
   auto r=request("startup-rtsp");r.query={{"url",fixture.Url()}};auto hold=sessions.AcquireAuxiliaryStream(r);check(hold.ok,"startup source acquire");auto observer=std::make_shared<StartupObserver>(trace.events,hold.stream_key);hold.stream->SetValidationObserver(observer);
   std::atomic<unsigned> callbacks{0};check(hold.stream->AddSubscriber(r.client_id,[&](const media::Packet& p){trace.events->Add("shared-first-delivery",hold.stream_key,"generation="+(p.observation?p.observation->source_generation:"UNKNOWN"),true);++callbacks;}),"startup callback registration");
   Pressure pressure(s);if(mode=="admission-first-packet")pressure.Fill();
   trace.events->Add("source-start-call",hold.stream_key);bool started=false;
   if(mode=="startup-stop-race"){
    auto future=std::async(std::launch::async,[&]{return sessions.StartAuxiliaryStream(hold,&error);});
    awaitCondition([&]{return observer->packets>0;},"startup race actual first packet");hold.stream->StopSource();started=future.get();trace.events->Add("source-stop-returned",hold.stream_key);
   }else started=sessions.StartAuxiliaryStream(hold,&error);
   trace.events->Add("source-start-returned",hold.stream_key,"ok="+std::to_string(started)+" error="+error);
   if(mode=="legacy-unpumped"){
    check(!started&&error=="timed out waiting for RTSP source samples","legacy source timeout exact first failure");check(!trace.events->Has("server-context-dispatched")&&!trace.events->Has("server-client")&&!trace.events->Has("client-SDP"),"legacy idle context unexpectedly dispatched");check(trace.events->Has("client-OPTIONS")&&!trace.events->Has("client-DESCRIBE")&&callbacks==0&&observer->packets==0,"legacy source did not reach protocol wait");check(!hold.stream->SourceAdmissionFailure(),"legacy timeout misclassified as admission");
    for(const auto& m:s->Allocation().telemetry->Owners())check(m->Inspect().rejected==0,"legacy startup rejected allocation");
   }else if(mode=="admission-first-packet"){
    awaitCondition([&]{return bool(hold.stream->SourceAdmissionFailure());},"first packet admission failure absent");const auto failure=hold.stream->SourceAdmissionFailure();check(failure.status==Status::CapExceeded&&failure.boundary==Boundary::SourceInput&&callbacks==0,"admission failure boundary differs from RTSP timeout");check(trace.events->Has("client-first-parsed-AU")&&error!="timed out waiting for RTSP source samples","admission incorrectly reported no media");pressure.Release();
   }else if(mode=="normal"){
    check(started&&hold.stream->IsSourceRunning(),error.c_str());awaitCondition([&]{return callbacks>=15;},"actual RTSP delivery readiness");
    auto f=request("startup-file");f.query={{"file",file}};auto second=sessions.AcquireAuxiliaryStream(f);check(second.ok&&second.stream!=hold.stream&&second.stream_key!=hold.stream_key,"two actual source identities");auto fileObserver=std::make_shared<StartupObserver>(trace.events,second.stream_key);second.stream->SetValidationObserver(fileObserver);std::atomic<unsigned> fileCallbacks{0};auto created=sessions.CreateSession(f,[&](const media::Packet&){++fileCallbacks;});check(created.ok,"actual file startup");awaitCondition([&]{return fileCallbacks>=15;},"actual File sample readiness");
    {std::scoped_lock lock(observer->mu,fileObserver->mu);check(!observer->generation.empty()&&!fileObserver->generation.empty()&&observer->generation!=fileObserver->generation,"source generation binding");}
    for(const char* stage:{"server-context-dispatched","server-client","server-DESCRIBE","server-SETUP","server-PLAY","server-media-configure","server-media-prepared","client-SDP","client-dynamic-pad","client-first-RTP","client-first-parsed-AU","source-first-packet","shared-first-delivery"})check(trace.events->Has(stage),stage);
    trace.events->Add("readiness-PASS",hold.stream_key,"actual RTSP and File callbacks; cap=33554432");check(s->Inspect()->cap==33554432&&s->Inspect()->valid,"startup global budget");
    sessions.CloseSession(f.client_id);second.stream->StopSource();sessions.DiscardAuxiliaryStream(second);created.stream.reset();second.stream.reset();
   }else check(started&&!hold.stream->IsSourceRunning(),"startup Stop did not terminate worker");
   hold.stream->StopSource();hold.stream->RemoveSubscriber(r.client_id);const auto stoppedCallbacks=callbacks.load();sessions.DiscardAuxiliaryStream(hold);hold.stream.reset();check(callbacks==stoppedCallbacks&&registry.ActiveStreamCount()==0,"startup terminal callback or registration retained");
   product.Stop();analysis.Shutdown();
  }
  vpMetricsDrained(s);trace.events->Write((root/"startup.jsonl").string());std::printf("PASS startup %s\n",mode.c_str());
 }catch(...){trace.events->Write((root/"startup.jsonl").string());throw;}
}
int main(int argc,char** argv){try{check(argc==3,"startup file/root arguments");gst_init(nullptr,nullptr);unsigned failures=0;for(const auto& mode:{"legacy-unpumped","normal","admission-first-packet","startup-stop-race"}){try{startupCase(mode,argv[1],std::filesystem::path(argv[2])/mode);}catch(const std::exception& e){++failures;std::fprintf(stderr,"FAIL startup case=%s reason=%s\n",mode,e.what());}}std::printf("startup cases=4 pass=%u fail=%u\n",4-failures,failures);return failures?1:0;}catch(const std::exception& e){std::fprintf(stderr,"FAIL startup %s\n",e.what());return 1;}}
