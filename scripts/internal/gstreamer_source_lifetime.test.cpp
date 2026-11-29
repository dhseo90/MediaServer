// 파일 용도: 소스의 GStreamer 객체와 콜백 수명을 검사한다.

#include <array>
#include <atomic>
#include <condition_variable>
#include <future>
#include <iostream>
#include <memory>
#include <mutex>
#include <new>
#include <thread>
#include <vector>
#include <cstdlib>
#include <cstring>
#include <gst/gst.h>
#include <gst/app/gstappsrc.h>
#include <gst/app/gstappsink.h>
struct Life { GstElement* p{}; std::atomic<bool> dead{false}; };
std::array<Life,128> lives; unsigned made=0,calls=0,failAt=0;
GstElement* Track(GstElement* p){if(p){if(made==lives.size())std::abort();auto& x=lives[made++];x.p=p;g_object_weak_ref(G_OBJECT(p),+[](gpointer d,GObject*){static_cast<Life*>(d)->dead=true;},&x);}return p;}
GstElement* TestMake(const char* factory,const char* name){if(++calls==failAt)return nullptr;return Track(gst_element_factory_make(factory,name));}
GstElement* TestPipeline(const char* name){if(++calls==failAt)return nullptr;return Track(gst_pipeline_new(name));}
unsigned Alive(){unsigned n=0;for(unsigned i=0;i<made;i++)n+=!lives[i].dead;return n;}
void ReclaimObserved(){for(unsigned i=0;i<made;i++)if(!lives[i].dead&&GST_OBJECT_PARENT(lives[i].p)==nullptr)gst_object_unref(lives[i].p);}
void Need(bool b,const char* reason){if(!b)throw std::runtime_error(reason);}
#include "recording/shutdown_diagnostic.h"
#include "core/source_factory.h"
#include "core/gst_decode_compatibility.h"
#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstring>
#include <filesystem>
#include <iostream>
#include <mutex>
#include <sstream>
#include <thread>
#include <utility>
#include <vector>
#include <fcntl.h>
#include <netdb.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>
#include "app_config.h"
#include "core/shared_stream.h"
#include "core/youtube_resolver.h"
#include "core/webrtc_source_registry.h"
#include <gst/app/gstappsink.h>
#include "media/gstreamer_sample_observation.h"
#include <gst/gst.h>
#include <gst/pbutils/pbutils.h>
#include <gst/rtsp/gstrtsptransport.h>

