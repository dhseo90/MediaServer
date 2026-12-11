// 파일 용도: JPEG 검사 중 실제 패드 버퍼와 협상된 평면 배치를 읽기 전용으로 보존한다.
#pragma once

#include <gst/video/video.h>
#include <filesystem>
#include <fstream>
#include <string>
#include <utility>

namespace jpeg_layout_test {

class Observation {
public:
    explicit Observation(std::filesystem::path path) : path_(std::move(path)) {
        gst_init(nullptr, nullptr);
        gpointer klass = g_type_class_ref(GST_TYPE_BIN);
        signal_ = g_signal_lookup("element-added", GST_TYPE_BIN);
        hook_ = g_signal_add_emission_hook(signal_, 0, Attach, this, nullptr);
        g_type_class_unref(klass);
    }

    ~Observation() { if (hook_) g_signal_remove_emission_hook(signal_, hook_); }
    Observation(const Observation&) = delete;
    Observation& operator=(const Observation&) = delete;

private:
    static gboolean Attach(GSignalInvocationHint*, guint count, const GValue* values,
                           gpointer opaque) {
        if (count < 2) return TRUE;
        auto* element = GST_ELEMENT(g_value_get_object(&values[1]));
        auto* factory = gst_element_get_factory(element);
        if (!factory) return TRUE;
        const std::string name = gst_plugin_feature_get_name(GST_PLUGIN_FEATURE(factory));
        const bool decoder = gst_element_factory_list_is_type(factory, GST_ELEMENT_FACTORY_TYPE_DECODER);
        if (name != "appsrc" && name != "jpegenc" && !decoder && name != "appsink")
            return TRUE;
        auto* pad = gst_element_get_static_pad(element, name == "appsrc" || decoder ? "src" : "sink");
        if (!pad) return TRUE;
        auto* file = new std::filesystem::path(static_cast<Observation*>(opaque)->path_ / name);
        gst_pad_add_probe(pad, GST_PAD_PROBE_TYPE_BUFFER, Observe, file,
                          [](gpointer p) { delete static_cast<std::filesystem::path*>(p); });
        gst_object_unref(pad);
        return TRUE;
    }

    static GstPadProbeReturn Observe(GstPad* pad, GstPadProbeInfo* probe, gpointer opaque) {
        GstBuffer* buffer = GST_PAD_PROBE_INFO_BUFFER(probe);
        GstCaps* caps = gst_pad_get_current_caps(pad);
        if (!caps || !buffer) {
            if (caps) gst_caps_unref(caps);
            return GST_PAD_PROBE_OK;
        }
        const bool raw = gst_structure_has_name(gst_caps_get_structure(caps, 0), "video/x-raw");
        const std::string file = static_cast<std::filesystem::path*>(opaque)->string() +
                                 (raw ? "-raw" : "-encoded");
        std::ofstream report(file + ".txt");
        char* text = gst_caps_to_string(caps);
        report << text << "\nbytes " << gst_buffer_get_size(buffer) << "\n";
        g_free(text);
        GstVideoInfo info{};
        GstVideoFrame frame{};
        if (raw && gst_video_info_from_caps(&info, caps) &&
            gst_video_frame_map(&frame, &info, buffer, GST_MAP_READ)) {
            report << "meta " << (gst_buffer_get_video_meta(buffer) != nullptr) << "\n";
            for (guint i = 0; i < GST_VIDEO_FRAME_N_PLANES(&frame); ++i)
                report << "plane " << i << " " << GST_VIDEO_FRAME_PLANE_OFFSET(&frame, i)
                       << " " << GST_VIDEO_FRAME_PLANE_STRIDE(&frame, i) << "\n";
            gst_video_frame_unmap(&frame);
            GstMapInfo map{};
            if (gst_buffer_map(buffer, &map, GST_MAP_READ)) {
                std::ofstream(file + ".bin", std::ios::binary).write(
                    reinterpret_cast<const char*>(map.data), map.size);
                gst_buffer_unmap(buffer, &map);
            }
        }
        gst_caps_unref(caps);
        return GST_PAD_PROBE_OK;
    }

    std::filesystem::path path_;
    guint signal_{};
    gulong hook_{};
};
}  // namespace jpeg_layout_test
