// 파일 요약: SharedStream을 WebRTC peer로 송출하는 egress session을 선언한다.
// 동작 요약: offer/answer, ICE, state snapshot, session stop API를 제공한다.
// 동작 요약: HTTP signaling handler가 GStreamer WebRTC 구현을 제어하는 계약이다.
#pragma once

#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <deque>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

#include "core/egress_session.h"
#include "core/media_analysis_port.h"
#include "media_types.h"

#if MEDIA_SERVER_USE_GSTREAMER
struct _GstElement;
using GstElement = _GstElement;
struct _GstWebRTCRTPTransceiver;
using GstWebRTCRTPTransceiver = _GstWebRTCRTPTransceiver;
struct _GstWebRTCDataChannel;
using GstWebRTCDataChannel = _GstWebRTCDataChannel;
#endif

namespace ingress {

#if MEDIA_SERVER_USE_GSTREAMER
struct QuarantinedWebRtcCleanup;
#endif

struct WebRtcIceCandidate {
    std::uint32_t sdp_mline_index{0};
    std::string candidate;
};

struct WebRtcMetadataChannelConfig {
    bool enabled{false};
    std::string label{"va-metadata"};
    int interval_ms{500};
    std::size_t max_message_bytes{65536};
    std::size_t max_buffered_bytes{262144};
};

struct WebRtcMetadataChannelStats {
    std::string session_id;
    bool enabled{false};
    bool open{false};
    std::string label{"va-metadata"};
    int interval_ms{500};
    std::size_t max_message_bytes{65536};
    std::size_t max_buffered_bytes{262144};
    std::uint64_t sent_count{0};
    std::uint64_t dropped_count{0};
    std::uint64_t skipped_count{0};
    std::uint64_t interval_skipped_count{0};
    std::uint64_t oversized_drop_count{0};
    std::uint64_t buffered_drop_count{0};
    std::uint64_t send_failure_count{0};
    std::uint64_t last_buffered_amount{0};
    std::uint64_t max_buffered_amount{0};
    std::uint64_t last_message_bytes{0};
    std::uint64_t max_message_bytes_observed{0};
};

class WebRtcEgressSession final : public core::EgressSession,
                                  public std::enable_shared_from_this<WebRtcEgressSession> {
public:
    explicit WebRtcEgressSession(media::PacketAllocation allocation = {});
    ~WebRtcEgressSession() override;

    bool Start(const std::string& session_id,
               const std::shared_ptr<core::SharedStream>& stream,
               std::string* error_message) override;
    void Stop() override;

    void HandleSample(const media::Packet& packet);
    void ReportOutputFailure(core::PacketAdmissionStatus reason);
    // HTTP가 subscriber를 등록하기 전에 실제 ingress 식별자를 결속한다.
    void BindAdmissionSubscriber(const std::string& id) { subscriber_id_ = id; }
    void SetPipelineAttachment(core::MediaPipelineAttachment attachment);
    void SetMetadataChannelConfig(WebRtcMetadataChannelConfig config);
    bool MetadataChannelReady() const;
    WebRtcMetadataChannelStats MetadataChannelStatsSnapshot() const;
    bool PublishAnalysisMetadata(const std::string& message);
    std::int64_t ResolveOverlaySourcePts(std::int64_t normalized_pts) const;

    bool CreateOffer(std::string* sdp_offer, std::string* error_message);
    bool CreateAnswer(std::string* sdp_answer, std::string* error_message);
    bool SetRemoteOffer(const std::string& sdp_offer, std::string* error_message);
    bool SetRemoteAnswer(const std::string& sdp_answer, std::string* error_message);
    void AddRemoteIceCandidate(std::uint32_t sdp_mline_index, const std::string& candidate);

    std::optional<std::string> local_offer() const;
    std::vector<WebRtcIceCandidate> TakePendingLocalIceCandidates();

#if MEDIA_SERVER_USE_GSTREAMER
    void HandleLocalIceCandidate(std::uint32_t sdp_mline_index, const std::string& candidate);
    void HandleOfferCreated(const std::string& sdp_offer, const std::string& error_message);
    void HandleIceConnectionStateChanged();
    void HandleMetadataChannelOpen();
    void HandleMetadataChannelClose();
    void HandleMetadataChannelError(const std::string& message);
    void TraceRtpOut(const char* kind, std::size_t bytes);
    void TracePadBuffer(const std::string& label, std::size_t bytes);
    void TraceSdpSummary(const char* label, const std::string& sdp_text) const;
    void TraceTransceivers(const char* label) const;
    void TraceTransceiver(const char* label, GstWebRTCRTPTransceiver* transceiver) const;
    void RecalculateLatency();
    std::uint64_t CallbackGeneration() const noexcept { return callback_generation_.load(); }
    bool TryBeginGStreamerCallback(std::uint64_t generation);
    void EndGStreamerCallback();
#endif

private:
    friend struct WebRtcShutdownProbe;  // 실제 Stop에 격리 fixture의 SDK owner를 연결한다.
    struct TimestampMapping {
        std::int64_t normalized_pts{0};
        std::int64_t source_pts{0};
    };

    // WebRTC negotiation/transport 준비 전 들어온 패킷을 보관하고 RTP timeline에 맞게 재정렬한다.
    void QueuePendingPacket(const media::Packet& packet);
#if MEDIA_SERVER_USE_GSTREAMER
    bool ConfigureAppSrcCaps(const media::StreamDescriptor& descriptor, std::string* error_message);
    bool EnsureTransportPadsLinked(bool answerer_mode, std::string* error_message);
    void ConfigureRtcpFeedbackRetention();
    media::Packet NormalizeTimestamps(const media::Packet& packet);
    media::Packet NormalizeReplayVideoKeyframe(const media::Packet& packet);
    void DropPendingVideoThroughKeyframe(const media::Packet& keyframe);
    void ApplyNegotiatedPayloadTypes(const std::string& sdp_text);
    void MarkNegotiationReady(const char* reason);
    void StartMediaOutputIfReady(const char* reason);
    void ReplayCachedVideoKeyframe();
    void FlushPendingPackets();
    bool EnsureMetadataDataChannel();
#endif

    std::string session_id_;
    std::string subscriber_id_;
    std::string video_track_id_;
    std::string audio_track_id_;
    int remote_video_mline_index_{-1};
    int remote_audio_mline_index_{-1};
    int remote_video_payload_type_{-1};
    int remote_audio_payload_type_{-1};
    std::optional<std::int64_t> video_base_pts_;
    std::optional<std::int64_t> audio_base_pts_;
    std::optional<std::int64_t> last_video_pts_;
    std::optional<std::int64_t> last_video_dts_;
    std::int64_t last_video_frame_duration_ns_{0};
    std::deque<TimestampMapping> video_timestamp_mappings_;
    std::optional<std::int64_t> last_audio_pts_;
    std::int64_t last_audio_frame_duration_ns_{0};
    mutable std::mutex pending_mu_;
    media::PacketAllocation allocation_;
    media::PacketQueue pending_packets_;
    std::function<void(core::PacketAdmissionStatus)> report_consumer_failure_;
    std::atomic_bool admission_terminal_{false};
    std::optional<media::Packet> last_video_keyframe_;

    mutable std::mutex signal_mu_;
    std::condition_variable signal_cv_;
    std::optional<std::string> local_offer_;
    std::vector<WebRtcIceCandidate> pending_local_ice_candidates_;
    std::string negotiation_error_;
    std::mutex signaling_lifecycle_mu_;
    std::mutex callback_lifecycle_mu_;
    std::condition_variable callback_lifecycle_cv_;
    std::size_t active_gstreamer_callbacks_{0};
    std::atomic<std::uint64_t> callback_generation_{0};
    bool stopping_gstreamer_callbacks_{true};
    std::mutex media_resource_mu_;
    std::atomic_bool started_{false};
    std::atomic_bool negotiation_ready_{false};
    std::atomic_bool ice_connected_{false};
    std::atomic_bool media_output_ready_{false};
    core::MediaPipelineAttachment pipeline_attachment_;
    WebRtcMetadataChannelConfig metadata_channel_config_;
    mutable std::mutex metadata_mu_;
    std::int64_t last_metadata_sent_at_ms_{0};
    std::uint64_t metadata_messages_sent_{0};
    std::uint64_t metadata_messages_dropped_{0};
    std::uint64_t metadata_messages_skipped_{0};
    std::uint64_t metadata_interval_skipped_{0};
    std::uint64_t metadata_oversized_dropped_{0};
    std::uint64_t metadata_buffered_dropped_{0};
    std::uint64_t metadata_send_failures_{0};
    std::uint64_t metadata_last_buffered_amount_{0};
    std::uint64_t metadata_max_buffered_amount_{0};
    std::uint64_t metadata_last_message_bytes_{0};
    std::uint64_t metadata_max_message_bytes_observed_{0};
    bool metadata_channel_open_{false};

#if MEDIA_SERVER_USE_GSTREAMER
    std::unique_ptr<QuarantinedWebRtcCleanup> cleanup_reserve_;
    GstElement* pipeline_{nullptr};
    GstElement* video_appsrc_{nullptr};
    GstElement* audio_appsrc_{nullptr};
    GstElement* webrtcbin_{nullptr};
    GstWebRTCDataChannel* metadata_data_channel_{nullptr};
    unsigned long ice_candidate_handler_id_{0};
    unsigned long new_transceiver_handler_id_{0};
    unsigned long ice_state_handler_id_{0};
    unsigned long metadata_open_handler_id_{0};
    unsigned long metadata_close_handler_id_{0};
    unsigned long metadata_error_handler_id_{0};
    unsigned int bus_watch_id_{0};
    bool transport_pads_linked_{false};
    std::size_t traced_video_samples_{0};
    std::size_t traced_audio_samples_{0};
    std::size_t traced_video_rtp_{0};
    std::size_t traced_audio_rtp_{0};
    std::size_t traced_pad_buffers_{0};
    std::size_t traced_video_parse_src_{0};
    std::size_t traced_video_pay_sink_{0};
    std::size_t traced_video_pay_src_{0};
    std::size_t traced_video_rtp_src_{0};
    std::size_t traced_video_branch_buffers_{0};
    std::size_t traced_rtcp_retention_{0};
#endif
};

}  // namespace ingress
