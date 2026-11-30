// 파일 용도: GstBuffer의 메모리 조각을 합치지 않고 Packet의 기존 할당자로 바이트 순서를 보존한다.
#pragma once
#include "media_types.h"
#include <gst/gst.h>
#include <memory>

namespace media {
inline bool CopyGstreamerPacketPayload(GstBuffer* buffer, PacketPayload& result) {
    const auto count = gst_buffer_n_memory(buffer);
    const auto bytes = gst_buffer_get_size(buffer);
    return result.Publish(bytes, [&](unsigned char* destination) {
        std::size_t copied = 0;
        for (guint index = 0; index < count; ++index) {
            auto* memory = gst_buffer_peek_memory(buffer, index);
            if (!memory) return false;
            const auto expected = gst_memory_get_sizes(memory, nullptr, nullptr);
            if (expected > bytes - copied) return false;
            GstMapInfo map{};
            if (!gst_memory_map(memory, &map, GST_MAP_READ)) return false;
            const bool valid = map.size == expected && (!expected || map.data);
            if (valid && expected) std::memcpy(destination + copied, map.data, expected);
            gst_memory_unmap(memory, &map);
            if (!valid) return false;
            copied += expected;
        }
        return copied == bytes;
    });
}

// SDK는 서로 다른 시각/플래그를 쓰는 별도 GstBuffer envelope를 받는다.
// 읽기 전용 메모리의 마지막 참조가 해제될 때 AU 예약을 반환한다.
inline GstBuffer* NewSharedPacketBuffer(const PacketPayload& payload) noexcept {
    if (!payload.shared_owner()) return nullptr;
    using Owner = PacketPayload::Owner;
    PacketAllocator<Owner> allocator;
    Owner* retained = nullptr;
    try { retained = allocator.allocate(1); } catch (const std::bad_alloc&) { return nullptr; }
    ::new (retained) Owner(payload.shared_owner());
    auto release = +[](gpointer raw) {
        auto* owner = static_cast<Owner*>(raw);
        owner->~Owner();
        PacketAllocator<Owner>{}.deallocate(owner, 1);
    };
    GstBuffer* buffer = gst_buffer_new();
    if (!buffer) { release(retained); return nullptr; }
    GstMemory* memory = gst_memory_new_wrapped(
        static_cast<GstMemoryFlags>(GST_MEMORY_FLAG_READONLY | GST_MEMORY_FLAG_ZERO_PADDED),
        const_cast<unsigned char*>(payload.data()), payload.size() + PacketPayload::decoder_padding,
        0, payload.size(), retained, release);
    if (!memory) { release(retained); gst_buffer_unref(buffer); return nullptr; }
    gst_buffer_append_memory(buffer, memory);
    return buffer;
}
} // namespace media
