// 파일 용도: 수신 작업자와 실제 SDK 분기에 네트워크 없이 지연된 협상 이벤트와 첫 RTP를 보낸다.
// 오프라인 검사에서만 -fno-access-control로 같은 번역 단위의 패드·분기 상태를 확인한다.
#include <cassert>
#include "src/core/source_factory.cpp"

namespace {
struct Receiver {
    explicit Receiver(SourceSpec::Kind kind = SourceSpec::Kind::Whep) : worker({kind, ""}) {
        worker.pipeline_ = gst_pipeline_new(nullptr);
        worker.source_ = gst_bin_new(nullptr);
        assert(gst_bin_add(GST_BIN(worker.pipeline_), worker.source_));
        worker.ConnectPads();
        worker.running_ = true;
        assert(gst_element_set_state(worker.pipeline_, GST_STATE_PLAYING) != GST_STATE_CHANGE_FAILURE);
    }
    ~Receiver() { worker.Stop(); }
    RtspSourceWorker worker;
};

struct Track {
    GstPad *inner, *outer;
    Receiver& receiver;
    explicit Track(Receiver& r, const char* name, const char* current = nullptr,
                   const char* candidates = nullptr) : receiver(r) {
        auto& w = r.worker;
        auto* input = gst_element_factory_make(candidates ? "capsfilter" : "identity", nullptr);
        if (candidates) {
            auto* caps = gst_caps_from_string(candidates);
            g_object_set(input, "caps", caps, nullptr);
            gst_caps_unref(caps);
        }
        assert(gst_bin_add(GST_BIN(w.source_), input));
        assert(gst_element_sync_state_with_parent(input));
        inner = gst_element_get_static_pad(input, "src");
        outer = gst_ghost_pad_new(name, inner);
        assert(gst_pad_set_active(outer, TRUE));
        if (current) {
            gst_pad_push_event(inner, gst_event_new_stream_start(name));
            negotiate(current);
        }
        gst_object_ref(outer);
        assert(gst_element_add_pad(w.source_, outer));
        if (!current) gst_pad_push_event(inner, gst_event_new_stream_start(name));
    }
    ~Track() { gst_object_unref(inner); gst_object_unref(outer); }
    void negotiate(const char* text) {
        GstCaps* caps = gst_caps_from_string(text);
        assert(caps && gst_caps_is_fixed(caps));
        gst_pad_push_event(inner, gst_event_new_caps(caps));
        gst_caps_unref(caps);
    }
    void firstPacket() {
        GstSegment segment;
        gst_segment_init(&segment, GST_FORMAT_TIME);
        assert(gst_pad_push_event(inner, gst_event_new_segment(&segment)));
        auto* sink = gst_pad_get_peer(outer);
        assert(sink);
        unsigned received = 0;
        const auto probe = gst_pad_add_probe(sink, GST_PAD_PROBE_TYPE_BUFFER,
            [](GstPad*, GstPadProbeInfo*, gpointer data) {
                ++*static_cast<unsigned*>(data);
                return GST_PAD_PROBE_OK;
            }, &received, nullptr);
        const guint8 bytes[] = {0x80,0x80|117,0,1,0,0,0,0,0,0,0,1,0x65,0x88,0x84};
        auto* b = gst_buffer_new_allocate(nullptr, sizeof(bytes), nullptr);
        gst_buffer_fill(b, 0, bytes, sizeof(bytes));
        assert(gst_pad_push(inner, b) == GST_FLOW_OK && received == 1);
        gst_pad_remove_probe(sink, probe);
        gst_object_unref(sink);
    }
};
constexpr auto video = "application/x-rtp,media=video,encoding-name=H264,payload=117,clock-rate=90000";
constexpr auto audio = "application/x-rtp,media=audio,encoding-name=OPUS,payload=109,clock-rate=48000";
}

