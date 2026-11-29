#pragma once
#include <gst/gst.h>
#include <cstring>
#include <memory>
#include <stdexcept>
#include <vector>
// 파일 용도: ICE 전송을 닫기 전에 GStreamer 수신 작업을 중단한다.
namespace ingress::detail {
// set_state의 수락과 실제 종료를 구분한다. SDK가 마지막으로 보고한 상태까지 확인한다.
inline bool SettleElementState(GstElement* element, GstState target, GstClockTime timeout) noexcept {
    if (gst_element_set_state(element, target) == GST_STATE_CHANGE_FAILURE) return false;
    GstState current = GST_STATE_VOID_PENDING;
    GstState pending = GST_STATE_VOID_PENDING;
    const auto settled = gst_element_get_state(element, &current, &pending, timeout);
    return settled == GST_STATE_CHANGE_SUCCESS && current == target && pending == GST_STATE_VOID_PENDING;
}

inline bool PreparePeerShutdown(GstElement* pipeline) noexcept {
    GstState current = GST_STATE_VOID_PENDING;
    GstState pending = GST_STATE_VOID_PENDING;
    const auto observed = gst_element_get_state(pipeline, &current, &pending, 0);
    // 이전 상태 변경의 결과와 새 READY 요청의 완료 여부를 각각 확인한다.
    if (observed == GST_STATE_CHANGE_SUCCESS && pending == GST_STATE_VOID_PENDING &&
        (current == GST_STATE_NULL || current == GST_STATE_READY)) return true;
    return SettleElementState(pipeline, GST_STATE_READY, 5 * GST_SECOND);
}

// 부모가 READY가 된 뒤에도 TransportReceiveBin은 nicesrc를 PLAYING으로 잠근다.
// ICE가 소켓을 닫기 전에 수신 작업을 중단한다. 먼저 참조를 모아
// 상태 변경과 대기를 bin 반복자의 객체 잠금 밖에서 수행한다.
inline bool StopIceReceiveTasks(GstElement* rtc) noexcept {
    if (!rtc || !GST_IS_BIN(rtc)) return false;
    using Source = std::unique_ptr<GstElement, decltype(&gst_object_unref)>;
    std::vector<Source> sources;
    auto* iterator = gst_bin_iterate_recurse(GST_BIN(rtc));
    if (!iterator) return false;
    GValue value = G_VALUE_INIT;
    GstIteratorResult result;
    while ((result = gst_iterator_next(iterator, &value)) == GST_ITERATOR_OK) {
        auto* element = GST_ELEMENT(g_value_get_object(&value));
        auto* factory = gst_element_get_factory(element);
        if (factory && std::strcmp(gst_plugin_feature_get_name(GST_PLUGIN_FEATURE(factory)), "nicesrc") == 0) {
            // 슬롯을 먼저 확보한다. 실패해도 현재 GValue와 iterator는 아래 공통 경로에서 반환한다.
            try {
                sources.emplace_back(nullptr, &gst_object_unref);
            } catch (const std::exception&) {
                result = GST_ITERATOR_ERROR;
                break;
            }
            sources.back().reset(GST_ELEMENT(gst_object_ref(element)));
        }
        g_value_reset(&value);
    }
    if (G_VALUE_TYPE(&value)) g_value_unset(&value);
    gst_iterator_free(iterator);
    bool complete = result == GST_ITERATOR_DONE;
    const auto deadline = gst_util_get_timestamp() + 5 * GST_SECOND;
    for (const auto& owner : sources) {
        GstElement* source = owner.get();
        const auto now = gst_util_get_timestamp();
        const bool stopped = SettleElementState(source, GST_STATE_NULL, now < deadline ? deadline - now : 0);
        if (!stopped) complete = false;
    }
    return complete;
}
}
