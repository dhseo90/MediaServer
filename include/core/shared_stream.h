// 파일 요약: 원본 source packet을 여러 subscriber에게 fan-out하는 stream을 선언한다.
// 동작 요약: subscriber queue, cached packet, descriptor, idle 상태 조회 API를 제공한다.
// 동작 요약: source worker와 egress/analysis consumer 사이의 공통 데이터 허브다.
#pragma once

#include <condition_variable>
#include <deque>
#include "core/stop_context.h"

#include "core/source_worker.h"
#include "media_types.h"
#include "stdafx.h"

namespace core {

class SharedStream : public std::enable_shared_from_this<SharedStream> {
private:
    struct SubscriberState;
    using SubscriberMap = std::unordered_map<std::string, std::shared_ptr<SubscriberState>>;
public:
    // Queue/GOP가 가리키는 논리 바이트다. 공유 AU의 실제 할당량은 원래 allocator에서 한 번만 센다.
    // 누적 계수 overflow/불일치는 valid=false로 표시하며 wrap하거나 제품 Drop 정책을 바꾸지 않는다.
    struct PacketMemory {
        std::uint64_t packets{0}, payload{0}, capacity{0}, peak_payload{0}, peak_capacity{0};
        std::uint64_t acquired{0}, released{0}, discarded{0}, rejected{0}, releases{0};
        bool valid{true};
        void Add(std::uint64_t& n, std::uint64_t bytes) noexcept {
            if (bytes > UINT64_MAX - n) { n=UINT64_MAX; valid=false; } else n+=bytes;
        }
        void Sub(std::uint64_t& n, std::uint64_t bytes) noexcept {
            if (bytes > n) { n=0; valid=false; } else n-=bytes;
        }
        void Acquire(std::uint64_t bytes, std::uint64_t allocated) noexcept {
            if (allocated < bytes) valid=false;
            Add(packets,1); Add(payload,bytes); Add(capacity,allocated); Add(acquired,bytes);
            peak_payload=std::max(peak_payload,payload); peak_capacity=std::max(peak_capacity,capacity);
        }
        void Release(std::uint64_t bytes, std::uint64_t allocated, bool discard=false) noexcept {
            Sub(packets,1); Sub(payload,bytes); Sub(capacity,allocated); Add(released,bytes); Add(releases,1);
            if (discard) Add(discarded,bytes);
        }
        void Clear(bool discard=false) noexcept {
            Add(released,payload); Add(releases,packets); if(discard) Add(discarded,payload);
            packets=payload=capacity=0;
        }
        void Reject(std::uint64_t bytes) noexcept { Add(rejected,bytes); }
    };
    enum class AdmissionBoundary { None, ConsumerQueue, ConsumerCallback, SourceInput, SourceCache, CountLimit };
    struct AdmissionFailure {
        AdmissionBoundary boundary{AdmissionBoundary::None};
        PacketAdmissionStatus status{PacketAdmissionStatus::Ok};
        std::uint64_t packet_capacity{0}, mono_ns{0};
        explicit operator bool() const noexcept { return boundary != AdmissionBoundary::None; }
    };
    struct SubscriberMemory { PacketMemory queued, callback; bool closed{false}; AdmissionFailure failure;
        std::uint64_t max_queue_wait_ns{0},max_callback_ns{0},enqueued{0},dequeued{0},cancelled{0},after_cutoff{0}; };
    struct CachedMemory { PacketMemory video, audio; std::uint64_t invalidated_gops{0}; };

    struct DrainObservation {
        bool joined{false}, failed{false};
        std::uint64_t enqueued{0}, dequeued{0}, overflow{0}, cancelled{0}, after_cutoff{0};
    };
    // 소유자가 deadline 뒤에도 보관한다. 소멸은 실제 Join까지 기다린다.
    class DrainHandle {
    public:
        ~DrainHandle();
        DrainObservation WaitUntil(recording::StopContext::Clock::time_point deadline);
        DrainObservation Join();
        SubscriberMemory Memory() const;
    private:
        friend class SharedStream;
        explicit DrainHandle(std::shared_ptr<SubscriberState> state) : state_(std::move(state)) {}
        std::shared_ptr<SubscriberState> state_;
    };
    std::shared_ptr<DrainHandle> BeginDrain(const std::string& id,
        std::shared_ptr<const recording::StopContext> context);

