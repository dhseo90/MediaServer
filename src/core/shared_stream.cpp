#include "recording/shutdown_diagnostic.h"
#include "recording/recording_latency_trace.h"
// 파일 요약: 하나의 source packet을 여러 subscriber에게 fan-out한다.
// 동작 요약: subscriber별 bounded queue, cached keyframe/audio 재전달, idle 상태를 관리한다.
// 동작 요약: source worker와 여러 egress/analysis consumer 사이의 thread-safe 버퍼 역할을 한다.
#include "core/shared_stream.h"

#include <exception>

#include "app_config.h"
#include "core/runtime_debug_counters.h"

namespace core {

namespace {

constexpr std::size_t kMaxCachedGopPackets = 4096;

bool IsTerminalConsumerFailure(PacketAdmissionStatus status) {
    return status == PacketAdmissionStatus::StorageUnavailable ||
           status == PacketAdmissionStatus::MediaFlowFailed;
}

media::PacketAllocation StreamAllocation(media::PacketAllocation allocation) {
    if(allocation.telemetry) {
        allocation.payload=allocation.payload.WithMetrics(allocation.telemetry->Owner("source-input"));
        allocation.containers=allocation.containers.WithMetrics(allocation.telemetry->Owner("stream-container"));
    }
    return allocation;
}
}  // namespace

SharedStream::SharedStream(media::SourceSpec source_spec, media::PacketAllocation allocation)
    : source_spec_(std::move(source_spec)), allocation_(StreamAllocation(std::move(allocation))),
      cache_metrics_(allocation_.telemetry ? allocation_.telemetry->Owner("source-cache") : nullptr),
      priming_metrics_(allocation_.telemetry ? allocation_.telemetry->Owner("priming-snapshot") : nullptr),
      video_gop_cache_(allocation_.containers) {}

SharedStream::~SharedStream() {
    StopSource();
    StopAllSubscribers();
}

bool SharedStream::AddSubscriber(const std::string& session_id, SubscriberCallback callback) {
    return AddSubscriberWithRole(session_id, std::move(callback), SubscriberRole::Client);
}

bool SharedStream::AddAnalysisSubscriber(const std::string& subscriber_id, SubscriberCallback callback) {
    return AddSubscriberWithRole(subscriber_id, std::move(callback), SubscriberRole::Analysis);
}

bool SharedStream::AddRecordingSubscriber(const std::string& subscriber_id, SubscriberCallback callback, std::function<void()> on_drained) {
    return AddSubscriberWithRole(subscriber_id, std::move(callback), SubscriberRole::Recorder, std::move(on_drained));
}

bool SharedStream::AddRecordingConsumer(const std::string& id, DequeuedCallback callback,
                                        std::function<void()> on_drained) {
    return AddSubscriberWithRole(id, std::move(callback), SubscriberRole::Recorder, std::move(on_drained));
}

const char* SubscriberRoleLabel(SharedStream::SubscriberRole role) {
    switch (role) {
        case SharedStream::SubscriberRole::Client: return "client";
        case SharedStream::SubscriberRole::Analysis: return "analysis";
        case SharedStream::SubscriberRole::Recorder: return "recorder";
    }
    return "unknown";
}

bool SharedStream::AddSubscriberWithRole(const std::string& subscriber_id,
                                         DequeuedCallback callback,
                                         SubscriberRole role, std::function<void()> on_drained) {
    // subscriber마다 독립 worker thread와 queue를 둬 느린 클라이언트가 다른 클라이언트를 막지 않게 한다.
    const auto queue_metrics=allocation_.telemetry ? allocation_.telemetry->Owner("queue:"+subscriber_id) : nullptr;
    auto state = std::make_shared<SubscriberState>(std::move(callback), role, allocation_.containers.WithMetrics(queue_metrics));
    state->queue_metrics=queue_metrics;
    state->callback_metrics=allocation_.telemetry ? allocation_.telemetry->Owner("callback-copy:"+subscriber_id) : nullptr;
    state->budget=allocation_.service_owner;
    state->id = subscriber_id;
    state->validation_vp01 = ValidationProfile01();
    if ((ValidationProfile01() || NativeStorageAdmission()) && SourceAdmissionFailure()) throw PacketAdmissionError(PacketAdmissionStatus::Closed);
    state->on_drained = std::move(on_drained);
    state->worker = std::thread(&SharedStream::WorkerLoop, state);

    std::unique_lock<std::shared_mutex> lock(mu_, std::defer_lock);
    bool registered = false;
    try {
        lock.lock();
        auto [it, inserted] = subscribers_.emplace(subscriber_id, state);
        if (!inserted) {
            lock.unlock();
            {
                std::lock_guard state_lock(state->mu);
                state->on_drained = {}; // 등록 실패: Recorder 종료 callback의 소유권을 얻지 않았다.
                state->stop = true;
            }
            state->cv.notify_one();
            if (state->worker.joinable()) {
                {recording::shutdown_probe::Scope phase("subscriber-join");state->worker.join();}
                ReportRecorder(state);
            }
            return false;
        }
        registered = true;
        core::runtime_debug::RecordSharedStreamSubscriberAdded(
            SubscriberRoleLabel(role));

        AllocationScope priming_scope(priming_metrics_);
        media::PacketHistory cached_gop(allocation_.containers);
        std::optional<media::Packet> cached_audio;
        {
            std::lock_guard keyframe_lock(keyframe_mu_);
            cached_gop = video_gop_cache_;
            cached_audio = last_audio_packet_;
        }
        for (const auto& packet : cached_gop) {
            EnqueuePacket(state, packet);
        }
        if (cached_audio.has_value()) {
            EnqueuePacket(state, *cached_audio);
        }
        // 새 subscriber는 마지막 video GOP/audio priming packet을 먼저 받아 RTSP/WebRTC 준비 시간을 줄인다.
        return true;
    } catch (...) {
        // 등록/priming 실패 뒤 Worker가 callback과 queue를 계속 소유하지 않게 한다.
        if (registered) subscribers_.erase(subscriber_id);
        if (lock.owns_lock()) lock.unlock();
        if (registered) runtime_debug::RecordSharedStreamSubscriberRemoved(SubscriberRoleLabel(role));
        {
            std::lock_guard state_lock(state->mu);
            state->on_drained = {}; // 실패한 등록은 종료 callback 소유권을 넘기지 않는다.
            state->stop = true;
            state->cancelled += state->queue.size();
            state->queue.clear();
            state->queue_memory.Clear(true);
            state->queued_bytes = 0;
        }
        state->cv.notify_all();
        if (state->worker.joinable()) state->worker.join();
        ReportRecorder(state);
        throw;
    }
}

std::shared_ptr<SharedStream::SubscriberState> SharedStream::DetachSubscriberLocked(
    SubscriberMap::iterator it, std::shared_ptr<const recording::StopContext> context) {
    auto state = it->second;
    {
        // map 소유권과 기존 FanOut snapshot의 입력 cutoff를 함께 넘긴다.
        std::lock_guard queue_lock(state->mu);
        state->stop_context = std::move(context);
        state->stop = true;
        subscribers_.erase(it);
    }
    runtime_debug::RecordSharedStreamSubscriberRemoved(SubscriberRoleLabel(state->role));
    state->cv.notify_all();
    return state;
}

std::shared_ptr<SharedStream::DrainHandle> SharedStream::BeginDrain(
    const std::string& id, std::shared_ptr<const recording::StopContext> context) {
    std::unique_lock lock(mu_);
    const auto it = subscribers_.find(id);
    if (it == subscribers_.end()) return {};
    // 비동기 소유자만 heap handle이 필요하다. 할당 실패 시 원 등록은 그대로다.
    auto drain = std::shared_ptr<DrainHandle>(new DrainHandle({}));
    drain->state_ = DetachSubscriberLocked(it, std::move(context));
    return drain;
}
SharedStream::DrainHandle::~DrainHandle() { if (state_) Join(); }
SharedStream::DrainObservation SharedStream::DrainHandle::WaitUntil(
    recording::StopContext::Clock::time_point deadline) {
    DrainObservation out;
    {
        std::unique_lock lock(state_->mu);
        state_->cv.wait_until(lock,deadline,[&]{return state_->done;});
        out={false,state_->callback_failed,state_->total_enqueued,state_->total_dequeued,
             state_->dropped_packets,state_->cancelled,state_->after_cutoff};
        if(!state_->done) return out;
    }
    std::lock_guard join_lock(state_->join_mu);
    if(state_->worker.joinable()) { state_->worker.join(); ReportRecorder(state_); }
    out.joined=true;
    return out;
}
SharedStream::DrainObservation SharedStream::DrainHandle::Join() {
    return WaitUntil(recording::StopContext::Clock::time_point::max());
}
void SharedStream::RemoveSubscriber(const std::string& id) {
    // 등록 실패의 롤백도 이 경로를 쓴다. 스택 handle이 map 잠금 해제 뒤 Join한다.
    DrainHandle drain({});
    std::unique_lock lock(mu_);
    const auto it = subscribers_.find(id);
    if (it != subscribers_.end()) drain.state_ = DetachSubscriberLocked(it, {});
}

void SharedStream::StopAllSubscribers() {
    // 종료 경로가 snapshot vector 할당 실패 때문에 Worker를 남기지 않도록 node 소유권을 이전한다.
    decltype(subscribers_) states;
    {
        std::unique_lock lock(mu_);
        states.swap(subscribers_);
    }

    // map lock을 잡은 채 join하지 않는다. callback 내부에서 다시 stream API를 부를 가능성을 막기 위해서다.
    for (const auto& [id, state] : states) {
        core::runtime_debug::RecordSharedStreamSubscriberRemoved(
            SubscriberRoleLabel(state->role));
        {
            std::lock_guard state_lock(state->mu);
            state->stop = true;
        }
        state->cv.notify_one();
    }

    for (const auto& [id, state] : states) {
        if (state->worker.joinable()) {
            {recording::shutdown_probe::Scope phase("subscriber-join");state->worker.join();}
            ReportRecorder(state);
        }
    }
}

SharedStream::SubscriberMemory SharedStream::DrainHandle::Memory() const {
    std::lock_guard lock(state_->mu);
    return {state_->queue_memory,state_->callback_memory,state_->stop,state_->admission_failure,state_->max_queue_wait_ns,state_->max_callback_ns,state_->total_enqueued,state_->total_dequeued,state_->cancelled,state_->after_cutoff};
}
std::optional<SharedStream::SubscriberMemory> SharedStream::SubscriberMemorySnapshot(const std::string& id) const {
    std::shared_lock lock(mu_);
    const auto it=subscribers_.find(id); if(it==subscribers_.end())return {};
    std::lock_guard state_lock(it->second->mu);
    return SubscriberMemory{it->second->queue_memory,it->second->callback_memory,it->second->stop,it->second->admission_failure,it->second->max_queue_wait_ns,it->second->max_callback_ns,it->second->total_enqueued,it->second->total_dequeued,it->second->cancelled,it->second->after_cutoff};
}
SharedStream::CachedMemory SharedStream::CacheMemorySnapshot() const {
    std::lock_guard lock(keyframe_mu_); return cache_memory_;
}

std::size_t SharedStream::RefCount() const {
    std::shared_lock lock(mu_);
    std::size_t count = 0;
    for (const auto& [_, state] : subscribers_) {
        if (state->role == SubscriberRole::Client) {
            ++count;
        }
    }
    return count;
}

std::size_t SharedStream::AnalysisSubscriberCount() const {
    std::shared_lock lock(mu_);
    std::size_t count = 0;
    for (const auto& [_, state] : subscribers_) {
        if (state->role == SubscriberRole::Analysis) {
            ++count;
        }
    }
    return count;
}

std::size_t SharedStream::RecordingSubscriberCount() const {
    std::shared_lock lock(mu_);
    std::size_t count = 0;
    for (const auto& [_, state] : subscribers_) {
        if (state->role == SubscriberRole::Recorder) ++count;
    }
    return count;
}

std::size_t SharedStream::TotalSubscriberCount() const {
    std::shared_lock lock(mu_);
    return subscribers_.size();
}

void SharedStream::SetValidationObserver(std::shared_ptr<ValidationObserver> observer) {
    if (!ValidationProfile01()) throw std::logic_error("validation observer requires VP01");
    validation_observer_ = std::move(observer);
}
SharedStream::AdmissionFailure SharedStream::SourceAdmissionFailure() const {
    std::lock_guard lock(admission_failure_mu_); return source_admission_failure_;
}
void SharedStream::FailSubscriber(const std::shared_ptr<SubscriberState>& state,
    PacketAdmissionStatus status, AdmissionBoundary boundary, std::uint64_t capacity, bool cancel_queued) {
    {
        std::lock_guard lock(state->mu);
        if (state->admission_failure) return; // 최초 실패 원인 보존.
        const auto now=std::chrono::duration_cast<std::chrono::nanoseconds>(
            std::chrono::steady_clock::now().time_since_epoch()).count();
        state->admission_failure={boundary,status,capacity,static_cast<std::uint64_t>(now)};
        state->callback_failed=true; state->stop=true;
        if(state->budget) { const auto b=state->budget->Inspect();
            std::fprintf(stderr,"[packet-admission-budget] consumer=%s cap=%llu used=%llu reserved=%llu committed=%llu peak=%llu valid=%d\n",
                state->id.c_str(),(unsigned long long)b.cap,(unsigned long long)b.used,(unsigned long long)b.reserved,
                (unsigned long long)b.committed,(unsigned long long)b.peak,int(b.valid)); }
        if(cancel_queued) {
            state->cancelled += state->queue.size(); state->queue.clear();
            state->queue_memory.Clear(true); state->queued_bytes=0;
        }
        std::fprintf(stderr,"[packet-admission-failure] scope=consumer id=%s boundary=%d status=%d capacity=%llu mono=%llu queued=%llu cancelled=%llu\n",
            state->id.c_str(),int(boundary),int(status),(unsigned long long)capacity,
            (unsigned long long)state->admission_failure.mono_ns,(unsigned long long)state->queue_memory.packets,
            (unsigned long long)state->cancelled);
    }
    state->cv.notify_all(); // 종료/Join은 기존 서비스 제어 Owner가 수행한다.
}
std::function<void(PacketAdmissionStatus)> SharedStream::BindConsumerFailure(const std::string& id) const {
    std::shared_lock lock(mu_);
    const auto it = subscribers_.find(id);
    if (it == subscribers_.end()) return {};
    return [weak = std::weak_ptr<SubscriberState>(it->second)](PacketAdmissionStatus reason) {
        if (auto state = weak.lock())
            FailSubscriber(state, reason, AdmissionBoundary::ConsumerCallback, 0, true);
    };
}
void SharedStream::FailConsumerAdmission(const std::string& id, PacketAdmissionStatus status) {
    if (!ValidationProfile01() && !IsTerminalConsumerFailure(status)) return;
    std::shared_ptr<SubscriberState> state;
    {std::shared_lock lock(mu_);const auto found=subscribers_.find(id);if(found!=subscribers_.end())state=found->second;}
    if(state)FailSubscriber(state,status,AdmissionBoundary::ConsumerCallback,0,true);
}
void SharedStream::FailSourceAdmission(PacketAdmissionStatus status, AdmissionBoundary boundary,
                                     std::uint64_t capacity) const {
    if (!ValidationProfile01() && status != PacketAdmissionStatus::StorageUnavailable) return;
    {
        std::lock_guard lock(admission_failure_mu_);
        if (source_admission_failure_) return;
        const auto now=std::chrono::duration_cast<std::chrono::nanoseconds>(
            std::chrono::steady_clock::now().time_since_epoch()).count();
        source_admission_failure_={boundary,status,capacity,static_cast<std::uint64_t>(now)};
        if(allocation_.service_owner) { const auto b=allocation_.service_owner->Inspect();
            std::fprintf(stderr,"[packet-admission-budget] source=%p cap=%llu used=%llu reserved=%llu committed=%llu peak=%llu valid=%d\n",
                (const void*)this,(unsigned long long)b.cap,(unsigned long long)b.used,(unsigned long long)b.reserved,
                (unsigned long long)b.committed,(unsigned long long)b.peak,int(b.valid)); }
        std::fprintf(stderr,"[packet-admission-failure] scope=source owner=%p boundary=%d status=%d capacity=%llu mono=%llu\n",
            (const void*)this,int(boundary),int(status),(unsigned long long)capacity,(unsigned long long)now);
    }
    // Source/SDK Stop 또는 Join을 Producer에서 수행하지 않는다.
    {std::shared_lock lock(mu_);
    for (const auto& item : subscribers_) FailSubscriber(item.second,status,boundary,capacity);}
    if(validation_observer_)validation_observer_->SourceFailed(*this,SourceAdmissionFailure());
}
void SharedStream::FanOut(const media::Packet& packet) const {
    if ((ValidationProfile01() || NativeStorageAdmission()) && SourceAdmissionFailure()) return;
    if (validation_observer_) validation_observer_->Input(*this,packet);
    // 구성된 source generation 밖에서 만든 payload를 무계상으로 게시하지 않는다.
    if (allocation_.payload.enabled() && packet.payload.get_allocator() != allocation_.payload)
        throw PacketAdmissionError(PacketAdmissionStatus::ForeignOwner);
    // 등록은 같은 mutex를 배타적으로 잡아 GOP를 복사한다. 한 AU는 캐시 또는 live로 한 번 전달된다.
    std::shared_lock subscribers_lock(mu_);
    try {
    AllocationScope cache_scope(cache_metrics_);
    // 캐시는 keyframe부터 시작하는 완전한 GOP만 priming에 사용한다.
    if (packet.kind == media::MediaKind::Video) {
        std::lock_guard keyframe_lock(keyframe_mu_);
        if (packet.is_key_frame || packet.analysis_video_discontinuity || packet.analysis_video_corrupted) {
            video_gop_cache_.clear();
            cache_memory_.video.Clear();
        }
        if (!packet.analysis_video_corrupted && (packet.is_key_frame || !video_gop_cache_.empty())) {
            if (video_gop_cache_.size() >= kMaxCachedGopPackets) {
                // 기존 개수 한도를 넘는 GOP는 캐시 전체를 무효화한다. live fan-out은 계속한다.
                video_gop_cache_.clear(); cache_memory_.video.Clear(true);
                cache_memory_.video.Add(cache_memory_.invalidated_gops,1);
            } else {
                try {
                    video_gop_cache_.push_back(packet);
                    const auto& owned=video_gop_cache_.back();
                    cache_memory_.video.Acquire(owned.payload.size(),owned.payload.capacity());
                } catch (...) {
                    // 한 AU라도 저장하지 못한 GOP 뒤에 delta를 이어 붙이지 않는다.
                    video_gop_cache_.clear(); cache_memory_.video.Clear(true);
                    cache_memory_.video.Reject(packet.payload.size());
                    cache_memory_.video.Add(cache_memory_.invalidated_gops,1);
                    throw;
                }
            }
        }
    } else if (packet.kind == media::MediaKind::Audio) {
        std::lock_guard keyframe_lock(keyframe_mu_);
        try {
            media::Packet next=packet; // 실패 시 기존 priming owner/계상은 유지한다.
            last_audio_packet_=std::move(next);
            cache_memory_.audio.Clear();
            cache_memory_.audio.Acquire(last_audio_packet_->payload.size(),last_audio_packet_->payload.capacity());
        } catch (...) { cache_memory_.audio.Reject(packet.payload.size()); throw; }
    }

    } catch (const PacketAdmissionError& error) {
        if (!ValidationProfile01() && error.status() != PacketAdmissionStatus::StorageUnavailable) throw;
        subscribers_lock.unlock();
        FailSourceAdmission(error.status(),AdmissionBoundary::SourceCache,packet.payload.capacity()); return;
    } catch (const std::bad_alloc&) {
        if (!ValidationProfile01()) throw;
        subscribers_lock.unlock();
        FailSourceAdmission(PacketAdmissionStatus::InvalidState,AdmissionBoundary::SourceCache,packet.payload.capacity()); return;
    }
    std::vector<std::shared_ptr<SubscriberState>> states;
    states.reserve(subscribers_.size());
    for (const auto& [_, state] : subscribers_) {
        states.push_back(state);
    }
    subscribers_lock.unlock();

    // subscriber 목록 스냅샷만 공유 lock 아래에서 만들고, 실제 enqueue는 lock 밖에서 수행한다.
    for (const auto& state : states) {
        if (validation_observer_) validation_observer_->BeforeEnqueue(*this,state->id,packet);
        try { EnqueuePacket(state, packet); }
        catch (const PacketAdmissionError& error) {
            if (!ValidationProfile01() && error.status() != PacketAdmissionStatus::StorageUnavailable) {
                if (state->role == SubscriberRole::Analysis) continue;
                throw;
            }
            FailSubscriber(state,error.status(),AdmissionBoundary::ConsumerQueue,packet.payload.capacity());
        } catch (const std::bad_alloc&) {
            if (!ValidationProfile01()) {
                if (state->role == SubscriberRole::Analysis) continue;
                throw;
            }
            FailSubscriber(state,PacketAdmissionStatus::InvalidState,AdmissionBoundary::ConsumerQueue,packet.payload.capacity());
        }
        if (validation_observer_) validation_observer_->EnqueueReturned(*this,state->id);
    }
}

void SharedStream::SetDescriptor(media::StreamDescriptor descriptor) {
    std::lock_guard lock(descriptor_mu_);
    descriptor_ = std::move(descriptor);
}

std::optional<media::StreamDescriptor> SharedStream::descriptor() const {
    std::lock_guard lock(descriptor_mu_);
    return descriptor_;
}

bool SharedStream::HasDescriptor() const {
    std::lock_guard lock(descriptor_mu_);
    return descriptor_.has_value();
}

bool SharedStream::StartSource(std::unique_ptr<SourceWorker> worker, std::string* error_message, bool* started) {
    if (started != nullptr) {
        *started = false;
    }
    if (worker == nullptr) {
        if (error_message != nullptr) {
            *error_message = "missing source worker";
        }
        return false;
    }

    if ((ValidationProfile01() || NativeStorageAdmission()) && SourceAdmissionFailure()) {
        if(error_message)*error_message="source packet admission failed; explicit new generation required";
        return false;
    }
    std::unique_ptr<SourceWorker> previous_worker;
    std::lock_guard lock(source_mu_);
    if (source_running_ && source_worker_ != nullptr && source_worker_->IsRunning()) {
        return true;
    }

    previous_worker = std::move(source_worker_);
    source_running_ = false;
    source_worker_ = std::move(worker);
    // 죽었거나 교체되는 worker는 새 worker 시작 전에 완전히 멈춰 중복 upstream 연결을 피한다.
    if (previous_worker != nullptr) {
        previous_worker->Stop();
    }
    if (!source_worker_->Start(shared_from_this(), error_message)) {
        source_worker_.reset();
        source_running_ = false;
        return false;
    }
    source_running_ = true;
    if (started != nullptr) {
        *started = true;
    }
    return true;
}

void SharedStream::StopSource() {
    std::unique_ptr<SourceWorker> worker;
    {
        std::lock_guard lock(source_mu_);
        worker = std::move(source_worker_);
        source_running_ = false;
    }
    if (worker) {recording::shutdown_probe::Scope phase("source-worker-stop");worker->Stop();}
    // Producer 종료 뒤 이전 source의 priming payload를 회수한다. 컨테이너/SDK 전체 heap 계상은 아니다.
    std::lock_guard keyframe_lock(keyframe_mu_);
    video_gop_cache_.clear(); last_audio_packet_.reset();
    cache_memory_.video.Clear(); cache_memory_.audio.Clear();
    if(recording::latency::SubcostEnabled()) {
        const auto& v=cache_memory_.video; const auto& a=cache_memory_.audio;
        std::fprintf(stderr,"[packet-cache] videoBytes=%llu videoCapacity=%llu videoPeak=%llu audioBytes=%llu audioCapacity=%llu audioPeak=%llu invalidatedGops=%llu valid=%d\n",
            (unsigned long long)v.payload,(unsigned long long)v.capacity,(unsigned long long)v.peak_payload,
            (unsigned long long)a.payload,(unsigned long long)a.capacity,(unsigned long long)a.peak_payload,
            (unsigned long long)cache_memory_.invalidated_gops,int(v.valid&&a.valid));
    }
}

bool SharedStream::IsSourceRunning() const {
    std::lock_guard lock(source_mu_);
    if (!source_running_ || source_worker_ == nullptr) {
        return false;
    }
    return source_worker_->IsRunning();
}

const media::SourceSpec& SharedStream::source_spec() const {
    return source_spec_;
}

std::size_t SharedStream::DroppedPacketCount(const std::string& session_id) const {
    std::shared_ptr<SubscriberState> state;
    {
        std::shared_lock lock(mu_);
        const auto it = subscribers_.find(session_id);
        if (it == subscribers_.end()) {
            return 0;
        }
        state = it->second;
    }

    std::lock_guard lock(state->mu);
    return state->dropped_packets;
}

std::size_t SharedStream::TotalDroppedPacketCount() const {
    std::vector<std::shared_ptr<SubscriberState>> states;
    {
        std::shared_lock lock(mu_);
        states.reserve(subscribers_.size());
        for (const auto& [_, state] : subscribers_) {
            states.push_back(state);
        }
    }

    std::size_t total = 0;
    for (const auto& state : states) {
        std::lock_guard lock(state->mu);
        total += state->dropped_packets;
    }
    return total;
}

void SharedStream::ReportRecorder(const std::shared_ptr<SubscriberState>& state) {
    if(!recording::latency::SubcostEnabled()) return;
    PacketMemory m, active;
    { std::lock_guard lock(state->mu); m=state->queue_memory; active=state->callback_memory; }
    std::fprintf(stderr,"[packet-owner] role=%s queuedBytes=%llu queuedCapacity=%llu peakBytes=%llu peakCapacity=%llu acquiredBytes=%llu releasedBytes=%llu discardedBytes=%llu rejectedBytes=%llu callbackBytes=%llu callbackCapacity=%llu valid=%d\n",
        SubscriberRoleLabel(state->role),(unsigned long long)m.payload,(unsigned long long)m.capacity,
        (unsigned long long)m.peak_payload,(unsigned long long)m.peak_capacity,(unsigned long long)m.acquired,
        (unsigned long long)m.released,(unsigned long long)m.discarded,(unsigned long long)m.rejected,
        (unsigned long long)active.payload,(unsigned long long)active.capacity,int(m.valid&&active.valid));
    if(state->role!=SubscriberRole::Recorder)return;
    // join이 끝나 카운터를 쓰는 작업이 모두 멈춘 뒤 queue·map lock 밖에서만 호출한다.
    std::fprintf(stderr,"[recorder-cost] enqueued=%llu dequeued=%llu dropped=%zu payloadBytes=%llu maxDepth=%llu maxBytes=%llu firstNs=%llu lastNs=%llu minInputGapNs=%llu maxInputGapNs=%llu queueWaitNs=%llu maxQueueWaitNs=%llu callbackNs=%llu maxCallbackNs=%llu firstDepth64Ns=%llu firstDropNs=%llu maxCallbackBeginNs=%llu maxCallbackOrdinal=%llu\n",
        (unsigned long long)state->enqueued,(unsigned long long)state->dequeued,state->dropped_packets,
        (unsigned long long)state->payload_bytes,(unsigned long long)state->max_depth,(unsigned long long)state->max_bytes,
        (unsigned long long)state->first_input_ns,(unsigned long long)state->last_input_ns,
        (unsigned long long)state->min_input_gap_ns,(unsigned long long)state->max_input_gap_ns,
        (unsigned long long)state->queue_wait_ns,(unsigned long long)state->max_queue_wait_ns,
        (unsigned long long)state->callback_ns,(unsigned long long)state->max_callback_ns,(unsigned long long)state->first_depth64_ns,(unsigned long long)state->first_drop_ns,(unsigned long long)state->max_callback_begin_ns,(unsigned long long)state->max_callback_ordinal);
}

void SharedStream::WorkerLoop(const std::shared_ptr<SubscriberState>& state) {
    while (true) {
        media::Packet packet;
        {
            std::unique_lock lock(state->mu);
            state->cv.wait(lock, [&] { return state->stop || !state->queue.empty(); });
            if (state->stop_context && state->stop_context->CancelBeforeAccept()) {
                state->cancelled += state->queue.size();
                state->queue.clear();
                state->queue_memory.Clear(true);
                state->queued_bytes=0;
            }
            if (state->stop && state->queue.empty()) break;
            ++state->total_dequeued;

            const auto now=(state->validation_vp01 || (recording::latency::SubcostEnabled()&&state->role==SubscriberRole::Recorder))?recording::latency::Now():0;
            if(now){const auto wait=now-state->queue.front().enqueued_ns;++state->dequeued;
                state->queue_wait_ns+=wait;state->max_queue_wait_ns=std::max(state->max_queue_wait_ns,wait);
                state->queued_bytes-=state->queue.front().packet.payload.size();}
            const auto bytes=state->queue.front().packet.payload.size();
            const auto capacity=state->queue.front().packet.payload.capacity();
            packet = std::move(state->queue.front().packet);
            state->queue.pop_front();
            state->queue_memory.Release(bytes,capacity);
            state->callback_memory.Acquire(bytes,capacity);
            if (state->role == SubscriberRole::Analysis && packet.kind == media::MediaKind::Video &&
                state->analysis_video_loss_pending) {
                packet.analysis_video_discontinuity = true;
                state->analysis_video_loss_pending = false;
            }
            if (state->role == SubscriberRole::Recorder &&
                packet.kind == media::MediaKind::Video && state->recorder_video_loss_pending) {
                packet.recorder_video_discontinuity = true;
                state->recorder_video_loss_pending = false;
            }
        }

        const auto begin=(state->validation_vp01 || (recording::latency::SubcostEnabled()&&state->role==SubscriberRole::Recorder))?recording::latency::Now():0;
        recording::recorder_probe::Context p1_context(0,packet.observation?packet.observation->generation_order:0,packet.observation?packet.observation->ordinal:0);
        if(begin&&recording::recorder_probe::Enabled()&&(state->dequeued%30==0||packet.recorder_video_discontinuity))recording::recorder_probe::Record("dequeue",begin,begin,state->dequeued,packet.recorder_video_discontinuity,state->max_queue_wait_ns);
        // callback 종료 때에는 payload가 SDK 소유일 수 있다. 큐에서 받은 값으로 callback 범위만 마감한다.
        const auto bytes = packet.payload.size();
        const auto capacity = packet.payload.capacity();
        const auto completed_ordinal = packet.observation ? packet.observation->ordinal : 0;
        try {
            AllocationScope callback_scope(state->callback_metrics);
            state->callback(packet);
        } catch (const PacketAdmissionError& error) {
            if(state->validation_vp01 || IsTerminalConsumerFailure(error.status())) FailSubscriber(state,error.status(),AdmissionBoundary::ConsumerCallback,capacity,true);
            else {
                std::lock_guard lock(state->mu);
                state->callback_failed=true;
                if (state->role == SubscriberRole::Analysis && packet.kind == media::MediaKind::Video)
                    state->analysis_video_loss_pending = true;
            }
        } catch (...) {
            if(state->validation_vp01) FailSubscriber(state,PacketAdmissionStatus::InvalidState,AdmissionBoundary::ConsumerCallback,capacity,true);
            else {
                std::lock_guard lock(state->mu);
                state->callback_failed=true;
                if (state->role == SubscriberRole::Analysis && packet.kind == media::MediaKind::Video)
                    state->analysis_video_loss_pending = true;
            }
        }
        {
            std::lock_guard lock(state->mu);
            packet=media::Packet{};
            state->callback_memory.Release(bytes,capacity);
        }
        if(begin){const auto cost=recording::latency::Now()-begin;std::lock_guard lock(state->mu);
            // 이 worker만 callback 카운터를 갱신하며 최종 보고는 join 뒤에 수행한다.
            state->callback_ns+=cost;if(cost>state->max_callback_ns){state->max_callback_ns=cost;state->max_callback_begin_ns=begin;state->max_callback_ordinal=completed_ordinal;}}
    }
    try { if(state->on_drained) state->on_drained(); }
    catch (...) { std::lock_guard lock(state->mu); state->callback_failed=true; }
    { std::lock_guard lock(state->mu); state->done=true; }
    state->cv.notify_all();
}

void SharedStream::EnqueuePacket(const std::shared_ptr<SubscriberState>& state, const media::Packet& packet) const {
    AllocationScope queue_scope(state->queue_metrics);
    {
        std::lock_guard lock(state->mu);
        if (state->stop) {
            ++state->after_cutoff;
            state->queue_memory.Reject(packet.payload.size());
            return;
        }

        const auto p1_prior_drops=state->dropped_packets;
        if (state->queue.size() >= app::GetAppConfig().subscriber_queue_size) {
            // VP01은 기존 count 한도에서도 조용히 과거 Packet을 버리지 않는다.
            if(state->validation_vp01) throw PacketAdmissionError(PacketAdmissionStatus::CapacityMismatch);
            // live stream 특성상 지연된 오래된 패킷보다 최신 패킷을 유지하는 것이 낫다.
            if (state->role == SubscriberRole::Analysis &&
                state->queue.front().packet.kind == media::MediaKind::Video) {
                state->analysis_video_loss_pending = true;
            }
            if (state->role == SubscriberRole::Recorder &&
                state->queue.front().packet.kind == media::MediaKind::Video) {
                state->recorder_video_loss_pending = true;
            }
            if((state->validation_vp01 || (recording::latency::SubcostEnabled()&&state->role==SubscriberRole::Recorder)))
                {state->queued_bytes-=state->queue.front().packet.payload.size();
                 if(!state->first_drop_ns)state->first_drop_ns=recording::latency::Now();}
            const auto bytes=state->queue.front().packet.payload.size(), capacity=state->queue.front().packet.payload.capacity();
            state->queue.pop_front();
            state->queue_memory.Release(bytes,capacity,true);
            ++state->dropped_packets;
        }
        const auto now=(state->validation_vp01 || (recording::latency::SubcostEnabled()&&state->role==SubscriberRole::Recorder))?recording::latency::Now():0;
        try { state->queue.push_back({packet,now}); }
        catch (...) {
            state->queue_memory.Reject(packet.payload.size());
            if (state->role == SubscriberRole::Analysis && packet.kind == media::MediaKind::Video)
                state->analysis_enqueue_gap = true;
            throw;
        }
        if (state->analysis_enqueue_gap && packet.kind == media::MediaKind::Video) {
            state->queue.back().packet.analysis_video_discontinuity = true;
            state->analysis_enqueue_gap = false;
        }
        const auto& owned=state->queue.back().packet;
        state->queue_memory.Acquire(owned.payload.size(),owned.payload.capacity());
        ++state->total_enqueued;
        if(now){if(!state->first_depth64_ns&&state->queue.size()>=64)state->first_depth64_ns=now;++state->enqueued;state->payload_bytes+=packet.payload.size();state->queued_bytes+=packet.payload.size();
            state->max_depth=std::max(state->max_depth,std::uint64_t(state->queue.size()));state->max_bytes=std::max(state->max_bytes,state->queued_bytes);
            if(state->last_input_ns){const auto gap=now-state->last_input_ns;state->min_input_gap_ns=std::min(state->min_input_gap_ns,gap);state->max_input_gap_ns=std::max(state->max_input_gap_ns,gap);}
            else state->first_input_ns=now;
            state->last_input_ns=now;
            if(recording::recorder_probe::Enabled()&&(state->enqueued%30==0||state->dropped_packets!=p1_prior_drops)){
                recording::recorder_probe::Context p1_context(0,packet.observation?packet.observation->generation_order:0,packet.observation?packet.observation->ordinal:0);
                recording::recorder_probe::Record("enqueue",now,now,state->queue.size(),state->dropped_packets,state->enqueued);}
        }
    }
    state->cv.notify_one();
}

}  // namespace core
