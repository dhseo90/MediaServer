// 파일 용도: 각 실제 제품 translation unit의 비공개 GstSample→Packet 진입 함수를 직접 실행한다.
// SDK 및 payload allocation은 실제 메모리를 사용하며 product 함수의 대체 구현이 없다.
#if PACKET_TEST_WHIP
#include "../../src/ingress/webrtc_source_session.cpp"
#else
#include "../../src/core/source_factory.cpp"
#endif
#include <atomic>
#include <cstdlib>
#include <cstdio>
#include <new>
#include <stdexcept>

namespace allocation_probe {
core::PacketByteBudget* budget = nullptr;
bool fail = false, before = true, atFree = true;
unsigned calls = 0, live = 0;
}
void* operator new(std::size_t n, std::align_val_t alignment) {
    if (allocation_probe::budget) {
        ++allocation_probe::calls;
        allocation_probe::before &= allocation_probe::budget->Inspect().reserved == 32;
        if (allocation_probe::fail) throw std::bad_alloc();
    }
    void* p = nullptr;
    if (posix_memalign(&p, static_cast<std::size_t>(alignment), n ? n : 1)) throw std::bad_alloc();
    ++allocation_probe::live; return p;
}
void operator delete(void* p, std::align_val_t) noexcept {
    if (allocation_probe::budget) allocation_probe::atFree &= allocation_probe::budget->Inspect().committed == 32;
    std::free(p); --allocation_probe::live;
}
void need(bool ok, const char* reason) { if (!ok) throw std::runtime_error(reason); }
int main(int argc, char** argv) {
    try {
        need(argc == 2, "case required"); const std::string mode = argv[1];
        need(mode == "normal" || mode == "over" || mode == "oom" || mode == "disabled", "unknown case");
        gst_init(nullptr, nullptr);
        core::PacketByteBudget budget(mode == "over" ? 31 : 32, 17);
        media::PacketAllocation allocation;
        if (mode != "disabled") allocation.payload = media::PacketAllocator<unsigned char>(budget);
        std::atomic<unsigned> gone{0};
        auto weak = +[](gpointer value, GstMiniObject*) { ++*static_cast<std::atomic<unsigned>*>(value); };
        GstBuffer* buffer = gst_buffer_new_allocate(nullptr, 32, nullptr); need(buffer, "SDK buffer allocation");
        const unsigned char data[32] = {0, 0, 0, 1, 0x65, 0x88, 0x42};
        need(gst_buffer_fill(buffer, 0, data, sizeof(data)) == 32, "SDK fill");
        GST_BUFFER_PTS(buffer) = 111; GST_BUFFER_DTS(buffer) = 100;
        gst_mini_object_weak_ref(GST_MINI_OBJECT(buffer), weak, &gone);
        gst_mini_object_weak_ref(GST_MINI_OBJECT(gst_buffer_peek_memory(buffer, 0)), weak, &gone);
        GstSample* raw = gst_sample_new(buffer, nullptr, nullptr, nullptr); need(raw, "sample allocation");
        gst_mini_object_weak_ref(GST_MINI_OBJECT(raw), weak, &gone); gst_buffer_unref(buffer);
        std::unique_ptr<GstSample, decltype(&gst_sample_unref)> sample(raw, gst_sample_unref);
        media::TrackInfo track; track.track_id = "video"; track.kind = media::MediaKind::Video; track.codec = media::CodecId::H264;
        allocation_probe::budget = mode == "disabled" ? nullptr : &budget;
        allocation_probe::fail = mode == "oom";
        bool rejected = false;
        try {
#if PACKET_TEST_WHIP
            auto packet = ingress::BuildSampleFromGst(sample.get(), track, allocation);
#else
            auto packet = BuildSampleFromGst(sample.get(), track, allocation);
#endif
            need(mode == "normal" || mode == "disabled", "expected failure absent");
            need(packet.payload.size() == 32 && packet.payload.capacity() == 32 && packet.pts == 111 && packet.dts == 100 && packet.is_key_frame, "actual builder payload/metadata contract");
            need(std::equal(packet.payload.begin(), packet.payload.end(), data), "actual builder byte mismatch");
            need(budget.Inspect().used == (mode == "disabled" ? 0 : 32), "capacity accounting mismatch");
            const auto shared = packet.payload.shared_owner();
            need(bool(shared), "built input must retain one immutable AU");
            auto replay = packet.payload;
            need(replay.shared_owner() == shared && replay.data() == packet.payload.data(),
                 "GOP snapshot must share the admitted backing");
            GstBuffer* downstream = media::NewSharedPacketBuffer(replay);
            need(downstream && gst_buffer_n_memory(downstream) == 1, "shared SDK envelope");
            GstMapInfo view{};
            need(gst_buffer_map(downstream, &view, GST_MAP_READ), "SDK read mapping");
            need(view.data == shared->data() && view.size == 32 &&
                 view.maxsize >= 32 + media::PacketPayload::decoder_padding &&
                 std::all_of(view.data + 32, view.data + 32 + media::PacketPayload::decoder_padding,
                             [](unsigned char byte) { return byte == 0; }), "decoder tail and address");
            gst_buffer_unmap(downstream, &view);
            gst_buffer_unref(downstream);
        } catch (const core::PacketAdmissionError& e) { rejected = mode == "over" && e.status() == core::PacketAdmissionStatus::CapExceeded; }
        catch (const std::bad_alloc&) { rejected = mode == "oom"; }
        allocation_probe::budget = nullptr;
        need(rejected == (mode == "over" || mode == "oom"), "wrong failure result");
        need(allocation_probe::before && allocation_probe::atFree && allocation_probe::live == 0, "reservation/allocation/free order");
        need(allocation_probe::calls == ((mode == "normal" || mode == "oom") ? 1u : 0u), "unexpected allocator call count");
        sample.reset(); need(gone == 3, "GstSample/GstBuffer/GstMemory owner or map leak");
        need(budget.Close().drained(), "final budget residual");
        std::printf("PASS %s builder=%s sdkOwners=3 reservationBeforeAllocation=1\n", mode.c_str(), PACKET_TEST_WHIP ? "WHIP" : "SourceFactory");
        return 0;
    } catch (const std::exception& e) { allocation_probe::budget = nullptr; std::fprintf(stderr, "FAIL %s\n", e.what()); return 1; }
}
