// 파일 용도: 분석 프레임의 밀집 행과 GStreamer 비디오 평면의 실제 간격을 변환한다.
#pragma once
#include "analysis/analysis_types.h"
#include <gst/video/video.h>
#include <array>
#include <cstring>
#include <limits>

namespace analysis {

struct PackedVideoLayout {
    struct Plane { std::size_t row{}, rows{}; };
    std::array<Plane, 3> planes{};
    unsigned count{};
    std::size_t bytes{};
};

inline PackedVideoLayout PackedLayout(const GstVideoInfo& info) {
    PackedVideoLayout layout;
    if (info.width <= 0 || info.height <= 0) return {};
    const std::size_t w = info.width, h = info.height;
    switch (GST_VIDEO_INFO_FORMAT(&info)) {
        case GST_VIDEO_FORMAT_RGB:
        case GST_VIDEO_FORMAT_BGR:
            if (w > static_cast<std::size_t>(G_MAXINT) / 3) return {};
            layout.planes[0] = {w * 3, h}; layout.count = 1; break;
        case GST_VIDEO_FORMAT_GRAY8:
            layout.planes[0] = {w, h}; layout.count = 1; break;
        case GST_VIDEO_FORMAT_I420:
            layout.planes[0] = {w, h};
            layout.planes[1] = layout.planes[2] = {(w + 1) / 2, (h + 1) / 2};
            layout.count = 3; break;
        default: return {};
    }
    for (unsigned i = 0; i < layout.count; ++i) {
        const auto p = layout.planes[i];
        if (p.rows > (std::numeric_limits<std::size_t>::max() - layout.bytes) / p.row) return {};
        layout.bytes += p.row * p.rows;
    }
    return layout;
}

inline GstBuffer* MakePackedVideoBuffer(const GstVideoInfo& info, const unsigned char* input,
                                        std::size_t size) {
    const auto layout = PackedLayout(info);
    if (!input || !layout.bytes || size != layout.bytes || info.size < size) return nullptr;
    for (unsigned i = 0; i < layout.count; ++i) {
        const auto p = layout.planes[i];
        if (info.stride[i] <= 0 || std::size_t(info.stride[i]) < p.row ||
            info.offset[i] > info.size || info.size - info.offset[i] < p.row ||
            p.rows - 1 > (info.size - info.offset[i] - p.row) / info.stride[i]) return nullptr;
    }
    GstBuffer* buffer = gst_buffer_new_allocate(nullptr, info.size, nullptr);
    GstMapInfo map{};
    if (!buffer || !gst_buffer_map(buffer, &map, GST_MAP_WRITE)) {
        if (buffer) gst_buffer_unref(buffer);
        return nullptr;
    }
    if (size != info.size) std::memset(map.data, 0, map.size);
    for (unsigned i = 0; i < layout.count; ++i) {
        const auto p = layout.planes[i];
        auto* plane = map.data + info.offset[i];
        if (p.row == std::size_t(info.stride[i])) std::memcpy(plane, input, p.row * p.rows);
        else for (std::size_t y = 0; y < p.rows; ++y)
            std::memcpy(plane + y * info.stride[i], input + y * p.row, p.row);
        input += p.row * p.rows;
    }
    gst_buffer_unmap(buffer, &map);
    return buffer;
}

// GstVideoFrame은 협상된 기본 배치와 buffer별 VideoMeta를 모두 반영한다.
inline bool CopyPackedVideoSample(GstSample* sample, RawVideoFrame& output) {
    GstVideoInfo info{};
    if (!gst_video_info_from_caps(&info, gst_sample_get_caps(sample))) return false;
    const auto layout = PackedLayout(info);
    GstVideoFrame frame{};
    if (!layout.bytes || !gst_video_frame_map(&frame, &info, gst_sample_get_buffer(sample), GST_MAP_READ))
        return false;
    struct Unmap { GstVideoFrame* frame; ~Unmap() { gst_video_frame_unmap(frame); } } guard{&frame};
    for (unsigned i = 0; i < layout.count; ++i) {
        const auto stride = GST_VIDEO_FRAME_PLANE_STRIDE(&frame, i);
        const auto plane = reinterpret_cast<std::uintptr_t>(GST_VIDEO_FRAME_PLANE_DATA(&frame, i));
        const auto p = layout.planes[i];
        const std::uint64_t step = stride < 0 ? -std::int64_t(stride) : stride;
        if (!plane || step < p.row) return false;
        const auto distance = (p.rows - 1) * step;
        if (stride < 0 && distance > plane) return false;
        const auto first = stride < 0 ? plane - distance : plane;
        bool mapped = false;
        for (const auto& m : frame.map) {
            const auto begin = reinterpret_cast<std::uintptr_t>(m.data);
            if (!begin || first < begin || first - begin > m.size) continue;
            const auto remaining = m.size - (first - begin);
            if (remaining >= p.row && distance <= remaining - p.row) mapped = true;
        }
        if (!mapped) return false;
    }
    output.data.resize(layout.bytes);
    auto* dest = output.data.data();
    for (unsigned i = 0; i < layout.count; ++i) {
        const auto p = layout.planes[i];
        const auto* plane = static_cast<const unsigned char*>(GST_VIDEO_FRAME_PLANE_DATA(&frame, i));
        const std::ptrdiff_t stride = GST_VIDEO_FRAME_PLANE_STRIDE(&frame, i);
        if (stride == static_cast<std::ptrdiff_t>(p.row)) std::memcpy(dest, plane, p.row * p.rows);
        else for (std::size_t y = 0; y < p.rows; ++y)
            std::memcpy(dest + y * p.row, plane + static_cast<std::ptrdiff_t>(y) * stride, p.row);
        dest += p.row * p.rows;
    }
    return true;
}

}  // namespace analysis
