// 파일 요약: 채널별 Recorder subscriber와 SegmentWriter 수명주기를 소유한다.
// 동작 요약: auxiliary stream acquire→subscribe→start 순서와 정확히 한 번 release를 보장한다.
#pragma once

#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>
#include <unordered_set>

#include "core/session_manager.h"
#include "recording/recording_store_port.h"
#include "recording/segment_writer.h"

namespace recording {

class RecordingSessionService {
public:
    using WriterFactory = std::function<std::unique_ptr<SegmentWriter>()>;

    struct StartResult {
        bool ok{false};
        bool started{false};
        std::string message;
    };

    RecordingSessionService(core::SessionManager& session_manager,
                            RecordingStorePort& store,
                            WriterFactory writer_factory);
    ~RecordingSessionService();

    StartResult StartChannel(const std::string& channel_id,
                             const std::string& stream_epoch_id,
                             const media::IngressRequest& request,
                             bool enabled);
    bool StopChannel(const std::string& channel_id);
    void StopAll();
    RecorderStopResult StopChannel(const std::string&, std::shared_ptr<const StopContext>);
    void BeginStopAll(std::shared_ptr<const StopContext>);
    RecorderStopResult StopAll(std::shared_ptr<const StopContext>);
    // timeout 뒤에도 객체 수명을 보장한다. bounded 성공을 반환하는 API가 아니다.
    void JoinOwned();
    std::size_t ProcessAdmissionFailures();
    // 동일 실패 ledger의 실제 반환을 확인한 뒤 명시적 제어 호출로만 재개를 허용한다.
    bool AcknowledgeAdmissionFailure(const std::string& channel_id);

    std::size_t ActiveChannelCount() const;
    bool IsChannelRecording(const std::string& channel_id) const;
    // 시작 완료된 유일한 녹화 채널만 반환한다. handle/epoch는 외부에 노출하지 않는다.
    std::optional<std::string> ResolveRecordingChannel(const std::string& stream_key) const;
    std::optional<RecordingTimeSnapshot> ResolveRecordingTime(
        const std::string& stream_key, std::int64_t pts) const;
    // 성공한 finalize 뒤 빠른 알림 전용. 콜백은 DB 작업이나 drain을 기다리지 않는다.
    void SetFinalizedObserver(std::function<void()> observer);

private:
    struct ChannelState;
    static std::int64_t NowMs();
    void BeginStop(const std::shared_ptr<ChannelState>&, std::shared_ptr<const StopContext>);
    RecorderStopResult WaitStop(const std::shared_ptr<ChannelState>&);
    void FinishChannel(const std::shared_ptr<ChannelState>&);

    void OnPacket(const std::shared_ptr<ChannelState>& state, const media::Packet& packet,
                  const std::shared_ptr<const media::Packet>& owner = {});

    core::SessionManager& session_manager_;
    RecordingStorePort& store_;
    WriterFactory writer_factory_;
    mutable std::mutex mu_;
    bool closing_{false};
    std::unordered_map<std::string, std::shared_ptr<ChannelState>> channels_;
    std::unordered_set<std::string> retired_time_keys_;
    bool time_key_capacity_exceeded_{false};
    std::shared_ptr<const std::function<void()>> finalized_observer_;
};

}  // namespace recording