    enum class SubscriberRole {
        Client,
        Analysis,
        Recorder,
    };

    using SubscriberCallback = std::function<void(const media::Packet&)>;

    explicit SharedStream(media::SourceSpec source_spec, media::PacketAllocation allocation = {});
    const media::PacketAllocation& packet_allocation() const noexcept { return allocation_; }
    ~SharedStream();

    bool AddSubscriber(const std::string& session_id, SubscriberCallback callback);
    bool AddAnalysisSubscriber(const std::string& subscriber_id, SubscriberCallback callback);
    bool AddRecordingSubscriber(const std::string& subscriber_id, SubscriberCallback callback,
                                std::function<void()> on_drained = {});
    // worker가 큐에서 독점 취득한 패킷이다. 녹화기는 payload 소유권을 SDK에 이전할 수 있다.
    using DequeuedCallback = std::function<void(media::Packet&)>;
    bool AddRecordingConsumer(const std::string& id, DequeuedCallback callback,
                              std::function<void()> on_drained = {});
    void RemoveSubscriber(const std::string& session_id);
    // RefCount는 relay client 수만 센다. source 제거 판단은 analysis tap까지 포함한 TotalSubscriberCount를 쓴다.
    std::size_t RefCount() const;
    std::size_t AnalysisSubscriberCount() const;
    std::size_t RecordingSubscriberCount() const;
    std::size_t TotalSubscriberCount() const;

    void FanOut(const media::Packet& packet) const;
    bool ValidationProfile01() const noexcept { return allocation_.validation_vp01; }
    AdmissionFailure SourceAdmissionFailure() const;
    // SDK callback에서 실패를 게시할 수 있다. Stop/Join은 제어 Owner에 남긴다.
    std::function<void(PacketAdmissionStatus)> BindConsumerFailure(const std::string& id) const;
    void FailConsumerAdmission(const std::string& id, PacketAdmissionStatus status);
    void FailSourceAdmission(PacketAdmissionStatus status, AdmissionBoundary boundary,
                             std::uint64_t capacity = 0) const;
    // 검증 observer는 설정/소멸을 media 시작 전/Join 뒤에만 수행한다. SDK mutex 아래에서 호출하지 않는다.
    struct ValidationObserver {
        virtual ~ValidationObserver() = default;
        virtual void Input(const SharedStream&, const media::Packet&) = 0;
        virtual void BeforeEnqueue(const SharedStream&, const std::string&, const media::Packet&) {}
        virtual void EnqueueReturned(const SharedStream&, const std::string&) {}
        virtual void SourceFailed(const SharedStream&, const AdmissionFailure&) {}
    };
    void SetValidationObserver(std::shared_ptr<ValidationObserver> observer);
    std::optional<SubscriberMemory> SubscriberMemorySnapshot(const std::string& id) const;
    CachedMemory CacheMemorySnapshot() const;
    void SetDescriptor(media::StreamDescriptor descriptor);
    std::optional<media::StreamDescriptor> descriptor() const;
    bool HasDescriptor() const;
    bool StartSource(std::unique_ptr<SourceWorker> worker, std::string* error_message, bool* started = nullptr);
    void StopSource();
    bool IsSourceRunning() const;
    std::size_t DroppedPacketCount(const std::string& session_id) const;
    std::size_t TotalDroppedPacketCount() const;
    void StopAllSubscribers();
    const media::SourceSpec& source_spec() const;

private:
    struct SubscriberState {
        SubscriberState(DequeuedCallback cb, SubscriberRole subscriber_role,
                        media::PacketAllocator<unsigned char> containers)
            : callback(std::move(cb)), role(subscriber_role), queue(containers) {}

