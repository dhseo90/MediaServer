// 파일 요약: 클라이언트 요청을 SharedStream과 source worker에 연결하는 orchestration 구현이다.
// 동작 요약: 동일 source dedup, resource admission, egress session 생성, analysis tap 생성을 조율한다.
// 동작 요약: RTSP/WebRTC/HTTP API가 공통으로 사용하는 session lifecycle 중심부다.
#include "core/session_manager.h"

#include <algorithm>
#include <chrono>
#include <mutex>

#include "app_config.h"
#include "core/runtime_debug_counters.h"
#include "core/stream_key.h"

#include <iostream>

namespace core {

namespace {

void TraceSessionEvent(const std::string& message) {
    if (app::GetAppConfig().session_trace) {
        static std::mutex trace_mu;
        std::lock_guard lock(trace_mu);
        std::cerr << "[session] " << message << "\n";
    }
}

std::int64_t NowUnixMs() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
               std::chrono::system_clock::now().time_since_epoch())
        .count();
}

}  // namespace

SessionManager::SessionManager(StreamRegistry& registry, ResourceGuard& resource_guard)
    : registry_(registry), resource_guard_(resource_guard) {}

SessionManager::~SessionManager() {
    // 상위 서비스가 새 요청을 멈춘 뒤, registry/guard가 살아 있을 때 정리를 닫는다.
    std::unique_lock lock(idle_cleanup_mu_);
    idle_cleanup_closing_ = true;
    idle_cleanup_cv_.notify_all();
    idle_cleanup_cv_.wait(lock, [this] { return idle_cleanup_calls_ == 0; });
}

SessionManager::CreateResult SessionManager::CreateSession(const media::IngressRequest& request,
                                                           SharedStream::SubscriberCallback callback, std::function<void()> on_admission_failure) {
    if (!resource_guard_.AdmitSession()) {
        return {.ok = false, .message = "session limit exceeded", .stream = nullptr};
    }
    StreamKey key;
    StreamRegistry::AcquireResult acquired;
    bool lease_owned = false, subscribed = false, stream_admitted = false, session_owned = true;
    const auto rollback = [&] {
        if (subscribed) { acquired.stream->RemoveSubscriber(request.client_id); subscribed = false; }
        if (lease_owned) {
            lease_owned = false;
            if (registry_.ReleaseLeaseAndTryRemoveIfIdle(key) &&
                (!acquired.created || stream_admitted)) resource_guard_.ReleaseStream();
        }
        if (session_owned) { session_owned = false; resource_guard_.ReleaseSession(); }
    };
    try {
        std::string parse_error;
        const auto source_spec = ParseSourceSpec(request, &parse_error);
        if (!source_spec) {
            rollback();
            return {.ok = false, .message = parse_error.empty() ? "invalid source spec" : parse_error,
                    .stream = nullptr};
        }
        key = BuildStreamKey(*source_spec);
        {
            std::lock_guard acquire_lock(stream_acquire_mu_);
            acquired = registry_.Acquire(key, *source_spec);
            lease_owned = true;
            if (acquired.created) {
                stream_admitted = resource_guard_.AdmitStream();
                if (!stream_admitted) {
                    rollback();
                    return {.ok = false, .message = "stream limit exceeded", .stream = nullptr};
                }
            }
        }
        TraceSessionEvent("acquire key=" + key +
                          " created=" + (acquired.created ? std::string("yes") : std::string("no")) +
                          " source_running=" + (acquired.stream->IsSourceRunning() ? std::string("yes") : std::string("no")) +
                          " client=" + request.client_id);
        // 초기화 실패 시 AddSubscriber가 Worker/queue를 반환한다. 서비스는 lease/count를 반환한다.
        subscribed = acquired.stream->AddSubscriber(request.client_id, std::move(callback));
        if (!subscribed) {
            rollback();
            return {.ok = false, .message = "duplicate session id", .stream = nullptr};
        }
        if (acquired.created || !acquired.stream->IsSourceRunning()) {
            auto worker = CreateSourceWorker(*source_spec);
            std::string source_error;
            bool started = false;
            if (!acquired.stream->StartSource(std::move(worker), &source_error, &started)) {
                rollback();
                return {.ok = false, .message = source_error.empty() ? "failed to start source worker" : source_error,
                        .stream = nullptr};
            }
            TraceSessionEvent(std::string(started ? "started" : "reused") + " source worker key=" + key +
                              " reason=" + (acquired.created ? "new-stream" : "source-not-running"));
            if (!acquired.created && started) RecordSourceReconnect(key);
        }
        // 결과 문자열과 map node도 publication 전에 준비한다.
        CreateResult result{.ok = true, .message = "ok", .stream_key = key,
                            .stream = acquired.stream, .stream_created = acquired.created};
        bool inserted = false;
        {
            std::lock_guard lock(mu_);
            result.registration = next_registration_++;
            inserted = sessions_.emplace(request.client_id,
                SessionEntry{key, acquired.stream, std::move(on_admission_failure), result.registration}).second;
            if (inserted) registry_.ReleaseLease(key);
        }
        if (!inserted) {
            rollback();
            return {.ok = false, .message = "duplicate session id", .stream = nullptr};
        }
        return result;
    } catch (const PacketAdmissionError& error) {
        rollback();
        // 기존 CreateResult 실패/transport 오류 분기를 사용한다. 새 HTTP status/payload 없음.
        return {.ok = false, .message = error.what(), .stream = nullptr};
    } catch (...) {
        rollback();
        throw;
    }
}

