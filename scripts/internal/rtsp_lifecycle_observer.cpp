// 파일 용도: 제품 소스와 바이너리를 그대로 사용해 dyld로 수명을 관측한다.
// SDK 디버그 훅은 고정 크기의 숫자만 기록한다. 메시지 서식화나 할당,
// 스택 탐색, 파일 입출력, 콜백 호출, 추가 잠금을 수행하지 않는다.
#include <gst/app/gstappsrc.h>
#include <gst/rtsp-server/rtsp-server.h>
#include <array>
#include <atomic>
#include <chrono>
#include <thread>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <pthread.h>
#include <fcntl.h>
#include <unistd.h>
namespace life {
enum EventId : unsigned { Client=1,Media,App,Play,Teardown,Target,Prepared,Unprepared,Destroyed,Push,Returned,Unlock,UnlockStop,Start,Stop,Reject,Output,Closed,UnprepareEnter,UnprepareReturn };
constexpr size_t capacity=65536,objectCapacity=128;
struct Context { std::atomic<const void*> pointer{nullptr}; uint64_t id=0,media=0,client=0,cycle=0,kind=0; std::atomic<uint64_t> epoch{0}; };
struct Record { std::atomic<uint64_t> ready{0}; std::array<uint64_t,15> values{}; };
static_assert(std::atomic<uint64_t>::is_always_lock_free);
std::array<Context,objectCapacity> contexts;
std::array<Record,capacity> records;
std::atomic<uint64_t> count{0},objects{0},pushes{0},errors{0},written{0};
std::atomic<bool> running{false};
std::thread writer;
thread_local uint64_t currentPush=0;
uint64_t Now(){return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();}
uint64_t Thread(){thread_local uint64_t id=[](){uint64_t v=0;pthread_threadid_np(nullptr,&v);return v;}();return id;}
Context* Find(const void* p){if(!p)return nullptr;for(auto& c:contexts)if(c.pointer.load(std::memory_order_acquire)==p)return &c;return nullptr;}
uint64_t Emit(EventId type,Context* c,int64_t a=0,int64_t b=0,int64_t d=0){
 const auto n=count.fetch_add(1,std::memory_order_relaxed);if(n>=capacity){errors.fetch_or(1);return 0;}
 auto& r=records[n];r.values={type,Now(),Thread(),c?c->id:0,c?c->media:0,c?c->client:0,c?c->cycle:0,currentPush,static_cast<uint64_t>(a),static_cast<uint64_t>(b),static_cast<uint64_t>(d),c?c->kind:0,0,0,0};
 r.ready.store(n+1,std::memory_order_release);return n+1;
}
void Gone(gpointer data,GObject*){auto* c=static_cast<Context*>(data);Emit(Destroyed,c);c->pointer.store(nullptr,std::memory_order_release);}
Context* Bind(GObject* p,uint64_t kind,Context* parent=nullptr){
 if(auto* c=Find(p))return c;
 auto n=objects.fetch_add(1);if(n>=objectCapacity){errors.fetch_or(2);return nullptr;}
 auto& c=contexts[n];c.id=n+1;c.kind=kind;if(parent){c.media=parent->media;c.client=parent->client;c.cycle=parent->cycle;}
 if(kind==3){c.media=c.id;c.cycle=c.id;}if(kind==4)c.client=c.id;
 c.pointer.store(p,std::memory_order_release);g_object_weak_ref(p,Gone,&c);return &c;
}
void Debug(GstDebugCategory* category,GstDebugLevel,const gchar* file,const gchar* function,gint line,GObject* object,GstDebugMessage*,gpointer){
 const char* base=std::strrchr(file,'/');base=base?base+1:file;
 if(std::strcmp(base,"gstappsrc.c")||std::strcmp(gst_debug_category_get_name(category),"appsrc"))return;
 auto* c=Find(object);if(!c||(c->kind!=1&&c->kind!=2))return;
 EventId event;bool setter=true;
 if(line==1162&&!std::strcmp(function,"gst_app_src_unlock"))event=Unlock;
 else if(line==1177&&!std::strcmp(function,"gst_app_src_unlock_stop"))event=UnlockStop;
 else if(line==1192&&!std::strcmp(function,"gst_app_src_start"))event=Start;
 else if(line==1216&&!std::strcmp(function,"gst_app_src_stop"))event=Stop;
 else if(line==2749&&!std::strcmp(function,"gst_app_src_push_internal")){event=Reject;setter=false;}
 else return;
 const auto seq=Emit(event,c,setter?line:c->epoch.load(std::memory_order_relaxed),0,0);
 if(setter)c->epoch.store(seq,std::memory_order_relaxed); // Same SDK priv mutex serializes setter/rejection.
}
void DefaultLog(GstDebugCategory* c,GstDebugLevel l,const gchar* file,const gchar* fn,gint line,GObject* o,GstDebugMessage* m,gpointer){
 if(l>GST_LEVEL_WARNING&&!std::strcmp(gst_debug_category_get_name(c),"appsrc"))return;
 gst_debug_log_default(c,l,file,fn,line,o,m,nullptr);
}
void WriteLoop(int fd){
 uint64_t next=0;
 while(running.load(std::memory_order_acquire)||next<count.load()){
  while(next<capacity&&next<count.load()&&records[next].ready.load(std::memory_order_acquire)==next+1){
   const auto& v=records[next].values;char line[800];int len=std::snprintf(line,sizeof(line),"{\"seq\":%llu,\"event\":%llu,\"ns\":%llu,\"thread\":%llu,\"id\":%llu,\"media\":%llu,\"client\":%llu,\"cycle\":%llu,\"push\":%llu,\"a\":%lld,\"b\":%lld,\"d\":%lld,\"kind\":%llu}\n",(unsigned long long)(next+1),(unsigned long long)v[0],(unsigned long long)v[1],(unsigned long long)v[2],(unsigned long long)v[3],(unsigned long long)v[4],(unsigned long long)v[5],(unsigned long long)v[6],(unsigned long long)v[7],(long long)v[8],(long long)v[9],(long long)v[10],(unsigned long long)v[11]);
   if(len<=0||len>=int(sizeof(line))||write(fd,line,len)!=len)errors.fetch_or(4);else written.fetch_add(1);++next;
  }
  if(next>=capacity){errors.fetch_or(1);break;}
  if(!running.load()&&next<count.load()&&records[next].ready.load()!=next+1){errors.fetch_or(8);break;}
  // 백그라운드 스레드만 소비한다. SDK와 제품 콜백은 이 스레드를 기다리지 않는다.
  if(running.load())std::this_thread::sleep_for(std::chrono::milliseconds(10));
 }
 if(close(fd))errors.fetch_or(4);
}
void Finish(){
 if(!running.exchange(false))return;writer.join();
 const char* dir=std::getenv("MEDIA_SERVER_RTSP_LIFECYCLE_DIR");char p[2048];std::snprintf(p,sizeof(p),"%s/summary.json",dir);
 int fd=open(p,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW,0600);if(fd<0)return;
 const char* run=std::getenv("MEDIA_SERVER_TEST_EXTERNAL_OWNER_RUN");
 dprintf(fd,"{\"complete\":true,\"runId\":\"%s\",\"pid\":%d,\"errors\":%llu,\"events\":%llu,\"written\":%llu,\"capacity\":%zu,\"recordBytes\":%zu,\"objects\":%llu}\n",run?run:"",getpid(),(unsigned long long)errors.load(),(unsigned long long)count.load(),(unsigned long long)written.load(),capacity,sizeof(Record),(unsigned long long)objects.load());close(fd);
}
void Install(){
 static std::atomic<bool> initialized{false};if(initialized.exchange(true))return;
 const char* dir=std::getenv("MEDIA_SERVER_RTSP_LIFECYCLE_DIR");if(!dir)return;
 for(auto& r:records)r.ready.store(0); // Prefault fixed storage before any SDK hook.
 char p[2048];std::snprintf(p,sizeof(p),"%s/events.jsonl",dir);int fd=open(p,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW,0600);if(fd<0){errors.fetch_or(4);return;}
 running.store(true);writer=std::thread(WriteLoop,fd);std::atexit(Finish);
 gst_debug_remove_log_function(gst_debug_log_default);gst_debug_add_log_function(DefaultLog,nullptr,nullptr);gst_debug_add_log_function(Debug,nullptr,nullptr);gst_debug_set_threshold_for_name("appsrc",GST_LEVEL_DEBUG);
}
GstRTSPMedia* ContextMedia(GstRTSPContext* x){return x&&x->sessmedia?gst_rtsp_session_media_get_media(x->sessmedia):(x?x->media:nullptr);}
void OnPlay(GstRTSPClient* c,GstRTSPContext* x,gpointer){auto* m=Find(ContextMedia(x));Emit(Play,m,Find(c)?Find(c)->id:0);}
void OnTeardown(GstRTSPClient* c,GstRTSPContext* x,gpointer){auto* m=Find(ContextMedia(x));Emit(Teardown,m,Find(c)?Find(c)->id:0);}
void OnClosed(GstRTSPClient* c,gpointer){Emit(Closed,Find(c));}
void OnClient(GstRTSPServer*,GstRTSPClient* client,gpointer){auto* c=Bind(G_OBJECT(client),4);Emit(Client,c);g_signal_connect(client,"play-request",G_CALLBACK(OnPlay),nullptr);g_signal_connect(client,"teardown-request",G_CALLBACK(OnTeardown),nullptr);g_signal_connect(client,"closed",G_CALLBACK(OnClosed),nullptr);}
void OnTarget(GstRTSPMedia* m,GstState s,gpointer){Emit(Target,Find(m),s);}
void OnPrepared(GstRTSPMedia* m,gpointer){Emit(Prepared,Find(m));}
void OnUnprepared(GstRTSPMedia* m,gpointer){Emit(Unprepared,Find(m));}
GstPadProbeReturn OnOutput(GstPad*,GstPadProbeInfo* info,gpointer data){auto* buffer=GST_PAD_PROBE_INFO_BUFFER(info);if(buffer)Emit(Output,static_cast<Context*>(data),GST_BUFFER_PTS(buffer),GST_BUFFER_DTS(buffer));return GST_PAD_PROBE_OK;}
void MediaBind(GstRTSPMedia* m,GstElement* element,GstRTSPClient* client){
 if(Find(m))return;auto* parent=Find(client);if(!parent){errors.fetch_or(16);return;}
 auto* c=Bind(G_OBJECT(m),3,parent);if(!c)return;Emit(Media,c,gst_rtsp_media_is_shared(m));
 for(const char* name:{"video_src","audio_src"}){auto* app=gst_bin_get_by_name_recurse_up(GST_BIN(element),name);if(app){auto* a=Bind(G_OBJECT(app),name[0]=='v'?1:2,c);Emit(App,a);auto* pad=gst_element_get_static_pad(app,"src");if(pad){gst_pad_add_probe(pad,GST_PAD_PROBE_TYPE_BUFFER,OnOutput,a,nullptr);gst_object_unref(pad);}gst_object_unref(app);}}
 g_signal_connect(m,"target-state",G_CALLBACK(OnTarget),nullptr);g_signal_connect(m,"prepared",G_CALLBACK(OnPrepared),nullptr);g_signal_connect(m,"unprepared",G_CALLBACK(OnUnprepared),nullptr);
}
GstRTSPServer* ServerNew(){auto* p=gst_rtsp_server_new();Install();if(running.load())g_signal_connect(p,"client-connected",G_CALLBACK(OnClient),nullptr);return p;}
GstElement* Element(GstRTSPMedia* m){auto* p=gst_rtsp_media_get_element(m);auto* x=gst_rtsp_context_get_current();if(running.load()&&p&&x&&x->client)MediaBind(m,p,x->client);return p;}
GstFlowReturn PushBuffer(GstAppSrc* app,GstBuffer* b){auto* c=Find(app);if(!c)return gst_app_src_push_buffer(app,b);auto previous=currentPush;currentPush=pushes.fetch_add(1)+1;Emit(Push,c,GST_BUFFER_PTS(b),GST_BUFFER_DTS(b));auto result=gst_app_src_push_buffer(app,b);Emit(Returned,c,result,c->epoch.load());currentPush=previous;return result;}
gboolean Unprepare(GstRTSPMedia* m){auto* c=Find(m);if(c)Emit(UnprepareEnter,c);auto result=gst_rtsp_media_unprepare(m);if(c)Emit(UnprepareReturn,c,result);return result;}
}
#define INTERPOSE(replacement,original) __attribute__((used)) static const struct {decltype(&original) replacement_pointer;decltype(&original) original_pointer;} interpose_##original __attribute__((section("__DATA,__interpose")))={replacement,original}
INTERPOSE(life::ServerNew,gst_rtsp_server_new);
INTERPOSE(life::Element,gst_rtsp_media_get_element);
INTERPOSE(life::PushBuffer,gst_app_src_push_buffer);
INTERPOSE(life::Unprepare,gst_rtsp_media_unprepare);
