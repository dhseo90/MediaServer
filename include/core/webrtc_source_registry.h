// 파일 요약: WHIP publish WebRTC source session registry를 선언한다.
// 동작 요약: source id별 등록/조회/삭제와 session 목록 조회 API를 제공한다.
// 동작 요약: WebRTC publish 입력을 다른 consumer가 source=webrtc로 재사용하게 한다.
#pragma once

#include <condition_variable>
#include <chrono>
#include <deque>
#include <functional>
#include <exception>
#include <atomic>
#include <memory>
#include <optional>
#include <shared_mutex>
#include <string>
#include <unordered_map>
#include <vector>

#include "media_types.h"

namespace ingress {

class PublishedWebRtcSource : public std::enable_shared_from_this<PublishedWebRtcSource> {
public:
    using SubscriberCallback = std::function<void(const media::Packet&)>;

    // runtime status API가 WHIP source 등록 상태와 track 준비 상태를 원자적인 값 묶음으로 노출할 때 사용한다.
    struct Snapshot {
        std::string source_id;
        bool active{false};
        bool has_descriptor{false};
        bool has_video{false};
        bool has_audio{false};
        std::size_t subscriber_count{0};
        std::optional<media::StreamDescriptor> descriptor;
    };

    explicit PublishedWebRtcSource(std::string source_id, media::PacketAllocation allocation = {});
    const media::PacketAllocation& packet_allocation() const noexcept { return allocation_; }

    const std::string& source_id() const;
    bool AddSubscriber(const std::string& subscriber_id, SubscriberCallback callback);
    bool AddSubscriber(const std::string& subscriber_id, SubscriberCallback callback,
                       std::chrono::steady_clock::time_point deadline, std::string* error_message);
    void RemoveSubscriber(const std::string& subscriber_id);
    void Publish(const media::Packet& packet);

    void SetDescriptor(media::StreamDescriptor descriptor);
    std::optional<media::StreamDescriptor> descriptor() const;
    bool WaitForDescriptor(std::chrono::milliseconds timeout, media::StreamDescriptor* descriptor);
    bool WaitForTracks(std::chrono::milliseconds timeout,
                       bool require_video,
                       bool require_audio,
                       media::StreamDescriptor* descriptor);

    void Close();
    bool IsActive() const;
    // WHIP readiness 검증에서 등록 여부와 track readiness를 분리해 확인한다.
    Snapshot GetSnapshot() const;

private:
    std::string source_id_;
    const media::PacketAllocation allocation_;
    struct Registration {
        Registration(SubscriberCallback fn, const media::PacketAllocation& allocation,
                     std::chrono::steady_clock::time_point ready_by)
            : callback(std::move(fn)), pending(allocation.containers), deadline(ready_by) {}
        const SubscriberCallback callback;
        media::PacketHistory pending;
        const std::chrono::steady_clock::time_point deadline;
        std::exception_ptr failure;
        const char* rejection{};
        bool priming{true};
        std::atomic<bool> accepting{true};
    };
    // descriptor_mu_는 캐시를 나누는 시점과 실시간 전달 진입을 함께 보호한다.
    std::unordered_map<std::string, std::shared_ptr<Registration>> subscribers_;

    mutable std::mutex descriptor_mu_;
    std::condition_variable descriptor_cv_;
    std::optional<media::StreamDescriptor> descriptor_;
    media::PacketHistory video_gop_cache_;
    bool active_{true};
};

class WebRtcSourceRegistry {
public:
    static WebRtcSourceRegistry& Instance();

    bool Register(const std::shared_ptr<PublishedWebRtcSource>& source);
    std::shared_ptr<PublishedWebRtcSource> Find(const std::string& source_id) const;
    // WHIP publisher readiness와 운영 진단용으로 현재 registry에 남아 있는 source 상태를 복사한다.
    std::vector<PublishedWebRtcSource::Snapshot> Snapshots() const;
    void Remove(const std::string& source_id);

private:
    WebRtcSourceRegistry() = default;

    mutable std::shared_mutex mu_;
    std::unordered_map<std::string, std::shared_ptr<PublishedWebRtcSource>> sources_;
};

}  // namespace ingress
