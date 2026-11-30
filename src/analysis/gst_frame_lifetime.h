// 파일 요약: 분석용 Gst mapping과 확인 대기 중인 decoder pipeline의 실제 소유 수명을 관리한다.
#pragma once
#include <gst/gst.h>
#include <memory>
#include <mutex>
#include <new>
#include <utility>

namespace analysis::decoder_lifetime {

class SampleMapping {
public:
    explicit SampleMapping(GstBuffer* buffer) : buffer_(buffer) {
        if (!gst_buffer_map(buffer, &map_, GST_MAP_READ)) buffer_ = nullptr;
    }
    ~SampleMapping() { if (buffer_) gst_buffer_unmap(buffer_, &map_); }
    SampleMapping(const SampleMapping&) = delete;
    SampleMapping& operator=(const SampleMapping&) = delete;
    const GstMapInfo* get() const { return buffer_ ? &map_ : nullptr; }
private:
    GstBuffer* buffer_;
    GstMapInfo map_ = GST_MAP_INFO_INIT;
};

struct DecoderRetirement {
    GstElement* pipeline{};
    DecoderRetirement* next{};
};

struct FailedDecoderPipelines {
    std::mutex mutex;
    DecoderRetirement* first{};
    bool checking{};
};

inline FailedDecoderPipelines& PendingPipelines() {
    // 종료 실패 시 진행 중인 SDK 작업은 정적 객체보다 오래 살아남을 수 있다.
    alignas(FailedDecoderPipelines) static unsigned char storage[sizeof(FailedDecoderPipelines)];
    static auto* const state = ::new (storage) FailedDecoderPipelines;
    return *state;
}

inline bool PipelineIsNull(GstElement* pipeline) {
    GstState current, pending;
    const auto result = gst_element_get_state(pipeline, &current, &pending, 0);
    return result == GST_STATE_CHANGE_SUCCESS && current == GST_STATE_NULL &&
           pending == GST_STATE_VOID_PENDING;
}

inline void KeepPending(std::unique_ptr<DecoderRetirement> retirement) {
    auto& state = PendingPipelines();
    std::lock_guard lock(state.mutex);
    retirement->next = state.first;
    state.first = retirement.release();
}

inline bool CollectRetiredPipelines() {
    auto& state = PendingPipelines();
    DecoderRetirement* list;
    {
        std::lock_guard lock(state.mutex);
        if (state.checking) return false;
        if (!state.first) return true;
        state.checking = true;
        list = std::exchange(state.first, nullptr);
    }
    while (list) {
        std::unique_ptr<DecoderRetirement> item(list);
        list = item->next;
        if (PipelineIsNull(item->pipeline)) gst_object_unref(item->pipeline);
        else KeepPending(std::move(item));
    }
    std::lock_guard lock(state.mutex);
    state.checking = false;
    return !state.first;
}

// NULL 전환을 요청하고 앱 콜백을 중단한 뒤 호출한다. 실패하면 루트 소유권을 넘긴다.
inline void ReleasePipeline(GstElement* pipeline, bool confirmed,
                            std::unique_ptr<DecoderRetirement>& retirement) {
    if (confirmed) gst_object_unref(pipeline);
    else {
        retirement->pipeline = pipeline;
        KeepPending(std::move(retirement));
    }
}
}  // namespace analysis::decoder_lifetime