int main() {
    gst_init(nullptr, nullptr);
    {
        Receiver r;
        Track t(r, "src_0", nullptr,
                "application/x-rtp,media=audio,encoding-name=OPUS;application/x-rtp,media=video,encoding-name=H264");
        GstCaps* choices = gst_pad_query_caps(t.outer, nullptr);
        assert(choices && gst_caps_get_size(choices) == 2);
        gst_caps_unref(choices);
        assert(r.worker.branches_.empty());
        t.negotiate(video);
        assert(r.worker.branches_.size() == 1 && r.worker.branches_.front()->track.codec == CodecId::H264);
        t.firstPacket();
        r.worker.HandlePadAdded(t.outer);
        assert(r.worker.branches_.size() == 1);
        assert(gst_element_remove_pad(r.worker.source_, t.outer));
        assert(!r.worker.running_ && !r.worker.source_error_.empty());
    }
    for (bool audioFirst : {true,false}) {
        Receiver r;
        Track first(r, "src_0", audioFirst ? audio : video);
        Track second(r, "src_1");
        second.negotiate(audioFirst ? video : audio);
        assert(r.worker.branches_.size() == 2);
        assert(r.worker.branches_[audioFirst ? 0 : 1]->track.codec == CodecId::Opus);
        assert(r.worker.branches_[audioFirst ? 1 : 0]->track.codec == CodecId::H264);
    }
    for (const auto& [name, codec] : {std::pair{"VP8",CodecId::VP8}, {"H265",CodecId::H265}}) {
        Receiver r;
        Track t(r, "video_0");
        t.negotiate(("application/x-rtp,media=video,encoding-name=" + std::string(name) +
                     ",payload=121,clock-rate=90000").c_str());
        assert(r.worker.branches_.size() == 1 && r.worker.branches_[0]->track.codec == codec);
    }
    for (auto bad : {"application/x-rtp,media=video,encoding-name=VP9,payload=108,clock-rate=90000",
                     "application/x-rtp,media=audio,encoding-name=H264,payload=117,clock-rate=90000",
                     "application/x-rtp,media=video,encoding-name=H264,payload=128,clock-rate=90000"}) {
        Receiver r;
        Track t(r, "src_0");
        t.negotiate(bad);
        assert(!r.worker.running_ && !r.worker.source_error_.empty() && !gst_pad_is_linked(t.outer));
    }
    for (auto bad : {"application/x-rtp,media=(string)\"\",encoding-name=H264,payload=117,clock-rate=90000",
                     "application/x-rtp,media=video,encoding-name=(string)\"\",payload=117,clock-rate=90000"}) {
        Receiver r;
        Track sound(r, "src_0", audio);
        Track invalid(r, "src_1");
        invalid.negotiate(bad);
        assert(!r.worker.running_ && !r.worker.source_error_.empty() && !gst_pad_is_linked(invalid.outer));
    }
    {
        Receiver r;
        Track one(r,"src_0",video), two(r,"src_1",video);
        assert(!r.worker.running_ && r.worker.branches_.size() == 1 && !gst_pad_is_linked(two.outer));
    }
    {
        Receiver r;
        Track late(r, "src_0");
        assert(gst_element_remove_pad(r.worker.source_, late.outer));
        late.negotiate(video);
        assert(r.worker.branches_.empty());
        Track retry(r, "src_1");
        std::thread stop([&]{ r.worker.Stop(); });
        retry.negotiate(video);
        stop.join();
        assert(!r.worker.running_ && r.worker.branches_.empty() && !r.worker.pipeline_);
    }
    {
        Receiver r(SourceSpec::Kind::Rtsp);
        Track t(r, "recv_rtp_src_0", video);
        assert(r.worker.branches_.size() == 1 && r.worker.branches_[0]->track.codec == CodecId::H264);
        t.firstPacket();
    }
    // 실제 버스에서 샘플 이후의 정상 종료와 협상 중인 연결 손실을 구분한다.
    for (auto kind : {SourceSpec::Kind::Rtsp, SourceSpec::Kind::Whep}) {
        Receiver r(kind);
        Track t(r, "src_0", video);
        auto stream = std::make_shared<core::SharedStream>(SourceSpec{kind, ""});
        {
            std::lock_guard lock(r.worker.mu_);
            r.worker.ready_sample_count_ = 1;
        }
        auto* bus = gst_element_get_bus(r.worker.pipeline_);
        assert(gst_bus_post(bus, gst_message_new_eos(GST_OBJECT(r.worker.pipeline_))));
        gst_object_unref(bus);
        r.worker.BusLoop();
        assert(!r.worker.running_ && r.worker.source_error_.empty());
        std::string error;
        assert(r.worker.AwaitSamples(stream, &error) == (kind == SourceSpec::Kind::Rtsp));
        assert(stream->HasDescriptor() == (kind == SourceSpec::Kind::Rtsp));
    }
}
