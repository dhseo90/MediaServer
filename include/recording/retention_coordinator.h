// 파일 요약: 녹화 보존 등급별 quota·기간·disk reserve 정리 계약을 선언한다.
// 동작 요약: 순수 삭제 계획과 journal 선행 side effect, 채널별 쓰기 차단·복구를 분리한다.
#pragma once

#include <cstdint>
#include <filesystem>
#include <functional>
#include <mutex>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

#include "recording/recording_store_port.h"
#include "recording/recording_derived_job.h"

namespace recording {
class RecordingCatalog;

enum class RetentionCleanupReason {
    ContinuousCapacity,
    ContinuousAge,
    EventCapacity,
    EventAge,
    ReservedFreeSpace,
    ManualCorruptCleanup,
};

std::string RetentionCleanupReasonName(RetentionCleanupReason reason);

struct RetentionCandidate {
    SearchModelResidency::Reservation auxiliary_memory;
    RecordingSegmentV1 segment;
    std::filesystem::path media_path;
    std::uint64_t hold_count{0};
    std::string deletion_reason;
    std::optional<RecordingSegmentV2> segment_v2{};
    RecordingLifecycle effective_lifecycle{RecordingLifecycle::Unknown};
    const std::string& Id() const {return segment_v2?segment_v2->segment_id:segment.segment_id;}
    const std::string& Channel() const {return segment_v2?segment_v2->channel_id:segment.channel_id;}
    std::uint64_t Size() const {return segment_v2?segment_v2->size_bytes:segment.size_bytes;}
    RecordingRetentionClass Class() const {return segment_v2?segment_v2->retention_class:segment.retention_class;}
    RecordingLifecycle Lifecycle() const {return segment_v2?effective_lifecycle:segment.lifecycle;}
    bool Pinned() const {return segment_v2?segment_v2->pinned:segment.pinned;}
};

struct RetentionSnapshot {
    SearchModelResidency::Reservation container_memory;
    std::vector<RetentionCandidate> candidates;
    struct DurableReservation {std::string job_id,channel_id;std::uint64_t bytes{0};};
    std::vector<DurableReservation> durable_reservations{};
    bool authoritative{true};
    std::string error{};
};

// 내부 읽기는 동일한 Catalog 권한을 유지하며 필요한 항목만 구체화한다.
// 소비자가 pending 작업이나 row 하나만 요구할 때 무관한 후보를 구체화하지 않는다.
enum class RetentionSnapshotSelection { All, Authority, Pending, Candidate, Channel };

struct RetentionPolicy {
    std::uint64_t continuous_max_bytes{0};
    std::int64_t continuous_max_age_ms{0};
    std::uint64_t event_max_bytes{0};
    std::int64_t event_max_age_ms{0};
};

struct RetentionPlanRequest {
    std::string channel_id;
    RetentionPolicy policy;
    std::int64_t now_ms{0};
    std::uint64_t free_bytes{0};
    std::uint64_t reserved_free_bytes{0};
    std::uint64_t required_write_bytes{0};
    RecordingRetentionClass required_write_class{RecordingRetentionClass::Continuous};
    std::uint64_t event_reserved_bytes{0};
};

struct RetentionDeletion {
    RetentionCandidate candidate;
    RetentionCleanupReason reason{RetentionCleanupReason::ContinuousCapacity};
};

struct RetentionPlan {
    std::vector<RetentionDeletion> deletions;
    std::uint64_t projected_reclaimed_bytes{0};
    std::size_t eligible_count{0};
    bool continuous_quota_satisfied{true};
    bool event_quota_satisfied{true};
    bool quota_satisfied{true};
    bool reserve_satisfied{true};
    bool snapshot_authoritative{true};
};

struct RetentionApplyResult {
    bool ok{true};
    std::uint64_t reclaimed_bytes{0};
    std::size_t deleted_count{0};
    std::string last_error;
    std::size_t protected_count{0};
};

struct RetentionAdmissionResult {
    bool allowed{false};
    bool start_new_epoch{false};
    std::uint64_t reserved_bytes{0};
    std::string message;
    bool stop_contended{false};
};
struct DerivedJobAdmissionResult {
    bool accepted{false},created{false};
    std::optional<DerivedJobRecordV1> job;
    std::string message;
};

using BeforeContainedUnlinkHook = std::function<void()>;
bool WriteContainedFileDurably(const std::filesystem::path& media_root,
                               const std::filesystem::path& media_path,
                               std::string_view contents,
                               std::string* error);
bool RemoveContainedMediaFile(const std::filesystem::path& media_root,
                              const std::filesystem::path& media_path,
                              std::string* error,
                              BeforeContainedUnlinkHook before_unlink = {},
                              bool require_single_link = false, int expected_fd = -1);
bool TruncateContainedMediaFile(const std::filesystem::path& media_root,
                                const std::filesystem::path& media_path,
                                std::string* error);

struct RetentionChannelStatus {
    bool storage_blocked{false};
    std::uint64_t required_bytes{0};
    std::uint64_t free_bytes{0};
    std::size_t eligible_count{0};
    std::string last_error;
};

class RetentionCoordinator {
public:
    struct Options {
        std::uint64_t reserved_free_bytes{0};
        std::uint64_t default_expected_segment_bytes{64ULL * 1024ULL * 1024ULL};
        std::filesystem::path media_root;
    };

