// 파일 용도: 시작 시점의 게시와 실제 구독자에 대한 초기 데이터 전달을 검사한다.
#include "ingress/rtsp_egress_session.h"
#include "core/shared_stream.h"
#include "core/runtime_debug_counters.h"
#include <gst/app/gstappsrc.h>
#include <gst/app/gstappsink.h>
#include <condition_variable>
#include <fstream>
#include <sstream>
#include <iomanip>
#include <pthread.h>
#include <atomic>
#include <future>
#include <thread>
#include <stdexcept>
#include <cstdio>
#include <cstdlib>
#include <new>
std::atomic<bool> fail_allocation{false};
void* operator new(std::size_t n){if(fail_allocation.exchange(false))throw std::bad_alloc();if(auto* p=std::malloc(n))return p;throw std::bad_alloc();}
void operator delete(void* p) noexcept {std::free(p);}
void require(bool x,const char* text){if(!x)throw std::runtime_error(text);}
using Bridge=ingress::RtspEgressSession;
using namespace std::chrono_literals;
struct Fixture {
 GstElement* pipeline;std::shared_ptr<core::SharedStream> stream;std::shared_ptr<Bridge> bridge;std::atomic<unsigned> destroyed{0},sinkDestroyed{0};
 Fixture(bool consume=false){
  pipeline=gst_parse_launch(consume ? "appsrc name=video_src is-live=true format=time block=false ! appsink name=consume_sink sync=false async=false wait-on-eos=false" : "appsrc name=video_src is-live=true format=time block=false ! fakesink sync=false async=false",nullptr);
  require(pipeline,"pipeline");auto* app=gst_bin_get_by_name(GST_BIN(pipeline),"video_src");
  auto gone=+[](gpointer p,GObject*){static_cast<std::atomic<unsigned>*>(p)->fetch_add(1);};
  g_object_weak_ref(G_OBJECT(pipeline),gone,&destroyed);g_object_weak_ref(G_OBJECT(app),gone,&destroyed);gst_object_unref(app);
  if(consume){auto* sink=gst_bin_get_by_name(GST_BIN(pipeline),"consume_sink");require(sink,"sink owner");g_object_weak_ref(G_OBJECT(sink),gone,&sinkDestroyed);gst_object_unref(sink);}
  gst_element_set_state(pipeline,GST_STATE_PLAYING);gst_element_get_state(pipeline,nullptr,nullptr,GST_SECOND);
  stream=std::make_shared<core::SharedStream>(media::SourceSpec{media::SourceSpec::Kind::File,"fixture"});
  media::StreamDescriptor descriptor;media::TrackInfo track;track.track_id="v";track.kind=media::MediaKind::Video;track.codec=media::CodecId::H264;track.caps_string="video/x-h264,stream-format=byte-stream,alignment=au";descriptor.tracks.push_back(track);stream->SetDescriptor(descriptor);
  bridge=std::make_shared<Bridge>(pipeline,ingress::VideoCodec::H264,media::CodecId::AAC);
 }
 void Close(){bridge.reset();gst_element_set_state(pipeline,GST_STATE_NULL);gst_object_unref(pipeline);pipeline=nullptr;require(destroyed.load()==2,"Gst owner not released");}
 ~Fixture(){if(pipeline){bridge.reset();gst_element_set_state(pipeline,GST_STATE_NULL);gst_object_unref(pipeline);}}
};
media::Packet packet(int ordinal=0){media::Packet p;p.kind=media::MediaKind::Video;p.codec=media::CodecId::H264;p.track_id="v";p.is_key_frame=ordinal==0;p.pts=p.dts=ordinal*33333333LL;p.payload={0,0,1,9,16};return p;}
void startupStop(){
 Fixture f;std::promise<void> entered,release,stopping,stopped;auto wait=release.get_future().share();auto done=stopped.get_future();
 f.bridge->SetPipelineAttachment([&](auto*,auto*){entered.set_value();wait.wait();return true;});
 bool started=false;std::thread start([&]{std::string e;started=f.bridge->Start("s",f.stream,&e);});entered.get_future().wait();
 std::thread stop([&]{stopping.set_value();f.bridge->Stop();stopped.set_value();});stopping.get_future().wait();
 const bool premature=done.wait_for(100ms)==std::future_status::ready;
 release.set_value();start.join();stop.join();require(!premature,"stop-completed-during-initialization");require(started,"normal startup rejected");
 std::string e;require(!f.bridge->Start("reuse",f.stream,&e),"terminal owner restarted");f.Close();
}