bool SessionManager::CloseSession(const std::string& session_id) {
    return CloseOwnedSession(session_id, 0, false);
}

bool SessionManager::CloseOwnedSession(const std::string& session_id, std::uint64_t registration,
                                       bool discard_idle) {
    SessionEntry entry;
    {
        std::lock_guard lock(mu_);
        const auto it = sessions_.find(session_id);
        if (it == sessions_.end() || (registration != 0 && registration != it->second.registration)) {
            return false;
        }
        entry = std::move(it->second);
        sessions_.erase(it);
    }

    CloseEntry(session_id, entry, discard_idle);
    return true;
}

void SessionManager::CloseEntry(const std::string& session_id, const SessionEntry& entry, bool discard_idle) {
    entry.stream->RemoveSubscriber(session_id);
    resource_guard_.ReleaseSession();
    if (discard_idle || entry.stream->source_spec().kind != media::SourceSpec::Kind::File) {
        if (registry_.TryRemoveIfIdle(entry.stream_key)) resource_guard_.ReleaseStream();
        return;
    }
    ScheduleIdleCleanup(entry.stream_key);
    return;
}

std::size_t SessionManager::ProcessAdmissionFailures() {
    // 입력/캐시 실패에서 Source Join은 제어 thread에만 있다.
    if (NativeStorageAdmission() || (packet_admission() && packet_admission()->validation_vp01())) {
        for (const auto& item : registry_.Snapshot())
            if (item.second->SourceAdmissionFailure()) item.second->StopSource();
    }
    std::size_t count = 0;
    for (;;) {
        decltype(sessions_)::node_type failed;
        {
            std::lock_guard lock(mu_);
            for (auto it = sessions_.begin(); it != sessions_.end(); ++it) {
                const auto memory = it->second.stream->SubscriberMemorySnapshot(it->first);
                if (memory && memory->failure) {
                    failed = sessions_.extract(it);
                    break;
                }
            }
        }
        if (failed.empty()) return count;
        CloseEntry(failed.key(), failed.mapped());
        if (failed.mapped().on_admission_failure) failed.mapped().on_admission_failure();
        ++count;
    }
}

std::size_t SessionManager::ActiveSessionCount() const {
    std::lock_guard lock(mu_);
    return sessions_.size();
}