std::atomic<bool> failCopy{false};bool armCopy=false;unsigned maps=0,unmaps=0;GstMapInfo heldMap{};GstBuffer* heldBuffer{};
void* operator new(std::size_t n){if(n==32768&&failCopy.exchange(false))throw std::bad_alloc();if(void* p=std::malloc(n?n:1))return p;throw std::bad_alloc();}
void operator delete(void* p)noexcept{std::free(p);}void operator delete(void* p,std::size_t)noexcept{std::free(p);}
gboolean TestMap(GstBuffer* b,GstMapInfo* m,GstMapFlags f){auto ok=gst_buffer_map(b,m,f);if(ok){++maps;heldMap=*m;heldBuffer=b;if(armCopy)failCopy=true;}return ok;}
void TestUnmap(GstBuffer* b,GstMapInfo* m){++unmaps;gst_buffer_unmap(b,m);}
bool failLink=false; unsigned linkFailures=0;
GstPadLinkReturn TestPadLink(GstPad* a,GstPad* b){if(failLink){++linkFailures;return GST_PAD_LINK_REFUSED;}return gst_pad_link(a,b);}
bool pullInjected=false;GstSample* pending{};std::atomic<bool>* runningFlag{};
GstSample* TestPull(GstAppSink* s,GstClockTime t){if(!pullInjected)return gst_app_sink_try_pull_sample(s,t);if(pending)return std::exchange(pending,nullptr);*runningFlag=false;return nullptr;}
#define private public
#define protected public
#define gst_element_factory_make TestMake
#define gst_pipeline_new TestPipeline
#define gst_pad_link TestPadLink
#define gst_buffer_map TestMap
#define gst_buffer_unmap TestUnmap
#define gst_app_sink_try_pull_sample TestPull
#include PRODUCT_SOURCE
#undef private
#undef protected
#undef gst_element_factory_make
#undef gst_pipeline_new
#undef gst_pad_link
#undef gst_buffer_map
#undef gst_buffer_unmap
#undef gst_app_sink_try_pull_sample
int main(int argc,char** argv){gst_init(nullptr,nullptr);const std::string mode=argc>1?argv[1]:"";bool ok=true;std::string why;unsigned observedAlive=0;
 try{
  if(mode=="branch"){
   const std::string owner=argv[2];failAt=std::stoul(argv[3]);media::TrackInfo track;track.kind=std::string(argv[4])=="audio"?media::MediaKind::Audio:media::MediaKind::Video;track.codec=track.kind==media::MediaKind::Audio?media::CodecId::AAC:media::CodecId::H264;
   if(owner=="rtsp"){RtspSourceWorker w({media::SourceSpec::Kind::Rtsp,"rtsp://127.0.0.1/unused"});auto b=w.CreateBranch(track);Need(failAt? !b:bool(b),"rtsp-branch-create-result");b.reset();}
   else{UriSourceWorker w({media::SourceSpec::Kind::Http,"http://127.0.0.1/unused"});auto b=w.CreateBranch(track);Need(failAt? !b:bool(b),"uri-branch-create-result");b.reset();}
   observedAlive=Alive();Need(!observedAlive,"unparented-element-retained");
  }else if(mode=="linked-branch"){
   const std::string owner=argv[2];media::TrackInfo track;track.kind=media::MediaKind::Video;track.codec=media::CodecId::H264;
   if(owner=="rtsp"){RtspSourceWorker w({media::SourceSpec::Kind::Rtsp,"unused"});w.pipeline_=Track(gst_pipeline_new(nullptr));auto b=w.CreateBranch(track);Need(bool(b),"branch-create");for(auto* e:{b->queue,b->depay,b->parser,b->sink})gst_bin_add(GST_BIN(w.pipeline_),e);w.RemoveBranchElements(b.get());b.reset();w.Stop();w.Stop();}
   else{UriSourceWorker w({media::SourceSpec::Kind::Http,"unused"});w.pipeline_=Track(gst_pipeline_new(nullptr));auto b=w.CreateBranch(track);Need(bool(b),"branch-create");for(auto* e:{b->queue,b->convert,b->scale,b->rate_or_resample,b->capsfilter,b->encoder,b->parser,b->sink})gst_bin_add(GST_BIN(w.pipeline_),e);w.RemoveBranchElements(b.get());b.reset();w.Stop();w.Stop();}
   observedAlive=Alive();Need(!observedAlive,"removed-branch-or-pipeline-retained");
  }else if(mode=="link-failure"){
   const std::string owner=argv[2];failLink=true;
   auto* caps=gst_caps_from_string(owner=="rtsp"?"application/x-rtp,media=(string)video,encoding-name=(string)H264,clock-rate=(int)90000,payload=(int)96":"video/x-raw,format=(string)I420,width=(int)160,height=(int)90,framerate=(fraction)30/1");
   auto* templ=gst_pad_template_new("src",GST_PAD_SRC,GST_PAD_ALWAYS,caps);gst_caps_unref(caps);auto* pad=gst_pad_new_from_template(templ,"src");gst_object_unref(templ);
   if(owner=="rtsp"){RtspSourceWorker w({media::SourceSpec::Kind::Rtsp,"unused"});w.pipeline_=Track(gst_pipeline_new(nullptr));w.running_=true;w.HandlePadAdded(pad);Need(w.branches_.empty(),"failed-link-published");w.Stop();w.Stop();}
   else{UriSourceWorker w({media::SourceSpec::Kind::Http,"unused"});w.pipeline_=Track(gst_pipeline_new(nullptr));w.running_=true;w.HandlePadAdded(pad);Need(w.branches_.empty(),"failed-link-published");w.Stop();w.Stop();}
   gst_object_unref(pad);Need(linkFailures==1,"link-failure-not-exercised");Need(Alive()==0,"failed-link-owner-retained");
  }else if(mode=="recovery"){
   const std::string owner=argv[2];media::TrackInfo t;t.kind=media::MediaKind::Video;t.codec=media::CodecId::H264;
   auto exercise=[&](auto& w){failAt=2;auto failed=w.CreateBranch(t);Need(!failed&&Alive()==0,"failed-owner-retained");failAt=0;auto recovered=w.CreateBranch(t);Need(bool(recovered),"recreate-after-failure");recovered.reset();w.Stop();Need(Alive()==0,"recreated-owner-retained");};
   if(owner=="rtsp"){RtspSourceWorker w({media::SourceSpec::Kind::Rtsp,"unused"});exercise(w);}else{UriSourceWorker w({media::SourceSpec::Kind::Http,"unused"});exercise(w);}
  }else if(mode=="partial-source"){
   const std::string owner=argv[2];
   if(owner=="rtsp"){RtspSourceWorker w({media::SourceSpec::Kind::Rtsp,"unused"});w.source_=Track(gst_element_factory_make("rtspsrc",nullptr));Need(w.source_,"rtspsrc-plugin");w.Stop();w.Stop();}
   else{UriSourceWorker w({media::SourceSpec::Kind::Http,"unused"});w.source_=Track(gst_element_factory_make("uridecodebin",nullptr));Need(w.source_,"uridecodebin-plugin");w.Stop();w.Stop();}
   observedAlive=Alive();Need(!observedAlive,"source-without-pipeline-retained");
  }else if(mode=="map"||mode=="sample"||mode=="sample-branch"){
   bool sampleDead=false,bufferDead=false;auto* b=gst_buffer_new_allocate(nullptr,32768,nullptr);gst_mini_object_weak_ref(GST_MINI_OBJECT(b),+[](gpointer d,GstMiniObject*){*static_cast<bool*>(d)=true;},&bufferDead);auto* sample=gst_sample_new(b,nullptr,nullptr,nullptr);gst_mini_object_weak_ref(GST_MINI_OBJECT(sample),+[](gpointer d,GstMiniObject*){*static_cast<bool*>(d)=true;},&sampleDead);
   media::TrackInfo t;t.kind=media::MediaKind::Video;t.codec=media::CodecId::H264;bool threw=false;armCopy=std::string(argv[2])=="oom";
   if(mode=="map"){try{auto value=BuildSampleFromGst(sample,t);Need(value.payload.size()==32768,"map-payload");}catch(const std::bad_alloc&){threw=true;}gst_sample_unref(sample);ok=(threw==armCopy)&&maps==unmaps&&sampleDead;}
   else if(mode=="sample-branch"){
    const std::string owner=argv[3];auto stream=std::make_shared<core::SharedStream>(media::SourceSpec{media::SourceSpec::Kind::File,"unused"});pullInjected=true;pending=sample;
    auto exercise=[&](auto& w,auto& branch){branch.track=t;branch.announced_ready=true;branch.sink=gst_element_factory_make("appsink",nullptr);w.weak_stream_=stream;w.running_=true;runningFlag=&w.running_;try{w.SampleLoop(&branch);}catch(const std::bad_alloc&){threw=true;}ok=!threw&&sampleDead&&maps==unmaps&&!w.running_;};
    if(owner=="rtsp"){RtspSourceWorker w({media::SourceSpec::Kind::Rtsp,"unused"});RtspSourceWorker::SinkBranch b;exercise(w,b);}else{UriSourceWorker w({media::SourceSpec::Kind::Http,"unused"});UriSourceWorker::EncodeBranch b;exercise(w,b);}
    if(!sampleDead)gst_sample_unref(sample);
   }else {FileSourceWorker w({media::SourceSpec::Kind::File,"unused"});w.descriptor_.tracks.push_back(t);auto stream=std::make_shared<core::SharedStream>(media::SourceSpec{media::SourceSpec::Kind::File,"unused"});w.weak_stream_=stream;w.running_=true;runningFlag=&w.running_;pullInjected=true;pending=sample;auto* sink=gst_element_factory_make("appsink",nullptr);
    try{w.SampleLoop(sink,media::MediaKind::Video);}catch(const std::bad_alloc&){threw=true;}gst_object_unref(sink);ok=!threw&&sampleDead&&maps==unmaps&&!w.running_;if(!sampleDead)gst_sample_unref(sample);
   }
   if(maps!=unmaps){gst_buffer_unmap(heldBuffer,&heldMap);}gst_buffer_unref(b);Need(bufferDead,"buffer-retained");Need(ok,"sample-map-exception-cleanup");
  }else throw std::runtime_error("unknown-case");
 }catch(const std::exception& e){ok=false;why=e.what();}
 const auto beforeCleanup=Alive();ReclaimObserved();std::cout<<(ok?"PASS":"FAIL")<<" case="<<mode<<" created="<<made<<" retained="<<beforeCleanup<<" maps="<<maps<<" unmaps="<<unmaps<<" reason="<<why<<'\n';return ok?0:1;}
