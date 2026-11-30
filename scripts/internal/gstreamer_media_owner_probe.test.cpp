// 파일 용도: 실제 GstRTSPMediaFactory/prepare/SDK Bus/Signal/unprepare 직접 검사.
#include <atomic>
#include <condition_variable>
#include <future>
#include <iostream>
#include <memory>
#include <mutex>
#include <thread>
#include <vector>
#include <string>
#include <chrono>
#include <stdexcept>
#include <cstdarg>
#include <cstring>
#include <cstdlib>
#include <spawn.h>
#include <sys/wait.h>
#include <signal.h>
#include <unistd.h>
extern char **environ;
#include "recording/shutdown_diagnostic.h"
#include "ingress/gstreamer_rtsp_server.h"
#include <chrono>
#include <iostream>
#include <sstream>
#include <memory>
#include <array>
#include <mutex>
#include "app_config.h"
#include "core/runtime_debug_counters.h"
#include "core/gst_decode_compatibility.h"
#include "ingress/gst_pipeline_builder.h"
#include "core/source_request_parser.h"
#include "ingress/rtsp_egress_session.h"
#include "ingress/rtsp_request_context.h"
#include "stdafx.h"
#include <gst/app/gstappsrc.h>
#include <gst/gst.h>
#include <gst/rtsp/gstrtsptransport.h>
#include <gst/rtsp-server/rtsp-server.h>
static std::atomic<bool> failAllocation{false};
void* operator new(std::size_t n){if(failAllocation.exchange(false))throw std::bad_alloc();if(auto* p=std::malloc(n?n:1))return p;throw std::bad_alloc();}
void operator delete(void* p)noexcept{std::free(p);}void operator delete(void* p,std::size_t)noexcept{std::free(p);}
static unsigned connectionCalls=0,failConnection=0;static bool blockMessage=false,entered=false,resumeMessage=false;static std::mutex blockMu;static std::condition_variable blockCv;
struct Wrapped {GCallback fn;gpointer data;GClosureNotify destroy;};
gboolean WrapMessage(GstRTSPMedia* m,GstMessage* msg,gpointer p){auto* w=static_cast<Wrapped*>(p);{std::unique_lock lock(blockMu);entered=true;blockCv.notify_all();blockCv.wait(lock,[]{return resumeMessage;});}return reinterpret_cast<gboolean(*)(GstRTSPMedia*,GstMessage*,gpointer)>(w->fn)(m,msg,w->data);}
gulong TestConnect(gpointer object,const gchar* name,GCallback callback,gpointer data,GClosureNotify destroy,GConnectFlags flags){
 if(++connectionCalls==failConnection)return 0;
 if(blockMessage&&std::strcmp(name,"handle-message")==0){auto* wrap=new Wrapped{callback,data,destroy};return g_signal_connect_data(object,name,G_CALLBACK(WrapMessage),wrap,+[](gpointer p,GClosure* c){auto* w=static_cast<Wrapped*>(p);w->destroy(w->data,c);delete w;},flags);}
 return g_signal_connect_data(object,name,callback,data,destroy,flags);
}
#define g_signal_connect_data TestConnect
#include PRODUCT_SOURCE
#undef g_signal_connect_data
namespace {
void Need(bool b,const char* reason){if(!b)throw std::runtime_error(reason);}
template<class F>void Until(F fn,const char* why){auto end=std::chrono::steady_clock::now()+std::chrono::seconds(5);while(std::chrono::steady_clock::now()<end){if(fn())return;std::this_thread::sleep_for(std::chrono::milliseconds(5));}Need(false,why);}
struct Dead {std::atomic<bool> value{false};};
auto Watch(GObject* o){auto d=std::make_shared<Dead>();g_object_weak_ref(o,+[](gpointer p,GObject*){auto* d=static_cast<std::shared_ptr<Dead>*>(p);(*d)->value=true;delete d;},new std::shared_ptr<Dead>(d));return d;}
std::atomic<unsigned> criticals{0},warnings{0};std::string lastCritical;
void Log(const gchar*,GLogLevelFlags level,const gchar* message,gpointer){if(level&G_LOG_LEVEL_CRITICAL){++criticals;lastCritical=message?message:"";}if(level&G_LOG_LEVEL_WARNING)++warnings;}
const char* launch="( videotestsrc is-live=true ! video/x-raw,width=160,height=90,framerate=30/1 ! x264enc tune=zerolatency speed-preset=ultrafast ! rtph264pay name=pay0 pt=96 )";
struct Fixture {
 GstRTSPMediaFactory* factory{};GstRTSPMedia* media{};GstElement* element{};GstElement* pipeline{};GstBus* bus{};GstRTSPThreadPool* pool{};
 std::shared_ptr<Dead> mediaDead,elementDead,pipelineDead,busDead;std::weak_ptr<ingress::MediaMessageOwner> stateDead;
 explicit Fixture(const char* text=launch){factory=gst_rtsp_media_factory_new();gst_rtsp_media_factory_set_launch(factory,text);gst_rtsp_media_factory_set_shared(factory,FALSE);gst_rtsp_media_factory_set_eos_shutdown(factory,FALSE);GstRTSPUrl* url=nullptr;Need(gst_rtsp_url_parse("rtsp://127.0.0.1:1/lifetime",&url)==GST_RTSP_OK,"url-parse");media=gst_rtsp_media_factory_construct(factory,url);gst_rtsp_url_free(url);Need(media,"media-construct");element=gst_rtsp_media_get_element(media);Need(GST_IS_BIN(element)&&!GST_IS_PIPELINE(element),"actual-media-element-not-bin");pipeline=GST_ELEMENT(gst_object_get_parent(GST_OBJECT(element)));Need(pipeline&&GST_IS_PIPELINE(pipeline),"sdk-pipeline-owner");bus=gst_pipeline_get_bus(GST_PIPELINE(pipeline));pool=gst_rtsp_thread_pool_new();mediaDead=Watch(G_OBJECT(media));elementDead=Watch(G_OBJECT(element));pipelineDead=Watch(G_OBJECT(pipeline));busDead=Watch(G_OBJECT(bus));}
 bool Install(){auto ok=ingress::InstallMediaMessageOwner(media,element);stateDead=ingress::GetMediaMessageOwner(media);return ok;}
 bool Prepare(){auto* t=gst_rtsp_thread_pool_get_thread(pool,GST_RTSP_THREAD_TYPE_MEDIA,nullptr);Need(t,"sdk-thread");return gst_rtsp_media_prepare(media,t);}
 void Close(){if(media)gst_rtsp_media_unprepare(media);}
 void Release(){if(media){Close();g_object_unref(media);media=nullptr;}if(element){gst_object_unref(element);element=nullptr;}if(pipeline){gst_object_unref(pipeline);pipeline=nullptr;}if(bus){gst_object_unref(bus);bus=nullptr;}if(factory){g_object_unref(factory);factory=nullptr;}if(pool){g_object_unref(pool);pool=nullptr;}}
 void AssertGone(){Release();Until([&]{return mediaDead->value&&elementDead->value&&pipelineDead->value&&busDead->value&&stateDead.expired();},"owner-reference-retained");}
 ~Fixture(){Release();}
};
std::uint64_t Messages(const ingress::MediaMessageOwnerRef& s){std::lock_guard lock(s->mutex);return s->messages;}
void EmitApplication(GstRTSPMedia* m){auto* msg=gst_message_new_application(GST_OBJECT(m),gst_structure_new_empty("owner-fixture"));gboolean result=FALSE;g_signal_emit_by_name(m,"handle-message::application",msg,&result);gst_message_unref(msg);Need(result,"sdk-result");}
void FullCycle(bool custom,std::uint64_t* last=nullptr){GMainContext* context=custom?g_main_context_new():nullptr;if(context)g_main_context_push_thread_default(context);Fixture f;Need(f.Install(),"install");auto s=ingress::GetMediaMessageOwner(f.media);if(last){Need(s->id>*last,"previous-owner-reused");*last=s->id;}auto* childbus=gst_element_get_bus(f.element);auto* spec=g_object_class_find_property(G_OBJECT_GET_CLASS(childbus),"enable-async");Need(spec&&(spec->flags&G_PARAM_CONSTRUCT_ONLY)&&(spec->flags&G_PARAM_WRITABLE)&&!(spec->flags&G_PARAM_READABLE),"async-property-contract");Need(childbus&&childbus!=f.bus&&GST_IS_BIN(f.element)&&GST_IS_PIPELINE(f.pipeline),"wrong-bus-distinction");gst_object_unref(childbus);Need(f.Prepare(),"prepare");Need(gst_rtsp_media_get_status(f.media)==GST_RTSP_MEDIA_STATUS_PREPARED,"prepared-status");auto count=Messages(s);Need(gst_element_post_message(f.pipeline,gst_message_new_application(GST_OBJECT(f.pipeline),gst_structure_new_empty("real-pipeline-message"))),"post-sdk-message");Until([&]{return Messages(s)>count;},"real-message-missing");{std::lock_guard lock(s->mutex);Need(s->prepared==1&&s->pipeline_identity==f.pipeline&&s->bus_identity==f.bus,"prepared-identity");}f.Close();Need(s->closing&&s->active==0&&s->handlers==std::array<gulong,3>{}&&s->pipeline_null_recorded,"terminal-observer-state");count=Messages(s);EmitApplication(f.media);Need(Messages(s)==count,"callback-after-unprepare");Need(!f.Install(),"reinstall-after-close");s.reset();f.AssertGone();if(context){g_main_context_pop_thread_default(context);g_main_context_unref(context);}}
void ClientCycles(){
 auto* server=gst_rtsp_server_new();g_object_set(server,"address","127.0.0.1","service","0",nullptr);auto* mounts=gst_rtsp_server_get_mount_points(server);auto* factory=gst_rtsp_media_factory_new();gst_rtsp_media_factory_set_launch(factory,launch);gst_rtsp_media_factory_set_shared(factory,FALSE);gst_rtsp_media_factory_set_protocols(factory,GST_RTSP_LOWER_TRANS_TCP);
 struct Observed {std::mutex mu;std::vector<std::shared_ptr<Dead>> media,element;std::vector<std::weak_ptr<ingress::MediaMessageOwner>> states;std::vector<std::uint64_t> ids;bool installOk=true;} o;
 g_signal_connect(factory,"media-configure",G_CALLBACK(+[](GstRTSPMediaFactory*,GstRTSPMedia* m,gpointer data){auto& o=*static_cast<Observed*>(data);auto* e=gst_rtsp_media_get_element(m);auto ok=ingress::InstallMediaMessageOwner(m,e);auto s=ingress::GetMediaMessageOwner(m);std::lock_guard lock(o.mu);o.installOk&=ok;o.media.push_back(Watch(G_OBJECT(m)));o.element.push_back(Watch(G_OBJECT(e)));o.states.push_back(s);o.ids.push_back(s?s->id:0);gst_object_unref(e);}),&o);
 gst_rtsp_mount_points_add_factory(mounts,"/native",factory);g_object_unref(mounts);auto* loop=g_main_loop_new(nullptr,FALSE);guint id=gst_rtsp_server_attach(server,nullptr);Need(id!=0,"native-server-attach");int port=gst_rtsp_server_get_bound_port(server);Need(port>0,"native-bound-port");std::thread loopThread([&]{g_main_loop_run(loop);});bool ok=true;std::string failure;
 try{for(unsigned cycle=0;cycle<2;++cycle){std::string uri="rtsp://127.0.0.1:"+std::to_string(port)+"/native";std::vector<std::string> a={"/opt/homebrew/bin/ffmpeg","-hide_banner","-nostdin","-loglevel","error","-rtsp_transport","tcp","-i",uri,"-t","0.6","-map","0:v:0","-an","-progress","pipe:1","-f","null","-"};std::vector<char*> args;for(auto& v:a)args.push_back(v.data());args.push_back(nullptr);pid_t pid=0;Need(posix_spawn(&pid,a[0].c_str(),nullptr,nullptr,args.data(),environ)==0,"native-client-spawn");int status=0;bool done=false;auto end=std::chrono::steady_clock::now()+std::chrono::seconds(15);while(std::chrono::steady_clock::now()<end){if(waitpid(pid,&status,WNOHANG)==pid){done=true;break;}std::this_thread::sleep_for(std::chrono::milliseconds(10));}if(!done){kill(pid,SIGTERM);waitpid(pid,&status,0);}Need(done&&WIFEXITED(status)&&WEXITSTATUS(status)==0,"native-client-play-teardown");Until([&]{std::lock_guard lock(o.mu);return o.installOk&&o.media.size()==cycle+1&&o.media.back()->value&&o.element.back()->value&&o.states.back().expired();},"native-cycle-owner-retained");}
 Need(o.ids.size()==2&&o.ids[0]>0&&o.ids[0]!=o.ids[1],"native-second-cycle-identity");
 }catch(const std::exception& e){ok=false;failure=e.what();}
 g_main_loop_quit(loop);loopThread.join();if(auto* source=g_main_context_find_source_by_id(nullptr,id))g_source_destroy(source);g_object_unref(server);g_main_loop_unref(loop);Need(ok,failure.c_str());std::cout<<"SDK_CLIENT_CYCLES=2 listener="<<port<<" closed-source=1\n";
}
}
int main(int argc,char** argv){gst_init(nullptr,nullptr);const std::string mode=argc>1?argv[1]:"normal";const guint h=g_log_set_handler("GStreamer",GLogLevelFlags(G_LOG_LEVEL_CRITICAL|G_LOG_LEVEL_WARNING),Log,nullptr);const guint gh=g_log_set_handler("GLib-GObject",GLogLevelFlags(G_LOG_LEVEL_CRITICAL|G_LOG_LEVEL_WARNING),Log,nullptr);bool pass=true;std::string why;
 try{
 if(mode=="normal"||mode=="default")FullCycle(false);
 else if(mode=="custom")FullCycle(true);
 else if(mode=="two-cycles"){std::uint64_t last=0;FullCycle(false,&last);FullCycle(false,&last);}
 else if(mode=="client-cycles")ClientCycles();
 else if(mode=="api"){Fixture f;GSignalQuery q{};g_signal_query(g_signal_lookup("handle-message",GST_TYPE_RTSP_MEDIA),&q);Need((q.signal_flags&G_SIGNAL_RUN_LAST)&&q.return_type==G_TYPE_BOOLEAN&&q.n_params==1&&q.param_types[0]==GST_TYPE_MESSAGE,"signal-api");Need(gst_version_string()!=nullptr,"version");f.AssertGone();}
 else if(mode=="invalid")Need(!ingress::InstallMediaMessageOwner(nullptr,nullptr),"invalid-owner-accepted");
 else if(mode=="allocation"){Fixture f;failAllocation=true;Need(!f.Install(),"allocation-failure-accepted");Need(!ingress::GetMediaMessageOwner(f.media),"allocation-owner-retained");f.AssertGone();}
 else if(mode.rfind("partial-",0)==0){Fixture f;connectionCalls=0;failConnection=std::stoul(mode.substr(8));Need(!f.Install(),"partial-install-accepted");auto s=ingress::GetMediaMessageOwner(f.media);Need(s&&s->closing&&s->handlers==std::array<gulong,3>{},"partial-handler-retained");EmitApplication(f.media);Need(Messages(s)==0,"partial-callback-entered");s.reset();f.AssertGone();}
 else if(mode=="duplicate"){Fixture f;Need(f.Install(),"install");auto s=ingress::GetMediaMessageOwner(f.media);auto id=s->id;Need(!f.Install(),"duplicate-installed");EmitApplication(f.media);Need(Messages(s)==1&&ingress::GetMediaMessageOwner(f.media)->id==id,"duplicate-callback-or-owner");ingress::CloseMediaMessageOwner(f.media,s);ingress::CloseMediaMessageOwner(f.media,s);Need(!f.Install(),"closed-reregistered");s.reset();f.AssertGone();}
 else if(mode=="sdk-watch-duplicate"){Fixture f;Need(f.Install()&&f.Prepare(),"prepare");auto* duplicate=gst_bus_create_watch(f.bus);Need(duplicate==nullptr,"duplicate-sdk-watch-installed");f.AssertGone();}
 else if(mode=="return-order"){Fixture f;Need(f.Install(),"install");auto s=ingress::GetMediaMessageOwner(f.media);auto* klass=GST_RTSP_MEDIA_GET_CLASS(f.media);auto original=klass->handle_message;static unsigned defaults=0;static bool orderOk=false;defaults=0;orderOk=false;klass->handle_message=+[](GstRTSPMedia* m,GstMessage*)->gboolean{++defaults;auto s=ingress::GetMediaMessageOwner(m);orderOk=Messages(s)==1;return FALSE;};auto* msg=gst_message_new_application(GST_OBJECT(f.media),gst_structure_new_empty("return-order"));gboolean result=TRUE;g_signal_emit_by_name(f.media,"handle-message::application",msg,&result);klass->handle_message=original;gst_message_unref(msg);Need(orderOk,"observer-must-precede-default");Need(!result&&defaults==1,"sdk-return-overridden");s.reset();f.AssertGone();}
 else if(mode=="prepare-failure"){Fixture f("( videotestsrc is-live=true ! identity error-after=1 ! video/x-raw,width=160,height=90,framerate=30/1 ! x264enc tune=zerolatency ! rtph264pay name=pay0 pt=96 )");Need(f.Install(),"install");Need(!f.Prepare(),"broken-media-prepare-accepted");auto s=ingress::GetMediaMessageOwner(f.media);Need(Messages(s)>0,"failed-prepare-message-missing");f.Close();Need(s->closing,"failed-prepare-not-closed");s.reset();f.AssertGone();}
 else if(mode=="concurrent"){blockMessage=true;Fixture f;Need(f.Install(),"install");auto s=ingress::GetMediaMessageOwner(f.media);std::weak_ptr<ingress::MediaMessageOwner> weak=s;std::atomic<bool> emitOk{false};g_object_ref(f.media);std::thread emitter([&]{EmitApplication(f.media);emitOk=true;g_object_unref(f.media);});{std::unique_lock lock(blockMu);Need(blockCv.wait_for(lock,std::chrono::seconds(5),[]{return entered;}),"callback-not-entered");}ingress::CloseMediaMessageOwner(f.media,s);Need(s->closing&&Messages(s)==0,"close-state");Need(!f.Install(),"registration-during-close");s.reset();Need(!weak.expired(),"inflight-closure-freed");{std::lock_guard lock(blockMu);resumeMessage=true;}blockCv.notify_all();emitter.join();Need(emitOk,"callback-return");auto end=ingress::GetMediaMessageOwner(f.media);Need(Messages(end)==0,"late-message-entered");end.reset();f.AssertGone();}
 else throw std::runtime_error("unknown-case");
 Need(criticals==0,"unexpected-gstreamer-critical");Need(warnings==0,"unexpected-gstreamer-warning");
 }catch(const std::exception& e){pass=false;why=e.what();}
 g_log_remove_handler("GStreamer",h);g_log_remove_handler("GLib-GObject",gh);gst_rtsp_thread_pool_cleanup();std::cout<<(pass?"PASS":"FAIL")<<" case="<<mode<<" critical="<<criticals<<" warning="<<warnings<<" reason="<<why<<" criticalText="<<lastCritical<<'\n';return pass?0:1;
}