// 런타임 진단 API가 session/stream accounting을 한 번에 노출할 수 있게 현재 상태를 모은다.
SessionManager::RuntimeStateSnapshot SessionManager::GetRuntimeStateSnapshot() const {
    RuntimeStateSnapshot snapshot;
    {
        std::lock_guard lock(mu_);
        snapshot.active_sessions = sessions_.size();
    }
    // ResourceGuard와 Registry 값을 같이 노출해 fan-out dedup 누락과 accounting 불일치를 분리해서 볼 수 있게 한다.
    snapshot.resource_active_sessions = resource_guard_.ActiveSessions();
    snapshot.resource_active_streams = resource_guard_.ActiveStreams();
    snapshot.registry_active_streams = registry_.ActiveStreamCount();
    snapshot.active_analysis_taps = AuxiliaryRuntimeSnapshot().active_consumers;
    for (const auto& [_, stream] : registry_.Snapshot()) {
        if (stream != nullptr && stream->RecordingSubscriberCount() > 0) {
            ++snapshot.active_recording_channels;
        }
    }
    return snapshot;
}

std::vector<SessionManager::SourceReconnectStats> SessionManager::SourceReconnectStatsSnapshot() const {
    std::vector<SourceReconnectStats> stats;
    {
        std::lock_guard lock(mu_);
        stats.reserve(source_reconnect_stats_.size());
        for (const auto& [_, item] : source_reconnect_stats_) {
            stats.push_back(item);
        }
    }
    std::sort(stats.begin(), stats.end(), [](const auto& lhs, const auto& rhs) {
        return lhs.stream_key < rhs.stream_key;
    });
    return stats;
}

std::vector<SessionManager::SourceDescriptorSnapshot> SessionManager::SourceDescriptorSnapshots() const {
    const auto auxiliary = AuxiliaryRuntimeSnapshot();
    std::vector<std::pair<StreamKey, std::shared_ptr<SharedStream>>> streams;
    {
        std::lock_guard lock(mu_);
        streams.reserve(sessions_.size() + auxiliary.streams.size());
        for (const auto& [_, entry] : sessions_) {
            if (entry.stream != nullptr) {
                streams.emplace_back(entry.stream_key, entry.stream);
            }
        }
    }
    for (const auto& entry : auxiliary.streams) {
        if (entry.stream != nullptr) {
            streams.emplace_back(entry.stream_key, entry.stream);
        }
    }

    std::sort(streams.begin(), streams.end(), [](const auto& lhs, const auto& rhs) {
        return lhs.first < rhs.first;
    });
    streams.erase(std::unique(streams.begin(),
                              streams.end(),
                              [](const auto& lhs, const auto& rhs) {
                                  return lhs.first == rhs.first;
                              }),
                  streams.end());

    std::vector<SourceDescriptorSnapshot> snapshots;
    snapshots.reserve(streams.size());
    for (const auto& [stream_key, stream] : streams) {
        if (stream == nullptr) {
            continue;
        }
        const auto descriptor = stream->descriptor();
        if (!descriptor.has_value()) {
            continue;
        }
        snapshots.push_back(SourceDescriptorSnapshot{
            .stream_key = stream_key,
            .descriptor = *descriptor,
        });
    }
    return snapshots;
}

std::vector<SessionManager::SourceEgressStats> SessionManager::SourceEgressStatsSnapshot() const {
    const auto auxiliary = AuxiliaryRuntimeSnapshot();
    std::unordered_map<StreamKey, SourceEgressStats> stats_by_stream;
    {
        std::lock_guard lock(mu_);
        for (const auto& [_, entry] : sessions_) {
            auto& stats = stats_by_stream[entry.stream_key];
            stats.stream_key = entry.stream_key;
            ++stats.session_count;
        }
    }
    for (const auto& entry : auxiliary.streams) {
        auto& stats = stats_by_stream[entry.stream_key];
        stats.stream_key = entry.stream_key;
        stats.analysis_tap_count += entry.consumer_count;
    }
    for (const auto& [stream_key, stream] : registry_.Snapshot()) {
        auto& stats = stats_by_stream[stream_key];
        stats.stream_key = stream_key;
        if (stream != nullptr) {
            stats.session_count = stream->RefCount();
            stats.analysis_tap_count = stream->AnalysisSubscriberCount();
            stats.recording_subscriber_count = stream->RecordingSubscriberCount();
        }
    }

    std::vector<SourceEgressStats> stats;
    stats.reserve(stats_by_stream.size());
    for (const auto& [_, item] : stats_by_stream) {
        stats.push_back(item);
    }
    std::sort(stats.begin(), stats.end(), [](const auto& lhs, const auto& rhs) {
        return lhs.stream_key < rhs.stream_key;
    });
    return stats;
}

