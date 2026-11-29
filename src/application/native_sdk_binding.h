// 파일 용도: 포트와 자원 Owner 생성 전에 실제 미디어 SDK·factory와 공통 예산의 소유자를 확인한다.
#pragma once
#include <cstdlib>
#include <dlfcn.h>
#include <filesystem>
#include <memory>
#include <utility>
#include <gst/gst.h>
#include <ms_native_memory.h>
#include <onnxruntime_c_api.h>
extern "C" const void* gst_ms_memory_domain_v1();
extern "C" const void* av_ms_memory_domain_v1();
extern "C" unsigned avutil_version();

namespace {
namespace sdk_fs = std::filesystem;

inline bool NativePluginBound(const char* name, const char* marker,
                              const char* descriptor, const void* expected) {
    const std::unique_ptr<GstPlugin, decltype(&gst_object_unref)> plugin(gst_plugin_load_by_name(name), gst_object_unref);
    if (!plugin) return false;
    const char* file = gst_plugin_get_filename(plugin.get());
    void* module = ms_native_sdk_file_v1(file) ? dlopen(file, RTLD_NOW | RTLD_LOCAL) : nullptr;
    std::unique_ptr<void, decltype(&dlclose)> loaded(module, dlclose);
    bool matches = false;
    if (module) {
        using Identity = const void* (*)();
        auto identity = reinterpret_cast<Identity>(dlsym(module, marker));
        Dl_info origin{};
        std::error_code error;
        matches = identity && dladdr(reinterpret_cast<const void*>(identity), &origin) &&
                  origin.dli_fname && sdk_fs::equivalent(file, origin.dli_fname, error) && !error &&
                  ms_native_same_module_v1(reinterpret_cast<const void*>(identity), dlsym(module, descriptor)) &&
                  identity() == expected;
    }
    return matches;
}

inline bool NativeSdkBound() try {
    Dl_info origin{};
    if (!dladdr(reinterpret_cast<const void*>(ms_native_domain_v1), &origin) || !origin.dli_fname) return false;
    std::error_code error;
    auto abi = sdk_fs::canonical(origin.dli_fname, error);
    if (error) return false;
    const auto root = sdk_fs::canonical(abi.parent_path() / MEDIA_SERVER_SDK_PARENT, error);
    if (error || root == root.root_path()) return false;
    const char* requested = std::getenv("MEDIA_SERVER_NATIVE_MEMORY_PREFIX");
    if (requested && *requested && (!sdk_fs::equivalent(root, requested, error) || error)) return false;
    const void* expected = ms_native_domain_v1();
    if (!expected || !ms_native_same_module_v1(reinterpret_cast<const void*>(OrtGetApiBase),
                                               reinterpret_cast<const void*>(OrtMediaServerMemoryDomainV1)) ||
        !ms_native_same_module_v1(reinterpret_cast<const void*>(gst_allocator_alloc),
                                  reinterpret_cast<const void*>(gst_ms_memory_domain_v1)) ||
        !ms_native_same_module_v1(reinterpret_cast<const void*>(avutil_version),
                                  reinterpret_cast<const void*>(av_ms_memory_domain_v1)) ||
        OrtMediaServerMemoryDomainV1() != expected || gst_ms_memory_domain_v1() != expected ||
        av_ms_memory_domain_v1() != expected ||
        !ms_native_sdk_symbol_v1(reinterpret_cast<const void*>(OrtGetApiBase)) ||
        !ms_native_sdk_symbol_v1(reinterpret_cast<const void*>(gst_allocator_alloc)) ||
        !ms_native_sdk_symbol_v1(reinterpret_cast<const void*>(avutil_version)) ||
        !gst_init_check(nullptr, nullptr, nullptr)) return false;

    std::unique_ptr<GList, decltype(&gst_plugin_list_free)> plugins(
        gst_registry_get_plugin_list(gst_registry_get()), gst_plugin_list_free);
    bool registry_bound = true;
    for (GList* it = plugins.get(); it; it = it->next) {
        const char* file = gst_plugin_get_filename(GST_PLUGIN(it->data));
        if (file && !ms_native_sdk_file_v1(file)) { registry_bound = false; break; }
    }
    if (!registry_bound || !NativePluginBound("nice", "gst_nice_ms_memory_domain_v1",
                                               "gst_plugin_nice_get_desc", expected) ||
        !NativePluginBound("webrtc", "gst_webrtc_ms_memory_domain_v1",
                           "gst_plugin_webrtc_get_desc", expected) ||
        !NativePluginBound("webrtchttp", "gst_webrtchttp_ms_memory_domain_v1",
                           "gst_plugin_webrtchttp_get_desc", expected) ||
        !NativePluginBound("libav", "gst_libav_ms_memory_domain_v1",
                           "gst_plugin_libav_get_desc", expected)) return false;
    constexpr std::pair<const char*, const char*> factories[] = {
        {"nicesrc", "nice"}, {"nicesink", "nice"}, {"webrtcbin", "webrtc"},
        {"rtspsrc", "rtsp"}, {"whepsrc", "webrtchttp"},
        {"decodebin", "playback"}, {"avdec_h264", "libav"}, {"avdec_h265", "libav"},
    };
    for (const auto& item : factories) {
        GstElementFactory* factory = gst_element_factory_find(item.first);
        if (!factory) return false;
        GstPluginFeature* feature = gst_plugin_feature_load(GST_PLUGIN_FEATURE(factory));
        gst_object_unref(factory);
        if (!feature) return false;
        const bool correct = g_strcmp0(gst_plugin_feature_get_plugin_name(feature), item.second) == 0;
        gst_object_unref(feature);
        if (!correct) return false;
    }
    return true;
} catch (...) {
    return false;
}
}
