#include <memory>
// 파일 요약: GStreamer WebRTC pipeline에서 반복되는 SDP/RTCP/clock 보정 유틸리티 구현이다.
// 동작 요약: RTCP feedback 제거, SDP sanitize, pipeline base time/latency 설정을 공통화한다.
// 동작 요약: WebRTC egress와 source ingest가 같은 workaround 정책을 쓰게 한다.
#include "ingress/webrtc_gst_utils.h"

#if MEDIA_SERVER_USE_GSTREAMER
#include <cstdlib>
#include <iostream>
#include <sstream>
#include <string>

#include "app_config.h"

namespace ingress::webrtc_gst {
namespace {

constexpr GstClockTime kWebRtcPipelineLatency = 0;

std::string StripRtcpFeedbackLines(const std::string& sdp_text) {
    std::istringstream input(sdp_text);
    std::ostringstream output;
    std::string line;
    while (std::getline(input, line)) {
        if (!line.empty() && line.back() == '\r') {
            line.pop_back();
        }
        if (line.rfind("a=rtcp-fb:", 0) == 0) {
            continue;
        }
        output << line << "\r\n";
    }
    return output.str();
}

bool SetRtcpFeedbackRetentionWindow(GObject* object) {
    if (object == nullptr) {
        return false;
    }

    GParamSpec* pspec = g_object_class_find_property(G_OBJECT_GET_CLASS(object), "rtcp-feedback-retention-window");
    if (pspec == nullptr || (pspec->flags & G_PARAM_WRITABLE) == 0) {
        return false;
    }

    // 주요 동작: 이 relay는 아직 RTX/NACK replay를 구현하지 않으므로 browser RTCP feedback 보관을 끈다.
    // 보관하면 재전송은 못 하고 noise만 늘어 GStreamer assertion을 유발할 수 있다.
    g_object_set(object, "rtcp-feedback-retention-window", static_cast<guint64>(0), nullptr);
    return true;
}

bool SetStringPropertyIfPresent(GObject* object, const char* property, const std::string& value) {
    if (object == nullptr || property == nullptr || value.empty()) {
        return false;
    }
    GParamSpec* pspec = g_object_class_find_property(G_OBJECT_GET_CLASS(object), property);
    if (pspec == nullptr || (pspec->flags & G_PARAM_WRITABLE) == 0) {
        return false;
    }
    g_object_set(object, property, value.c_str(), nullptr);
    return true;
}

// GStreamer 버전별 webrtcbin property 차이를 흡수하면서 ICE relay/all 정책을 적용한다.
bool SetIceTransportPolicyIfPresent(GObject* object, const std::string& value) {
    if (object == nullptr || value.empty()) {
        return false;
    }
    GParamSpec* pspec = g_object_class_find_property(G_OBJECT_GET_CLASS(object), "ice-transport-policy");
    if (pspec == nullptr || (pspec->flags & G_PARAM_WRITABLE) == 0) {
        return false;
    }

    const auto policy = value == "relay" ? GST_WEBRTC_ICE_TRANSPORT_POLICY_RELAY
                                         : GST_WEBRTC_ICE_TRANSPORT_POLICY_ALL;
    g_object_set(object, "ice-transport-policy", policy, nullptr);
    return true;
}

guint ConfigureRtcpFeedbackRetentionForObject(GObject* object) {
    if (object == nullptr) {
        return 0;
    }

    guint configured = SetRtcpFeedbackRetentionWindow(object) ? 1 : 0;
    GParamSpec* internal_session =
        g_object_class_find_property(G_OBJECT_GET_CLASS(object), "internal-session");
    if (internal_session == nullptr || (internal_session->flags & G_PARAM_READABLE) == 0) {
        return configured;
    }

    GObject* session = nullptr;
    g_object_get(object, "internal-session", &session, nullptr);
    if (session != nullptr) {
        configured += SetRtcpFeedbackRetentionWindow(session) ? 1 : 0;
        g_object_unref(session);
    }
    return configured;
}

guint ConfigureRtcpFeedbackRetentionForElementTree(GstElement* root) {
    if (root == nullptr) {
        return 0;
    }

    guint configured = ConfigureRtcpFeedbackRetentionForObject(G_OBJECT(root));
    if (!GST_IS_BIN(root)) {
        return configured;
    }

    GstIterator* iterator = gst_bin_iterate_recurse(GST_BIN(root));
    if (iterator == nullptr) {
        return configured;
    }

    GValue item = G_VALUE_INIT;
    bool done = false;
    while (!done) {
        switch (gst_iterator_next(iterator, &item)) {
            case GST_ITERATOR_OK: {
                GObject* object = G_OBJECT(g_value_get_object(&item));
                configured += ConfigureRtcpFeedbackRetentionForObject(object);
                g_value_reset(&item);
                break;
            }
            case GST_ITERATOR_RESYNC:
                gst_iterator_resync(iterator);
                break;
            case GST_ITERATOR_ERROR:
            case GST_ITERATOR_DONE:
                done = true;
                break;
        }
    }
    g_value_unset(&item);
    gst_iterator_free(iterator);
    return configured;
}

GQuark RtcpTimestampProbeQuark() {
    return g_quark_from_static_string("media-server-rtcp-timestamp-probe");
}

GstClockTime GetPipelineRunningTime(GstElement* pipeline) {
    if (pipeline == nullptr) {
        return GST_CLOCK_TIME_NONE;
    }

    GstClock* clock = gst_element_get_clock(pipeline);
    if (clock == nullptr) {
        return GST_CLOCK_TIME_NONE;
    }

    const GstClockTime now = gst_clock_get_time(clock);
    gst_object_unref(clock);

    const GstClockTime base_time = gst_element_get_base_time(pipeline);
    if (!GST_CLOCK_TIME_IS_VALID(now) || !GST_CLOCK_TIME_IS_VALID(base_time) || now < base_time) {
        return GST_CLOCK_TIME_NONE;
    }
    return now - base_time;
}

GstPadProbeReturn OnRtcpTimestampProbe(GstPad* /*pad*/, GstPadProbeInfo* info, gpointer user_data) {
    if (info == nullptr || (info->type & GST_PAD_PROBE_TYPE_BUFFER) == 0) {
        return GST_PAD_PROBE_OK;
    }

    GstBuffer* buffer = gst_pad_probe_info_get_buffer(info);
    if (buffer == nullptr || GST_CLOCK_TIME_IS_VALID(GST_BUFFER_PTS(buffer))) {
        return GST_PAD_PROBE_OK;
    }

    const GstClockTime running_time = GetPipelineRunningTime(static_cast<GstElement*>(user_data));
    if (!GST_CLOCK_TIME_IS_VALID(running_time)) {
        return GST_PAD_PROBE_OK;
    }

    GstBuffer* writable = gst_buffer_make_writable(buffer);
    GST_BUFFER_PTS(writable) = running_time;
    GST_BUFFER_DTS(writable) = running_time;
    GST_PAD_PROBE_INFO_DATA(info) = writable;
    return GST_PAD_PROBE_OK;
}

bool PadCapsLookLikeRtcp(GstPad* pad) {
    GstCaps* caps = gst_pad_query_caps(pad, nullptr);
    if (caps == nullptr) {
        return false;
    }

    bool is_rtcp = false;
    const guint size = gst_caps_get_size(caps);
    for (guint index = 0; index < size; ++index) {
        const GstStructure* structure = gst_caps_get_structure(caps, index);
        if (structure != nullptr && g_strcmp0(gst_structure_get_name(structure), "application/x-rtcp") == 0) {
            is_rtcp = true;
            break;
        }
    }
    gst_caps_unref(caps);
    return is_rtcp;
}

guint AttachRtcpTimestampProbeForPad(GstPad* pad, GstElement* pipeline) {
    if (pad == nullptr || pipeline == nullptr || GST_PAD_DIRECTION(pad) != GST_PAD_SINK) {
        return 0;
    }

    const gchar* pad_name = GST_PAD_NAME(pad);
    const bool name_matches = pad_name != nullptr && g_strrstr(pad_name, "rtcp") != nullptr;
    if (!name_matches && !PadCapsLookLikeRtcp(pad)) {
        return 0;
    }

    const GQuark quark = RtcpTimestampProbeQuark();
    if (g_object_get_qdata(G_OBJECT(pad), quark) != nullptr) {
        return 0;
    }

    gst_pad_add_probe(pad, GST_PAD_PROBE_TYPE_BUFFER, OnRtcpTimestampProbe, pipeline, nullptr);
    g_object_set_qdata(G_OBJECT(pad), quark, GUINT_TO_POINTER(1));
    return 1;
}

guint AttachRtcpTimestampProbesForElement(GstElement* element, GstElement* pipeline) {
    if (element == nullptr || pipeline == nullptr) {
        return 0;
    }

    GstIterator* iterator = gst_element_iterate_sink_pads(element);
    if (iterator == nullptr) {
        return 0;
    }

    guint attached = 0;
    GValue item = G_VALUE_INIT;
    bool done = false;
    while (!done) {
        switch (gst_iterator_next(iterator, &item)) {
            case GST_ITERATOR_OK: {
                GstPad* pad = GST_PAD(g_value_get_object(&item));
                attached += AttachRtcpTimestampProbeForPad(pad, pipeline);
                g_value_reset(&item);
                break;
            }
            case GST_ITERATOR_RESYNC:
                gst_iterator_resync(iterator);
                break;
            case GST_ITERATOR_ERROR:
            case GST_ITERATOR_DONE:
                done = true;
                break;
        }
    }
    g_value_unset(&item);
    gst_iterator_free(iterator);
    return attached;
}

guint AttachRtcpTimestampProbesForElementTree(GstElement* root, GstElement* pipeline) {
    if (root == nullptr || pipeline == nullptr) {
        return 0;
    }

    guint attached = AttachRtcpTimestampProbesForElement(root, pipeline);
    if (!GST_IS_BIN(root)) {
        return attached;
    }

    GstIterator* iterator = gst_bin_iterate_recurse(GST_BIN(root));
    if (iterator == nullptr) {
        return attached;
    }

    GValue item = G_VALUE_INIT;
    bool done = false;
    while (!done) {
        switch (gst_iterator_next(iterator, &item)) {
            case GST_ITERATOR_OK: {
                GstElement* element = GST_ELEMENT(g_value_get_object(&item));
                attached += AttachRtcpTimestampProbesForElement(element, pipeline);
                g_value_reset(&item);
                break;
            }
            case GST_ITERATOR_RESYNC:
                gst_iterator_resync(iterator);
                break;
            case GST_ITERATOR_ERROR:
            case GST_ITERATOR_DONE:
                done = true;
                break;
        }
    }
    g_value_unset(&item);
    gst_iterator_free(iterator);
    return attached;
}

}  // namespace

void ConfigurePipelineClockAndLatency(GstElement* element) {
    if (element == nullptr || !GST_IS_PIPELINE(element)) {
        return;
    }

    GstClock* clock = gst_system_clock_obtain();
    if (clock != nullptr) {
        gst_pipeline_use_clock(GST_PIPELINE(element), clock);
        gst_object_unref(clock);
    }
    gst_pipeline_set_latency(GST_PIPELINE(element), kWebRtcPipelineLatency);
}

// 격리 브라우저 검사에서만 libnice의 자동 NIC 열거를 소유 loopback 주소로 제한한다.
bool ConfigureOwnedLoopbackIce(GstElement* webrtcbin) {
    const char* port = std::getenv("MEDIA_SERVER_TEST_LOOPBACK_ICE_PORT");
    if (port == nullptr) return true;
    guint64 parsed = 0;
    const auto& config = app::GetAppConfig();
    if (!g_ascii_string_to_unsigned(port, 10, 1, 65535, &parsed, nullptr) ||
        config.http_listen_address != "127.0.0.1" || config.rtsp_listen_address != "127.0.0.1" ||
        config.webrtc_stun_server != "stun://127.0.0.1:" + std::to_string(parsed) ||
        !config.webrtc_turn_server.empty()) {
        return false;
    }
    if (!g_object_class_find_property(G_OBJECT_GET_CLASS(webrtcbin), "ice-agent")) return false;
    GObject* ice = nullptr;
    g_object_get(webrtcbin, "ice-agent", &ice, nullptr);
    if (!ice) return false;
    gboolean accepted = FALSE;
    if (g_signal_lookup("add-local-ip-address", G_OBJECT_TYPE(ice)) != 0) {
        g_signal_emit_by_name(ice, "add-local-ip-address", "127.0.0.1", &accepted);
    }
    g_object_unref(ice);
    if (accepted) g_object_set_data(G_OBJECT(webrtcbin), "owned-loopback-ice", GINT_TO_POINTER(1));
    return accepted;
}

void ConfigureIceServers(GstElement* webrtcbin) {
    if (webrtcbin == nullptr) {
        return;
    }

    const auto& config = app::GetAppConfig();
    const bool stun_set = SetStringPropertyIfPresent(G_OBJECT(webrtcbin), "stun-server", config.webrtc_stun_server);
    const bool turn_set = SetStringPropertyIfPresent(G_OBJECT(webrtcbin), "turn-server", config.webrtc_turn_server);
    const bool ice_policy_set =
        SetIceTransportPolicyIfPresent(G_OBJECT(webrtcbin), config.webrtc_ice_transport_policy);
    if (config.webrtc_trace && (stun_set || turn_set || ice_policy_set)) {
        std::cerr << "[webrtc] ice servers configured"
                  << " stun=" << (stun_set ? "yes" : "no")
                  << " turn=" << (turn_set ? "yes" : "no")
                  << " policy=" << config.webrtc_ice_transport_policy
                  << " policySet=" << (ice_policy_set ? "yes" : "no") << "\n";
    }
}

GstWebRTCSessionDescription* BuildSessionDescriptionWithoutRtcpFeedback(
    const GstWebRTCSessionDescription* description) {
    if (description == nullptr || description->sdp == nullptr) {
        return nullptr;
    }

    gchar* original_text = gst_sdp_message_as_text(description->sdp);
    if (original_text == nullptr) {
        return nullptr;
    }

    const std::unique_ptr<gchar, decltype(&g_free)> text_owner(original_text, &g_free);
    const std::string sanitized_text = StripRtcpFeedbackLines(original_text);

    GstSDPMessage* sanitized_sdp = nullptr;
    if (gst_sdp_message_new(&sanitized_sdp) != GST_SDP_OK) {
        return nullptr;
    }
    if (gst_sdp_message_parse_buffer(reinterpret_cast<const guint8*>(sanitized_text.data()),
                                     sanitized_text.size(),
                                     sanitized_sdp) != GST_SDP_OK) {
        gst_sdp_message_free(sanitized_sdp);
        return nullptr;
    }

    return gst_webrtc_session_description_new(description->type, sanitized_sdp);
}

RtcpWorkaroundStats ApplyRtcpWorkarounds(GstElement* root, GstElement* pipeline) {
    return RtcpWorkaroundStats{
        ConfigureRtcpFeedbackRetentionForElementTree(root),
        AttachRtcpTimestampProbesForElementTree(root, pipeline),
    };
}

void OnDeepElementAdded(GstBin* /*bin*/, GstBin* /*sub_bin*/, GstElement* element, gpointer user_data) {
    auto* pipeline = static_cast<GstElement*>(user_data);
    ApplyRtcpWorkarounds(element, pipeline);
}

}  // namespace ingress::webrtc_gst
#endif