        DequeuedCallback callback;
        std::string id;
        std::shared_ptr<AllocationMetrics> queue_metrics, callback_metrics;
        std::shared_ptr<PacketByteBudget> budget;
        bool validation_vp01{false};
        AdmissionFailure admission_failure;
        SubscriberRole role{SubscriberRole::Client};
        mutable std::mutex mu;
        std::condition_variable cv;
        struct QueuedPacket { media::Packet packet; std::uint64_t enqueued_ns{0}; };
        std::list<QueuedPacket, media::PacketAllocator<QueuedPacket>> queue;
        PacketMemory queue_memory, callback_memory;
        // 선택 활성화하는 Recorder 카운터는 고정 크기이며 payload 이력이나 추가 lock을 보유하지 않는다.
        std::uint64_t enqueued{0}, dequeued{0}, payload_bytes{0}, queued_bytes{0};
        std::uint64_t max_depth{0}, max_bytes{0}, first_input_ns{0}, last_input_ns{0};
        std::uint64_t min_input_gap_ns{UINT64_MAX}, max_input_gap_ns{0};
        std::uint64_t queue_wait_ns{0}, max_queue_wait_ns{0}, callback_ns{0}, max_callback_ns{0};
        std::uint64_t first_depth64_ns{0}, first_drop_ns{0}, max_callback_begin_ns{0}, max_callback_ordinal{0};
        std::size_t dropped_packets{0};
        bool recorder_video_loss_pending{false};
        bool analysis_video_loss_pending{false};
        bool analysis_enqueue_gap{false};
        bool stop{false};
        bool done{false}, callback_failed{false};
        std::uint64_t total_enqueued{0}, total_dequeued{0}, cancelled{0}, after_cutoff{0};
        std::shared_ptr<const recording::StopContext> stop_context;
        std::function<void()> on_drained;
        std::mutex join_mu;

        std::thread worker;
    };

    // 각 subscriber queue를 별도 worker에서 소비해 느린 클라이언트의 backpressure를 격리한다.
    bool AddSubscriberWithRole(const std::string& subscriber_id,
                               DequeuedCallback callback,
                               SubscriberRole role, std::function<void()> on_drained = {});
    static void FailSubscriber(const std::shared_ptr<SubscriberState>& state,
        PacketAdmissionStatus status, AdmissionBoundary boundary, std::uint64_t capacity,
        bool cancel_queued = false);
    std::shared_ptr<SubscriberState> DetachSubscriberLocked(SubscriberMap::iterator it,
        std::shared_ptr<const recording::StopContext> context);
    static void ReportRecorder(const std::shared_ptr<SubscriberState>& state);
    static void WorkerLoop(const std::shared_ptr<SubscriberState>& state);
    void EnqueuePacket(const std::shared_ptr<SubscriberState>& state, const media::Packet& packet) const;

    media::SourceSpec source_spec_;
    const media::PacketAllocation allocation_;
    mutable std::mutex admission_failure_mu_;
    mutable AdmissionFailure source_admission_failure_;
    std::shared_ptr<ValidationObserver> validation_observer_;
    mutable std::mutex source_mu_;
    std::unique_ptr<SourceWorker> source_worker_;
    bool source_running_{false};
    mutable std::mutex descriptor_mu_;
    std::optional<media::StreamDescriptor> descriptor_;
    mutable std::mutex keyframe_mu_;
    std::shared_ptr<AllocationMetrics> cache_metrics_, priming_metrics_;
    // late joiner가 GOP 중간 delta frame부터 시작하지 않도록 마지막 IDR/IRAP 이후 video packet들을 보관한다.
    mutable media::PacketHistory video_gop_cache_;
    mutable std::optional<media::Packet> last_audio_packet_;
    mutable CachedMemory cache_memory_;
    mutable std::shared_mutex mu_;
    SubscriberMap subscribers_;
};

}  // namespace core