// 독립된 실제 GStreamer 파이프라인을 검증기가 소유하므로 SDK 팩터리 잠금은 관여하지 않는다.
// 실제 SharedStream Worker와 링크된 제품 브리지를 사용한다.
// 압축 패킷 바이트만 확인하며 디코딩된 영상이나 종단 간 재생은 검증 범위 밖이다.
std::uint64_t threadId(){std::uint64_t id=0;pthread_threadid_np(nullptr,&id);return id;}
template<class Bytes>
std::string hexBytes(const Bytes& bytes){std::ostringstream s;for(auto b:bytes)s<<std::hex<<std::setw(2)<<std::setfill('0')<<unsigned(b);return s.str();}
media::Packet identifiedPacket(unsigned generation,unsigned event){
 auto p=packet(int(event-1));p.pts=p.dts=1000000000LL+(event-1)*33333333LL;
 p.payload={0,0,1,9,16,0x50,0x45,0x4e,0x44,std::uint8_t(generation),std::uint8_t(event)};return p;
}
struct ReplayTrace {
 struct Callback{unsigned event,seq,phase;std::uint64_t thread;std::string bytes;};
 struct Consume{unsigned event,seq;std::uint64_t thread,pts;std::string bytes;};
 unsigned generation=0,startBegin=0,startReturn=0;std::uint64_t mainThread=threadId(),pipeline=0;
 std::mutex mu;std::condition_variable cv;std::vector<Callback> callbacks;std::vector<Consume> consumed;
 std::atomic<unsigned> sequence{0},phase{0},rejectedCalls{0};
 std::uint64_t beforePush=0,afterStartPush=0,afterAllPush=0,flushed=0;bool duplicateRejected=false,restartRejected=false,eos=false,weakOwnerExpired=false;unsigned gstOwners=0;bool pendingAtDestroyZero=false,weakStreamExpired=false,publicationAccepted=false,errorPropagated=false;
 void Ack(const media::Packet& p){
  {std::lock_guard guard(mu);callbacks.push_back({unsigned(p.payload.back()),++sequence,phase.load(),threadId(),hexBytes(p.payload)});}cv.notify_all();
 }
 void Wait(unsigned n){std::unique_lock guard(mu);require(cv.wait_for(guard,2s,[&]{return callbacks.size()>=n;}),"actual callback acknowledgement missing");require(callbacks.size()==n,"unexpected callback multiplicity");}
 void Pull(GstElement* sink,unsigned expected){
  GstSample* raw=gst_app_sink_try_pull_sample(GST_APP_SINK(sink),2*GST_SECOND);require(raw,"actual appsink consume missing");
  std::unique_ptr<GstSample,decltype(&gst_sample_unref)> sample(raw,gst_sample_unref);GstBuffer* b=gst_sample_get_buffer(raw);require(b,"missing consumed buffer");GstMapInfo m{};require(gst_buffer_map(b,&m,GST_MAP_READ),"consume map");std::vector<std::uint8_t> bytes(m.data,m.data+m.size);gst_buffer_unmap(b,&m);
  const auto expectedPacket=identifiedPacket(generation,expected);require(std::equal(bytes.begin(),bytes.end(),expectedPacket.payload.begin(),expectedPacket.payload.end()),"wrong Owner/Generation/Event payload consumed");const auto pts=GST_BUFFER_PTS(b);require(pts==(expected-1)*33333333ULL,"normalized PTS mismatch");consumed.push_back({expected,++sequence,threadId(),pts,hexBytes(bytes)});
 }
 std::string Json()const{
  std::ostringstream s;s<<"{\"owner\":"<<generation<<",\"generation\":"<<generation<<",\"source\":\"native-packet-fixture-"<<generation<<"\",\"pipeline\":"<<pipeline<<",\"mainThread\":"<<mainThread<<",\"startBegin\":"<<startBegin<<",\"startReturn\":"<<startReturn<<",\"callbacks\":[";
  for(size_t i=0;i<callbacks.size();++i){const auto& x=callbacks[i];if(i)s<<',';s<<"{\"event\":"<<x.event<<",\"seq\":"<<x.seq<<",\"phase\":"<<x.phase<<",\"thread\":"<<x.thread<<",\"bytes\":\""<<x.bytes<<"\"}";}
  s<<"],\"consumed\":[";for(size_t i=0;i<consumed.size();++i){const auto& x=consumed[i];if(i)s<<',';s<<"{\"event\":"<<x.event<<",\"seq\":"<<x.seq<<",\"thread\":"<<x.thread<<",\"pts\":"<<x.pts<<",\"bytes\":\""<<x.bytes<<"\"}";}
  s<<"],\"beforePush\":"<<beforePush<<",\"afterStartPush\":"<<afterStartPush<<",\"afterAllPush\":"<<afterAllPush<<",\"flushed\":"<<flushed<<",\"duplicateRegistrationRejected\":"<<duplicateRejected<<",\"rejectedCallbackCalls\":"<<rejectedCalls.load()<<",\"repeatedStartRejected\":"<<restartRejected<<",\"eos\":"<<eos<<",\"weakOwnerExpired\":"<<weakOwnerExpired<<",\"gstOwnersDestroyed\":"<<gstOwners<<",\"pendingAtDestroyZero\":"<<pendingAtDestroyZero<<",\"weakStreamExpired\":"<<weakStreamExpired<<",\"publicationAccepted\":"<<publicationAccepted<<",\"errorPropagated\":"<<errorPropagated<<"}";return s.str();
 }
};
std::string replayGeneration(unsigned generation,bool initializationFailure){
 Fixture f(true);ReplayTrace t;t.generation=generation;t.pipeline=reinterpret_cast<std::uintptr_t>(f.pipeline);std::weak_ptr<Bridge> weak=f.bridge;std::weak_ptr<core::SharedStream> weakStream=f.stream;auto* sink=gst_bin_get_by_name(GST_BIN(f.pipeline),"consume_sink");require(sink,"appsink");
 struct Cleanup{Fixture& f;GstElement* sink;~Cleanup(){if(f.stream)f.stream->RemoveSubscriber("replay");if(sink)gst_object_unref(sink);}} cleanup{f,sink};
 const auto baseline=core::runtime_debug::Snapshot();
 require(f.stream->AddSubscriber("replay",[owner=f.bridge,&t](const media::Packet& p){owner->HandleSample(p);t.Ack(p);}),"real worker registration");
 t.duplicateRejected=!f.stream->AddSubscriber("replay",[&](const auto&){++t.rejectedCalls;});require(t.duplicateRejected,"duplicate callback registered");
 f.stream->FanOut(identifiedPacket(generation,1));t.Wait(1);f.stream->FanOut(identifiedPacket(generation,2));t.Wait(2);
 auto before=core::runtime_debug::Snapshot();t.beforePush=before.rtsp_appsrc_push_ok_count-baseline.rtsp_appsrc_push_ok_count;require(t.beforePush==0&&before.rtsp_pending_queue_peak>=2,"before-Start pending state missing");
 if(initializationFailure)f.bridge->SetPipelineAttachment([](auto*,std::string* e){if(e)*e="fixture attachment rejected";return false;});
 t.phase=1;t.startBegin=++t.sequence;std::string error;const bool started=f.bridge->Start("replay",f.stream,&error);t.publicationAccepted=started;t.errorPropagated=!error.empty();t.startReturn=++t.sequence;t.phase=2;
 auto after=core::runtime_debug::Snapshot();t.flushed=after.rtsp_pending_queue_flushed_count-baseline.rtsp_pending_queue_flushed_count;t.afterStartPush=after.rtsp_appsrc_push_ok_count-baseline.rtsp_appsrc_push_ok_count;
 require(started!=initializationFailure,"publication result");t.restartRejected=!f.bridge->Start("repeated",f.stream,&error);require(t.restartRejected,"repeated Start accepted");
 if(!initializationFailure){require(t.flushed==2&&t.afterStartPush==2,"pending replay incomplete");t.Pull(sink,1);t.Pull(sink,2);f.stream->FanOut(identifiedPacket(generation,3));t.Wait(3);t.Pull(sink,3);}
 else require(t.flushed==0&&t.afterStartPush==0&&!error.empty(),"failed publication replayed or lost error");
 t.afterAllPush=core::runtime_debug::Snapshot().rtsp_appsrc_push_ok_count-baseline.rtsp_appsrc_push_ok_count;
 f.stream->RemoveSubscriber("replay");f.bridge->Stop();
 GstSample* extra=gst_app_sink_try_pull_sample(GST_APP_SINK(sink),2*GST_SECOND);if(extra)gst_sample_unref(extra);require(!extra,"duplicate replay or retained sample");t.eos=gst_app_sink_is_eos(GST_APP_SINK(sink));require(t.eos,"EOS not reached; timeout is not success");require(t.rejectedCalls==0,"rejected callback ran");
 gst_object_unref(sink);cleanup.sink=nullptr;f.Close();t.weakOwnerExpired=weak.expired();f.stream.reset();t.weakStreamExpired=weakStream.expired();t.gstOwners=f.destroyed.load()+f.sinkDestroyed.load();t.pendingAtDestroyZero=core::runtime_debug::Snapshot().rtsp_pending_queue_size_at_destroy==0;require(t.weakOwnerExpired&&t.weakStreamExpired&&t.gstOwners==3&&t.pendingAtDestroyZero,"terminal owner residue");
 return t.Json();
}
void replayConsume(const char* file,const char* run,bool failure){
 require(file&&run,"trace output/run ID required");std::ofstream out(file);require(bool(out),"trace output open");
 out<<"{\"schema\":\"actual-owner-native-appsink-v1\",\"runId\":\""<<run<<"\",\"scenario\":\""<<(failure?"publication-failure":"replay-consume")<<"\",\"owners\":[";
 out<<replayGeneration(1,failure);if(!failure)out<<','<<replayGeneration(2,false);out<<"],\"actualRtspReplayClaim\":false,\"fixtureBoundary\":\"opaque packet input; real SharedStream worker, linked RtspEgressSession, GstAppSrc and GstAppSink\"}\n";out.close();require(bool(out),"trace output write");
}

