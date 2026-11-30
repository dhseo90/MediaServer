// 파일 용도: VP01의 격리 RTSP 서버와 전용 이벤트 컨텍스트를 관리한다.
#pragma once
#include "vp01_native_peer.h"
#include "vp01_startup_trace.h"
#include <gst/rtsp-server/rtsp-server.h>
namespace vp01 {
struct RtspFixture {
 GstRTSPServer* server{};GMainContext* context{};GMainLoop* loop{};GSource* source{};std::thread thread;int port=0;
 std::mutex ready_mu;std::condition_variable ready_cv;bool dispatched=false;
 std::shared_ptr<StartupEvents> events;
 static void Request(GstRTSPClient* client,GstRTSPContext* request,gpointer p){auto& d=*static_cast<StartupTrace::Data*>(p);d.events->Add("server-"+std::string(gst_rtsp_method_as_text(request->method)),StartupEvents::Id(client),d.owner);}
 static void Client(GstRTSPServer*,GstRTSPClient* client,gpointer p){auto d=*static_cast<StartupTrace::Data*>(p);d.events->Add("server-client",StartupEvents::Id(client),d.owner);
  for(const char* signal:{"describe-request","setup-request","play-request","teardown-request"})StartupTrace::Connect(client,signal,G_CALLBACK(Request),d);
  StartupTrace::Connect(client,"closed",G_CALLBACK(+[](GstRTSPClient* c,gpointer p){auto& d=*static_cast<StartupTrace::Data*>(p);d.events->Add("server-client-closed",StartupEvents::Id(c),d.owner);}),d);}
 static void Media(GstRTSPMediaFactory*,GstRTSPMedia* media,gpointer p){auto d=*static_cast<StartupTrace::Data*>(p);d.events->Add("server-media-configure",StartupEvents::Id(media),d.owner);
  StartupTrace::Connect(media,"prepared",G_CALLBACK(+[](GstRTSPMedia* m,gpointer p){auto& d=*static_cast<StartupTrace::Data*>(p);d.events->Add("server-media-prepared",StartupEvents::Id(m),d.owner);}),d);
  StartupTrace::Connect(media,"unprepared",G_CALLBACK(+[](GstRTSPMedia* m,gpointer p){auto& d=*static_cast<StartupTrace::Data*>(p);d.events->Add("server-media-unprepared",StartupEvents::Id(m),d.owner);}),d);}
 // run_context=false는 이전 컨텍스트의 결정적 반례에서만 사용한다.
 explicit RtspFixture(bool run_context=true,std::shared_ptr<StartupEvents> observed={}):events(observed?std::move(observed):std::make_shared<StartupEvents>()){
 try{context=run_context?g_main_context_new():g_main_context_ref(g_main_context_default());
 server=gst_rtsp_server_new();gst_rtsp_server_set_address(server,"127.0.0.1");gst_rtsp_server_set_service(server,"0");auto* mounts=gst_rtsp_server_get_mount_points(server);auto* factory=gst_rtsp_media_factory_new();
 gst_rtsp_media_factory_set_launch(factory,"( videotestsrc is-live=true pattern=ball ! video/x-raw,format=I420,width=1280,height=720,framerate=15/1 ! x264enc tune=zerolatency speed-preset=ultrafast bitrate=2000 vbv-buf-capacity=1000 nal-hrd=vbr key-int-max=14 bframes=0 ! video/x-h264,profile=baseline ! h264parse ! rtph264pay name=pay0 pt=96 config-interval=1 )");
 StartupTrace::Data data{events,StartupEvents::Id(server),{}};StartupTrace::Connect(server,"client-connected",G_CALLBACK(Client),data);StartupTrace::Connect(factory,"media-configure",G_CALLBACK(Media),data);
 gst_rtsp_media_factory_set_shared(factory,TRUE);gst_rtsp_mount_points_add_factory(mounts,"/fixture",factory);g_object_unref(mounts);events->Add("server-mount",data.owner,"/fixture");
 source=gst_rtsp_server_create_source(server,nullptr,nullptr);if(!source||!g_source_attach(source,context))throw std::runtime_error("RTSP fixture listen");port=gst_rtsp_server_get_bound_port(server);if(port<=0)throw std::runtime_error("RTSP fixture bound port");events->Add("server-listen",data.owner,std::to_string(port));
 if(run_context){loop=g_main_loop_new(context,FALSE);auto* ready=g_idle_source_new();g_source_set_callback(ready,+[](gpointer p){auto& self=*static_cast<RtspFixture*>(p);{std::lock_guard lock(self.ready_mu);self.dispatched=true;self.events->Add("server-context-dispatched",StartupEvents::Id(self.server));}self.ready_cv.notify_all();return G_SOURCE_REMOVE;},this,nullptr);g_source_attach(ready,context);g_source_unref(ready);
  thread=std::thread([this]{g_main_context_push_thread_default(context);g_main_loop_run(loop);g_main_context_pop_thread_default(context);});std::unique_lock lock(ready_mu);if(!ready_cv.wait_for(lock,std::chrono::seconds(2),[this]{return dispatched;}))throw std::runtime_error("RTSP fixture context not dispatched");}
 }catch(...){Close();throw;}}
 void Close(){
 // 폴링 소유자를 반환한 뒤 리스너의 GSource와 소켓을 해제한다.
 // 제품의 사용자 컨텍스트 RTSP 서버 Stop()과 같은 순서다.
 if(loop&&thread.joinable()){auto* quit=g_idle_source_new();g_source_set_callback(quit,+[](gpointer p){g_main_loop_quit(static_cast<GMainLoop*>(p));return G_SOURCE_REMOVE;},loop,nullptr);g_source_attach(quit,context);g_source_unref(quit);thread.join();events->Add("server-context-joined",StartupEvents::Id(server));}
 if(source){g_source_destroy(source);g_source_unref(source);source=nullptr;events->Add("server-listener-destroyed",StartupEvents::Id(server));}
 if(server){auto* clients=gst_rtsp_server_client_filter(server,+[](GstRTSPServer*,GstRTSPClient* client,gpointer){gst_rtsp_client_close(client);return GST_RTSP_FILTER_REMOVE;},nullptr);g_list_free_full(clients,g_object_unref);events->Add("server-stopped",StartupEvents::Id(server));g_object_unref(server);server=nullptr;}
 if(loop){g_main_loop_unref(loop);loop=nullptr;}if(context){g_main_context_unref(context);context=nullptr;}}
 ~RtspFixture(){Close();}
 std::string Url()const{return "rtsp://127.0.0.1:"+std::to_string(port)+"/fixture";}
};
}
