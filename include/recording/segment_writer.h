// 파일 요약: encoded packet을 녹화 segment로 만드는 기술 중립 port를 선언한다.
// 동작 요약: GStreamer 세부를 숨기고 descriptor·packet·finalize callback만 노출한다.
#pragma once

#include <cstdint>
#include <functional>
#include <memory>
#include <optional>
#include <string>

#include "core/media_packet_contract.h"
#include "recording/recording_contracts.h"
#include "recording/recording_time_snapshot.h"
#include "recording/recording_stop.h"

namespace recording {

struct SegmentAdmissionDecision {
    bool allowed{true};
    bool start_new_epoch{false};
    std::uint64_t reserved_bytes{0};
    bool stop_contended{false};
};

class SegmentWriter {
public:
    using FinalizedCallback =
        std::function<bool(RecordingSegmentV1,
                           std::string media_path,
                           std::string* error)>;
    using AdmissionCallback =
        std::function<SegmentAdmissionDecision(const std::string& channel_id,
                                               std::uint64_t minimum_segment_bytes)>;
    using SegmentProgressCallback =
        std::function<void(const std::string& channel_id,
                           std::uint64_t written_bytes)>;
    using SegmentCompletionCallback =
        std::function<void(const std::string& channel_id,
                           std::uint64_t actual_segment_bytes)>;
    virtual ~SegmentWriter() = default;
    virtual bool Start(const std::string& channel_id,
                       const std::string& stream_epoch_id,
                       const media::StreamDescriptor& descriptor,
                       FinalizedCallback on_finalized,
                       std::string* error) = 0;
    virtual void Push(const media::Packet& packet, std::int64_t observed_utc_ms) = 0;
    virtual void Stop() = 0;
    // 구형 구현의 void 반환을 새 계약의 성공으로 추정하지 않는다.
    virtual void RequestStop(std::shared_ptr<const StopContext>) {}
    virtual PacketResult PushObserved(const media::Packet& packet, std::int64_t utc_ms) {
        Push(packet, utc_ms); return {};
    }
    // 전용 recorder 큐에서 꺼낸 패킷만 소유권을 넘길 수 있다. 기존 writer에는 같은 관찰 계약을 적용한다.
    virtual PacketResult PushOwned(const std::shared_ptr<const media::Packet>& packet, std::int64_t utc_ms) {
        return PushObserved(*packet, utc_ms);
    }
    virtual WriterStopResult StopObserved() { Stop(); return {}; }
    virtual std::optional<std::uint64_t> AcceptedPacketCount() const { return std::nullopt; }


    // 기존 writer 구현은 provenance를 제공하지 않아도 된다. 추정값을 만들지 않는다.
    virtual std::shared_ptr<const RecordingTimeSnapshot> TimeSnapshot() const { return {}; }
};

}  // namespace recording