int main(int argc,char** argv){
 gst_init(&argc,&argv);const std::string mode=argc>1?argv[1]:"normal";
 try{
  if(mode=="replay-consume"||mode=="replay-publication-failure")replayConsume(argc>2?argv[2]:nullptr,argc>3?argv[3]:nullptr,mode=="replay-publication-failure");
  else if(mode=="startup-stop")startupStop();
  else if(mode=="early-callback"){
   Fixture f;const auto before=core::runtime_debug::Snapshot();f.bridge->HandleSample(packet());f.bridge->HandleSample(packet(1));require(core::runtime_debug::Snapshot().rtsp_appsrc_push_ok_count==before.rtsp_appsrc_push_ok_count,"uninitialized push");
   std::string e;require(f.bridge->Start("s",f.stream,&e),"Start");f.bridge->HandleSample(packet(2));require(core::runtime_debug::Snapshot().rtsp_appsrc_push_ok_count==before.rtsp_appsrc_push_ok_count+3,"pending replay or active push missing");f.Close();
  }else if(mode=="stop-before-start"){
   Fixture f;f.bridge->Stop();std::string e;require(!f.bridge->Start("s",f.stream,&e),"Start after Stop");auto before=core::runtime_debug::Snapshot();f.bridge->HandleSample(packet());require(core::runtime_debug::Snapshot().appsrc_push_after_stop_count==before.appsrc_push_after_stop_count+1,"after-stop diagnostic removed");f.Close();require(core::runtime_debug::Snapshot().rtsp_pending_queue_size_at_destroy==0,"terminal queue resurrected");
  }else if(mode=="normal"){
   Fixture f;std::string e;require(f.bridge->Start("s",f.stream,&e),"Start");require(!f.bridge->Start("again",f.stream,&e),"repeated Start");f.bridge->HandleSample(packet());f.bridge->Stop();f.bridge->Stop();f.Close();
  }else if(mode=="initialization-failure"||mode=="initialization-exception"){
   Fixture f;f.bridge->HandleSample(packet());f.bridge->SetPipelineAttachment([&](auto*,auto*)->bool{if(mode=="initialization-exception")throw std::runtime_error("injected attachment");return false;});std::string e;require(!f.bridge->Start("s",f.stream,&e),"failed initialization published");require(!f.bridge->Start("retry",f.stream,&e),"failed owner reused");f.Close();
  }else if(mode=="diagnostic-oom"){
   Fixture f;f.bridge->HandleSample(packet());fail_allocation=true;f.bridge->Stop();require(!fail_allocation.load(),"diagnostic allocation fault not consumed");f.Close();require(core::runtime_debug::Snapshot().rtsp_pending_queue_size_at_destroy==0,"OOM retained queue");
  }else if(mode=="worker-owner"){
   Fixture f;std::promise<void> seen;auto done=seen.get_future();auto owner=f.bridge;std::weak_ptr<Bridge> weak=owner;
   require(f.stream->AddSubscriber("s",[owner,&seen](const media::Packet& p){owner->HandleSample(p);seen.set_value();}),"registration");f.stream->FanOut(packet());require(done.wait_for(1s)==std::future_status::ready,"early callback absent");std::string e;require(owner->Start("s",f.stream,&e),"Start");owner.reset();f.bridge.reset();require(!weak.expired(),"callback owner lost");f.stream->RemoveSubscriber("s");require(weak.expired(),"worker join retained callback");f.Close();
  }else if(mode=="registration-failure"){
   Fixture f;require(f.stream->AddSubscriber("same",[](const auto&){}),"first registration");auto owner=f.bridge;std::weak_ptr<Bridge> weak=owner;require(!f.stream->AddSubscriber("same",[owner](const auto& p){owner->HandleSample(p);}),"duplicate admitted");owner.reset();f.bridge.reset();require(weak.expired(),"failed registration retained owner");f.stream->RemoveSubscriber("same");f.Close();
  }else throw std::runtime_error("unknown test");
  std::printf("{\"status\":\"PASS\",\"pass\":1,\"case\":\"%s\"}\n",mode.c_str());return 0;
 }catch(const std::exception& e){std::printf("{\"status\":\"FAIL\",\"case\":\"%s\",\"reason\":\"%s\"}\n",mode.c_str(),e.what());return 3;}
}
