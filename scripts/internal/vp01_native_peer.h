#pragma once
#include "ingress/webrtc_transport_shutdown.h"
// 파일 용도: 검증 전용 루프백 피어의 실제 webrtcbin, ICE, DTLS, RTP, 디코더를 쓰고 준비 상태를 강제하지 않는다.
#include "ingress/webrtc_media_application_service.h"
#include "ingress/webrtc_validation_lifetime.h"
#include <gst/webrtc/webrtc.h>
#include <gst/sdp/sdp.h>
#include <gst/gst.h>
#include <atomic>
#include <mutex>
#include <condition_variable>
#include <vector>
#include <thread>
#include <cstdlib>
#include <stdexcept>
#include <chrono>
namespace vp01 {
inline void Need(bool value,const std::string& why){if(!value)throw std::runtime_error(why);}
inline std::uint64_t Mono(){return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();}
inline std::atomic<unsigned> peer_cleanup_failures{0};
struct Peer {
    GstElement *pipeline{},*rtc{},*queue{};std::atomic<unsigned> frames{0};std::atomic<bool> linked{false};
    std::mutex mu;std::vector<ingress::WebRtcMediaApplicationIceCandidate> ice;std::string error;
    struct Reply {std::mutex mu;std::condition_variable cv;bool done=false;GstPromiseResult result=GST_PROMISE_RESULT_PENDING;};
    static void Changed(GstPromise* p,gpointer data){auto state=*static_cast<std::shared_ptr<Reply>*>(data);{std::lock_guard lock(state->mu);state->result=gst_promise_wait(p);state->done=true;}state->cv.notify_all();}
    static GstPromise* Promise(std::shared_ptr<Reply>& r){r=std::make_shared<Reply>();return gst_promise_new_with_change_func(Changed,new std::shared_ptr<Reply>(r),+[](gpointer p){delete static_cast<std::shared_ptr<Reply>*>(p);});}
    static bool Wait(GstPromise* p,const std::shared_ptr<Reply>& r){std::unique_lock lock(r->mu);bool done=r->cv.wait_for(lock,std::chrono::seconds(5),[&]{return r->done;});lock.unlock();if(!done)gst_promise_interrupt(p);return done&&r->result==GST_PROMISE_RESULT_REPLIED;}
    static void Ice(GstElement*,guint index,gchar* candidate,gpointer data){auto& self=*static_cast<Peer*>(data);std::lock_guard lock(self.mu);self.ice.push_back({index,candidate});}
    static void Pad(GstElement*,GstPad* pad,gpointer data){auto& self=*static_cast<Peer*>(data);if(GST_PAD_DIRECTION(pad)!=GST_PAD_SRC)return;GstPad* sink=gst_element_get_static_pad(self.queue,"sink");const auto ok=gst_pad_link(pad,sink)==GST_PAD_LINK_OK;gst_object_unref(sink);self.linked=ok;if(!ok){std::lock_guard lock(self.mu);self.error="native peer pad link";}}
    static void Frame(GstElement*,GstBuffer*,GstPad*,gpointer data){++static_cast<Peer*>(data)->frames;}
    Peer(){try {
        GError* e=nullptr;pipeline=gst_parse_launch("webrtcbin name=receiver bundle-policy=max-bundle latency=0 queue name=input max-size-buffers=30 max-size-bytes=0 max-size-time=1000000000 ! rtph264depay ! h264parse ! avdec_h264 ! fakesink name=out sync=false async=false signal-handoffs=true",&e);
        if(e){std::string why=e->message;g_error_free(e);if(pipeline)gst_object_unref(pipeline);pipeline=nullptr;throw std::runtime_error(why);}Need(pipeline,"native peer parse");
        rtc=gst_bin_get_by_name(GST_BIN(pipeline),"receiver");queue=gst_bin_get_by_name(GST_BIN(pipeline),"input");auto* sink=gst_bin_get_by_name(GST_BIN(pipeline),"out");
        ingress::webrtc_validation::Watch(pipeline,rtc,1);
        Need(rtc&&queue&&sink,"native peer elements");g_signal_connect(rtc,"on-ice-candidate",G_CALLBACK(Ice),this);g_signal_connect(rtc,"pad-added",G_CALLBACK(Pad),this);g_signal_connect(sink,"handoff",G_CALLBACK(Frame),this);gst_object_unref(sink);
        Need(gst_element_set_state(pipeline,GST_STATE_PLAYING)!=GST_STATE_CHANGE_FAILURE,"native peer play");
    } catch(...) {Stop();throw;}
    }
    // 피어의 C callback은 이 fixture를 참조한다. 종료 미확정이면 자식 프로세스에서 실패를 남긴다.
    [[noreturn]] static void Unconfirmed(const char* stage) {
        std::fprintf(stderr, "[vp01-peer-cleanup] unconfirmed stage=%s\n", stage);
        std::fflush(stderr);
        std::_Exit(EXIT_FAILURE);
    }
    ~Peer(){Stop();}
    void Stop(){
        if(!pipeline)return;
        if(rtc){
            g_signal_handlers_disconnect_by_data(rtc,this);
            if (!ingress::detail::PreparePeerShutdown(pipeline)) Unconfirmed("READY");
            if (!ingress::detail::StopIceReceiveTasks(rtc)) Unconfirmed("ICE receive");
            if (!g_signal_lookup("close", G_OBJECT_TYPE(rtc))) Unconfirmed("missing close");
            std::shared_ptr<Reply> state;
            GstPromise* promise = nullptr;
            try { promise = Promise(state); }
            catch (const std::bad_alloc&) { Unconfirmed("close allocation"); }
            if (!promise) Unconfirmed("missing close promise");
            g_signal_emit_by_name(rtc, "close", promise);
            const bool closed = Wait(promise, state);
            gst_promise_unref(promise);
            if (!closed) Unconfirmed("close");
        }
        if (!ingress::detail::SettleElementState(pipeline, GST_STATE_NULL, 5 * GST_SECOND))
            Unconfirmed("NULL");
        if(queue)gst_object_unref(queue);if(rtc)gst_object_unref(rtc);gst_object_unref(pipeline);pipeline=rtc=queue=nullptr;
    }
    void Negotiate(ingress::WebRtcMediaApplicationEgressSession& product){
        std::string offer,why;Need(product.CreateOffer(&offer,&why),"product offer: "+why);
        GstSDPMessage* message=nullptr;gst_sdp_message_new(&message);Need(gst_sdp_message_parse_buffer(reinterpret_cast<const guint8*>(offer.data()),offer.size(),message)==GST_SDP_OK,"parse actual SDP");
        auto* remote=gst_webrtc_session_description_new(GST_WEBRTC_SDP_TYPE_OFFER,message);std::shared_ptr<Reply> state;GstPromise* p=Promise(state);g_signal_emit_by_name(rtc,"set-remote-description",remote,p);bool ok=Wait(p,state);gst_promise_unref(p);gst_webrtc_session_description_free(remote);Need(ok,"peer remote offer");
        p=Promise(state);g_signal_emit_by_name(rtc,"create-answer",nullptr,p);ok=Wait(p,state);GstWebRTCSessionDescription* answer=nullptr;if(ok)gst_structure_get(gst_promise_get_reply(p),"answer",GST_TYPE_WEBRTC_SESSION_DESCRIPTION,&answer,nullptr);gst_promise_unref(p);Need(ok&&answer,"peer answer");
        p=Promise(state);g_signal_emit_by_name(rtc,"set-local-description",answer,p);ok=Wait(p,state);gst_promise_unref(p);gchar* text=gst_sdp_message_as_text(answer->sdp);std::string local=text?text:"";g_free(text);gst_webrtc_session_description_free(answer);Need(ok&&!local.empty(),"peer local answer");Need(product.SetRemoteAnswer(local,&why),"product remote answer: "+why);Pump(product);
    }
    void Pump(ingress::WebRtcMediaApplicationEgressSession& product){
        for(const auto& c:product.TakePendingLocalIceCandidates())g_signal_emit_by_name(rtc,"add-ice-candidate",c.sdp_mline_index,c.candidate.c_str());
        std::vector<ingress::WebRtcMediaApplicationIceCandidate> pending;{std::lock_guard lock(mu);pending.swap(ice);Need(error.empty(),error);}for(const auto& c:pending)product.AddRemoteIceCandidate(c.sdp_mline_index,c.candidate);
        auto* bus=gst_element_get_bus(pipeline);auto* message=gst_bus_pop_filtered(bus,GST_MESSAGE_ERROR);gst_object_unref(bus);if(message){GError* e=nullptr;gchar* dbg=nullptr;gst_message_parse_error(message,&e,&dbg);std::string why=e?e->message:"peer error";g_clear_error(&e);g_free(dbg);gst_message_unref(message);throw std::runtime_error(why);}
    }
};
}