SessionManager::AuxiliaryStreamHandle SessionManager::AcquireAuxiliaryStream(
    const media::IngressRequest& request) {
    std::string parse_error;
    const auto source_spec = ParseSourceSpec(request, &parse_error);
    if (!source_spec.has_value()) {
        return {.ok = false,
                .message = parse_error.empty() ? "invalid source spec" : parse_error};
    }

    const StreamKey key = BuildStreamKey(*source_spec);
    StreamRegistry::AcquireResult acquired;
    bool lease_owned = false, stream_admitted = false;
    const auto rollback = [&] {
        if (lease_owned) {
            lease_owned = false;
            if (registry_.ReleaseLeaseAndTryRemoveIfIdle(key) &&
                (!acquired.created || stream_admitted)) resource_guard_.ReleaseStream();
        }
    };
    try {
        {
            std::lock_guard acquire_lock(stream_acquire_mu_);
            acquired = registry_.Acquire(key, *source_spec);
            lease_owned = true;
            if (acquired.created) {
                stream_admitted = resource_guard_.AdmitStream();
                if (!stream_admitted) {
                    rollback();
                    return {.ok = false, .message = "stream limit exceeded"};
                }
            }
        }
        TraceSessionEvent("auxiliary acquire key=" + key +
                          " created=" + (acquired.created ? std::string("yes") : std::string("no")) +
                          " source_running=" + (acquired.stream->IsSourceRunning() ? std::string("yes") : std::string("no")) +
                          " client=" + request.client_id);
        return {.ok = true, .message = "ok", .stream_key = key, .stream = acquired.stream,
                .source_spec = *source_spec, .stream_created = acquired.created};
    } catch (const PacketAdmissionError& error) {
        rollback();
        return {.ok = false, .message = error.what()};
    } catch (...) {
        rollback();
        throw;
    }
}

bool SessionManager::StartAuxiliaryStream(const AuxiliaryStreamHandle& handle,
                                          std::string* error_message) {
    if (!handle.ok || handle.stream == nullptr) {
        if (error_message != nullptr) {
            *error_message = handle.message.empty() ? "invalid auxiliary stream handle" : handle.message;
        }
        return false;
    }
    if (handle.stream_created || !handle.stream->IsSourceRunning()) {
        auto worker = CreateSourceWorker(handle.source_spec);
        std::string source_error;
        bool source_started = false;
        if (!handle.stream->StartSource(std::move(worker), &source_error, &source_started)) {
            if (error_message != nullptr) {
                *error_message = source_error.empty() ? "failed to start source worker" : source_error;
            }
            return false;
        }
        TraceSessionEvent(std::string(source_started ? "auxiliary started" : "auxiliary reused") +
                          " source worker key=" + handle.stream_key);
        if (!handle.stream_created && source_started) {
            RecordSourceReconnect(handle.stream_key);
        }
    }
    return true;
}

void SessionManager::DiscardAuxiliaryStream(const AuxiliaryStreamHandle& handle) {
    if (registry_.ReleaseLeaseAndTryRemoveIfIdle(handle.stream_key)) {
        resource_guard_.ReleaseStream();
    }
}