    using SnapshotProvider = std::function<RetentionSnapshot()>;
    using FreeSpaceProvider =
        std::function<bool(std::uint64_t* free_bytes, std::string* error)>;
    using MediaUnlinker =
        std::function<bool(const std::filesystem::path& path, std::string* error)>;

    RetentionCoordinator(RecordingStorePort& store,
                         SnapshotProvider snapshot_provider,
                         FreeSpaceProvider free_space_provider,
                         MediaUnlinker media_unlinker,
                         Options options);
    RetentionCoordinator(RecordingCatalog& catalog,
                         FreeSpaceProvider free_space_provider,
                         MediaUnlinker media_unlinker,
                         Options options);
    ~RetentionCoordinator();

    static RetentionPlan Plan(const RetentionSnapshot& snapshot,
                              const RetentionPlanRequest& request);
    RetentionApplyResult Apply(const RetentionPlan& plan, std::int64_t deleted_at_ms);
    RetentionApplyResult RecoverPending(std::int64_t deleted_at_ms);

    bool UpdateChannelPolicy(const std::string& channel_id,
                             const RetentionPolicy& policy,
                             std::string* error);
    void RemoveChannelPolicy(const std::string& channel_id);
    void RunPeriodic(std::int64_t now_ms);
    RetentionAdmissionResult AdmitContinuousWrite(const std::string& channel_id,
                                                  std::uint64_t expected_segment_bytes,
                                                  std::int64_t now_ms,
                                                  bool (*stopping)() = nullptr);
    RetentionAdmissionResult AdmitEventWrite(const std::string& channel_id,
                                             const std::string& reservation_id,
                                             std::uint64_t expected_segment_bytes,
                                             std::int64_t now_ms);
    DerivedJobAdmissionResult AdmitDerivedJob(RecordingCatalog&,const DerivedJobIntentV1&,std::int64_t now_ms);
    bool AllocateTemporaryBody(int directory, std::uint64_t bytes, const std::function<bool()>& cancelled, const std::function<bool()>& allocate);
    void UpdateContinuousWriteProgress(const std::string& channel_id,
                                       std::uint64_t written_bytes);
    bool RetainFailedContinuousWrite(const std::string& channel_id);
    void CompleteContinuousWrite(const std::string& channel_id,
                                 std::uint64_t actual_segment_bytes);
    void UpdateEventWriteProgress(const std::string& reservation_id,
                                  std::uint64_t written_bytes);
    void CompleteEventWrite(const std::string& reservation_id,
                            std::uint64_t actual_segment_bytes);
    RetentionChannelStatus ChannelStatus(const std::string& channel_id) const;

private:
    struct InflightReservation {
        std::uint64_t reserved_bytes{0};
        std::uint64_t written_bytes{0};
        std::string channel_id;
    };

    RetentionApplyResult ApplyPlan(const RetentionPlan&,std::int64_t,bool defer_protection);
    RetentionApplyResult RecoverPendingForChannel(std::int64_t deleted_at_ms,
                                                   const std::string& channel_id);
    struct SpaceAndReservations { std::uint64_t free_bytes{0}, outstanding{0}, event_bytes{0}; };
    bool ReadSpaceAndReservations(const std::string&, SpaceAndReservations*, std::string*);
    std::uint64_t OutstandingReservationsLocked() const;
    std::uint64_t EventReservationsLocked(const std::string& channel_id) const;
    RetentionSnapshot ReadSnapshot(RetentionSnapshotSelection selection=RetentionSnapshotSelection::All,
                                   const std::string& id={},
                                   const std::function<bool(std::string*)>& before_current={},bool periodic=false) const;

    RecordingStorePort& store_;
    SnapshotProvider snapshot_provider_;
    RecordingCatalog* native_catalog_{nullptr};
    FreeSpaceProvider free_space_provider_;
    MediaUnlinker media_unlinker_;
    Options options_;
    std::mutex apply_mu_;
    std::timed_mutex admission_mu_;
    std::mutex periodic_mu_; // One bounded private periodic preparation.
    // 신규 허용은 직렬화하지만 진행·완료는 Catalog snapshot·retention 계획을 기다리지 않는다.
    // 이 짧은 lock은 reservation map에만 사용한다.
    std::mutex reservation_mu_;
    std::uint64_t pending_body_bytes_{0};
    mutable std::mutex mu_;
    std::unordered_map<std::string, RetentionPolicy> policies_;
    std::unordered_map<std::string, RetentionChannelStatus> statuses_;
    std::unordered_map<std::string, InflightReservation> inflight_reservations_;
    std::unordered_map<std::string, InflightReservation> event_inflight_reservations_;
    std::unordered_map<std::string, std::uint64_t> observed_segment_bytes_;
    std::unordered_map<std::string, std::uint64_t> observed_event_bytes_;
};

}  // namespace recording
