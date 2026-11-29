// 파일 용도: 녹화 입력과 GStreamer의 마지막 버퍼 참조가 같은 패킷 저장소를 소유하도록 한다.
#pragma once

#include "core/media_packet_contract.h"
#include <gst/gst.h>
#include "media/gstreamer_packet_payload.h"
#include <memory>
#include <new>

namespace recording::detail {
inline GstBuffer* NewRecordingGstBuffer(const media::Packet& packet,
                                       const std::shared_ptr<const media::Packet>& owner) {
    const auto& payload = packet.payload;
    if (payload.empty()) return nullptr;
    if (owner && owner.get() != &packet) return nullptr;
    if (payload.shared_owner()) return media::NewSharedPacketBuffer(payload);
    if (owner) {
        // 콜백의 owner와 SDK의 owner를 분리한다. GstMemory의 마지막 뷰가 닫힐 때까지
        // 원래 Packet allocator와 예약이 같이 살아 있고 관찰자는 같은 원본을 계속 읽는다.
        using Owner = std::shared_ptr<const media::Packet>;
        auto* retained = new (std::nothrow) Owner(owner);
        if (!retained) return nullptr;
        GBytes* bytes = g_bytes_new_with_free_func(payload.data(), payload.size(),
            [](gpointer value) { delete static_cast<Owner*>(value); }, retained);
        GstBuffer* buffer = gst_buffer_new_wrapped_bytes(bytes);
        g_bytes_unref(bytes);
        return buffer;
    }

    GstBuffer* buffer = gst_buffer_new_allocate(nullptr, payload.size(), nullptr);
    if (buffer && gst_buffer_fill(buffer, 0, payload.data(), payload.size()) != payload.size()) {
        gst_buffer_unref(buffer);
        return nullptr;
    }
    return buffer;
}
} // namespace recording::detail