void SessionManager::ReleaseAuxiliaryStreamWhenIdle(const AuxiliaryStreamHandle& handle) {
    if (handle.source_spec.kind != media::SourceSpec::Kind::File) {
        if (registry_.ReleaseLeaseAndTryRemoveIfIdle(handle.stream_key)) {
            resource_guard_.ReleaseStream();
        }
        return;
    }
    if (registry_.ReleaseLease(handle.stream_key)) {
        ScheduleIdleCleanup(handle.stream_key);
    }
}

void SessionManager::SetAuxiliaryStreamRuntimeProvider(AuxiliaryStreamRuntimeProvider provider) {
    std::unique_lock lock(auxiliary_stream_runtime_provider_mu_);
    auxiliary_stream_runtime_provider_closing_ = true;
    auxiliary_stream_runtime_provider_ = {};
    auxiliary_stream_runtime_provider_cv_.wait(lock, [this] {
        return auxiliary_stream_runtime_provider_calls_ == 0;
    });
    auxiliary_stream_runtime_provider_ = std::move(provider);
    auxiliary_stream_runtime_provider_closing_ = false;
}

SessionManager::AuxiliaryStreamRuntimeSnapshot SessionManager::AuxiliaryRuntimeSnapshot() const {
    AuxiliaryStreamRuntimeProvider provider;
    {
        std::lock_guard lock(auxiliary_stream_runtime_provider_mu_);
        if (auxiliary_stream_runtime_provider_closing_) {
            return {};
        }
        provider = auxiliary_stream_runtime_provider_;
        if (!provider) {
            return {};
        }
        ++auxiliary_stream_runtime_provider_calls_;
    }

    AuxiliaryStreamRuntimeSnapshot snapshot;
    try {
        snapshot = provider();
    } catch (...) {
        {
            std::lock_guard lock(auxiliary_stream_runtime_provider_mu_);
            --auxiliary_stream_runtime_provider_calls_;
        }
        auxiliary_stream_runtime_provider_cv_.notify_all();
        throw;
    }
    {
        std::lock_guard lock(auxiliary_stream_runtime_provider_mu_);
        --auxiliary_stream_runtime_provider_calls_;
    }
    auxiliary_stream_runtime_provider_cv_.notify_all();
    return snapshot;
}

void SessionManager::ScheduleIdleCleanup(const StreamKey& stream_key) const {
    // file/VOD stream은 짧은 grace period를 둬 연속 요청 시 재시작 비용을 줄인다.
    const auto grace = std::chrono::milliseconds(app::GetAppConfig().idle_grace_period_ms);
    std::lock_guard lock(idle_cleanup_mu_);
    if (idle_cleanup_closing_) return;
    ++idle_cleanup_calls_;
    try {
        std::thread([this, key = stream_key, grace] {
            std::unique_lock callback_lock(idle_cleanup_mu_);
            const bool cancelled = idle_cleanup_cv_.wait_for(
                callback_lock, grace, [this] { return idle_cleanup_closing_; });
            if (!cancelled) {
                callback_lock.unlock();
                if (registry_.TryRemoveIfIdle(key)) {
                    resource_guard_.ReleaseStream();
                }
                callback_lock.lock();
            }
            --idle_cleanup_calls_;
            // 마지막 객체 접근까지 lock 안에서 끝내 destructor의 반환과 경합하지 않는다.
            idle_cleanup_cv_.notify_all();
        }).detach();
    } catch (...) {
        --idle_cleanup_calls_;
        // 유예 스레드 준비 실패 시에만 유휴 여부를 동기 확인한다.
        if (registry_.TryRemoveIfIdle(stream_key)) resource_guard_.ReleaseStream();
    }
}

void SessionManager::RecordSourceReconnect(const StreamKey& stream_key) {
    std::lock_guard lock(mu_);
    auto& stats = source_reconnect_stats_[stream_key];
    stats.stream_key = stream_key;
    ++stats.reconnect_count;
    stats.last_reconnect_at_ms = NowUnixMs();
}

}  // namespace core
