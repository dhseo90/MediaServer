#pragma once
// 파일 용도: 검증 콜백은 미디어 버퍼를 보유하거나 준비 상태를 기다리지 않으며
// SDK 상태를 바꾸지도 않는다. 파이프라인과 URI로 소스를 식별한다.
#include <gst/gst.h>
#include <gst/rtsp/gstrtspmessage.h>
#include <chrono>
#include <fstream>
#include <iomanip>
#include <memory>
#include <mutex>
#include <set>
#include <string>
#include <vector>
namespace vp01 {
struct StartupEvents {
 struct Row {std::uint64_t ns;std::string kind,owner,detail;};
 std::mutex mu;std::vector<Row> rows;std::set<std::string> seen;
 static std::string Id(const void* p){return std::to_string(reinterpret_cast<std::uintptr_t>(p));}
 void Add(std::string kind,std::string owner,std::string detail={},bool once=false){
  std::lock_guard lock(mu);if(once&&!seen.insert(kind+":"+owner).second)return;
  rows.push_back({static_cast<std::uint64_t>(std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count()),std::move(kind),std::move(owner),std::move(detail)});
 }
 bool Has(const std::string& kind){std::lock_guard lock(mu);for(const auto& r:rows)if(r.kind==kind)return true;return false;}
 void Write(const std::string& path){std::lock_guard lock(mu);std::ofstream out(path);for(const auto& r:rows)out<<"{\"monoNs\":"<<r.ns<<",\"kind\":"<<std::quoted(r.kind)<<",\"owner\":"<<std::quoted(r.owner)<<",\"detail\":"<<std::quoted(r.detail)<<"}\n";if(!out)throw std::runtime_error("startup evidence output");}
};
struct StartupTrace {
 struct Data {std::shared_ptr<StartupEvents> events;std::string owner,kind;};
 std::shared_ptr<StartupEvents> events=std::make_shared<StartupEvents>();guint signal=0;gulong hook=0;
 static void Destroy(gpointer p,GClosure*){delete static_cast<Data*>(p);}
 static void Connect(gpointer object,const char* name,GCallback callback,const Data& d){g_signal_connect_data(object,name,callback,new Data(d),Destroy,GConnectFlags(0));}
 static GstPadProbeReturn Buffer(GstPad* pad,GstPadProbeInfo* info,gpointer p){auto& d=*static_cast<Data*>(p);auto* b=GST_PAD_PROBE_INFO_BUFFER(info);if(b)d.events->Add(d.kind,d.owner,"bytes="+std::to_string(gst_buffer_get_size(b))+" linked="+std::to_string(gst_pad_is_linked(pad)),true);return GST_PAD_PROBE_OK;}
 static void Probe(GstPad* pad,const Data& d){if(pad)gst_pad_add_probe(pad,GST_PAD_PROBE_TYPE_BUFFER,Buffer,new Data(d),+[](gpointer p){delete static_cast<Data*>(p);});}
 static gboolean Send(GstElement* source,GstRTSPMessage* message,gpointer p){auto& d=*static_cast<Data*>(p);GstRTSPMethod method;const gchar* uri=nullptr;GstRTSPVersion version;
  if(gst_rtsp_message_parse_request(message,&method,&uri,&version)==GST_RTSP_OK)d.events->Add("client-"+std::string(gst_rtsp_method_as_text(method)),d.owner,uri?uri:"");return TRUE;}
 static void Sdp(GstElement*,gpointer,gpointer p){auto& d=*static_cast<Data*>(p);d.events->Add("client-SDP",d.owner);}
 static void Pad(GstElement*,GstPad* pad,gpointer p){auto d=*static_cast<Data*>(p);d.events->Add("client-dynamic-pad",d.owner,GST_PAD_NAME(pad));d.kind="client-first-RTP";Probe(pad,d);}
 static void Message(GstBus*,GstMessage* message,gpointer p){auto& d=*static_cast<Data*>(p);
  if(GST_MESSAGE_TYPE(message)==GST_MESSAGE_ERROR||GST_MESSAGE_TYPE(message)==GST_MESSAGE_EOS)d.events->Add("client-bus-"+std::string(GST_MESSAGE_TYPE_NAME(message)),d.owner);
  if(GST_MESSAGE_TYPE(message)==GST_MESSAGE_STATE_CHANGED&&GST_IS_PIPELINE(GST_MESSAGE_SRC(message))){GstState old,next,pending;gst_message_parse_state_changed(message,&old,&next,&pending);d.events->Add("client-state",d.owner,std::string(gst_element_state_get_name(old))+"->"+gst_element_state_get_name(next));}}
 static gboolean ElementAdded(GSignalInvocationHint*,guint n,const GValue* v,gpointer p){if(n<2)return TRUE;auto& self=*static_cast<StartupTrace*>(p);auto* bin=GST_BIN(g_value_get_object(&v[0]));auto* child=GST_ELEMENT(g_value_get_object(&v[1]));if(!GST_IS_PIPELINE(bin))return TRUE;
  auto* factory=gst_element_get_factory(child);const char* name=factory?gst_plugin_feature_get_name(GST_PLUGIN_FEATURE(factory)):"";Data d{self.events,StartupEvents::Id(bin),{}};
  if(std::string(name)=="rtspsrc"&&std::string(GST_ELEMENT_NAME(child))=="rtsp_source"){
   self.events->Add("client-created",d.owner);Connect(child,"before-send",G_CALLBACK(Send),d);Connect(child,"on-sdp",G_CALLBACK(Sdp),d);Connect(child,"pad-added",G_CALLBACK(Pad),d);
   auto* bus=gst_element_get_bus(GST_ELEMENT(bin));gst_bus_enable_sync_message_emission(bus);Connect(bus,"sync-message",G_CALLBACK(Message),d);gst_object_unref(bus);
  }else if(std::string(name)=="h264parse"){
   auto* source=gst_bin_get_by_name(bin,"rtsp_source");if(source){gchar* uri=nullptr;g_object_get(source,"location",&uri,nullptr);self.events->Add("client-parser",d.owner,uri?uri:"");g_free(uri);gst_object_unref(source);d.kind="client-first-parsed-AU";auto* pad=gst_element_get_static_pad(child,"src");Probe(pad,d);if(pad)gst_object_unref(pad);}
  }return TRUE;
 }
 StartupTrace(){gst_init(nullptr,nullptr);auto* klass=g_type_class_ref(GST_TYPE_BIN);signal=g_signal_lookup("element-added",GST_TYPE_BIN);hook=g_signal_add_emission_hook(signal,0,ElementAdded,this,nullptr);g_type_class_unref(klass);if(!hook)throw std::runtime_error("startup observation hook");}
 ~StartupTrace(){if(hook)g_signal_remove_emission_hook(signal,hook);}
};
}
