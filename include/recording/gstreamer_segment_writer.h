// 파일 요약: H.264/VP8 encoded packet을 MP4/WebM segment로 finalize하는 writer를 선언한다.
// 동작 요약: 첫 keyframe 시작, keyframe 기반 분할, PTS rollback epoch 전환과 atomic rename을 제공한다.
#pragma once

#include <filesystem>
#include <memory>
#include <utility>

#include "recording/segment_writer.h"

namespace recording {
class RecordingJournal;
class RecordingCatalog;

class GStreamerSegmentWriter final : public SegmentWriter {
public:
    struct Options {
        std::filesystem::path storage_root;
        std::int64_t segment_duration_ms{10000};
        std::uint64_t container_overhead_reservation_bytes{1024ULL * 1024ULL};
        AdmissionCallback admit_segment;
        std::function<bool(int, std::uint64_t, const std::function<bool()>&, const std::function<bool()>&)> allocate_body_disk;
        SegmentProgressCallback report_segment_progress;
        SegmentCompletionCallback complete_segment;
        // terminal 통지는 release와 미확정 파일의 기존 Retention 소유권 인계를 구별한다.
        std::function<bool(const std::string&, ReservationCompletion)> complete_reservation;

        // 내부 opt-in. 세 객체 수명은 writer보다 길어야 하며 서버 기본값은 미변경이다.
        RecordingJournal* managed_journal{nullptr};
        RecordingCatalog* managed_catalog{nullptr};
        std::string managed_store_id;

        bool validation_file_evidence_v2{false}; // VP01 explicit composition only.

        Options() = default;
        Options(std::filesystem::path root, std::int64_t duration_ms)
            : storage_root(std::move(root)), segment_duration_ms(duration_ms) {}
    };

    explicit GStreamerSegmentWriter(Options options);
    ~GStreamerSegmentWriter() override;
    GStreamerSegmentWriter(const GStreamerSegmentWriter&) = delete;
    GStreamerSegmentWriter& operator=(const GStreamerSegmentWriter&) = delete;

    bool Start(const std::string& channel_id,
               const std::string& stream_epoch_id,
               const media::StreamDescriptor& descriptor,
               FinalizedCallback on_finalized,
               std::string* error) override;
    void Push(const media::Packet& packet, std::int64_t observed_utc_ms) override;
    void Stop() override;
    void RequestStop(std::shared_ptr<const StopContext>) override;
    PacketResult PushObserved(const media::Packet&, std::int64_t) override;
    PacketResult PushOwned(const std::shared_ptr<const media::Packet>&, std::int64_t) override;
    WriterStopResult StopObserved() override;
    std::optional<std::uint64_t> AcceptedPacketCount() const override;

    std::shared_ptr<const RecordingTimeSnapshot> TimeSnapshot() const override;

private:
    class Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace recording
