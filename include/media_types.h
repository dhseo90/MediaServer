// 파일 요약: 서버 전체가 공유하는 미디어/요청 타입을 정의한다.
// 동작 요약: codec, route, source spec, track descriptor, packet, ingress request 구조체를 담는다.
// 동작 요약: core/ingress/analysis 모듈 사이의 공통 계약 역할을 한다.
#pragma once

#include <algorithm>
#include <cstdint>
#include <cstring>
#include <initializer_list>
#include <memory>
#include <utility>
#include <deque>
#include <list>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

#include "core/packet_byte_budget.h"

struct _GstBuffer;

namespace media {

struct IngressRequest {
    // 클라이언트가 MediaServer에 요청한 앞단 프로토콜/route/query/client id를 담는다.
    std::string protocol;
    std::string path;
    std::unordered_map<std::string, std::string> query;
    std::string client_id;
};

struct SourceSpec {
    // MediaServer가 원본 소스를 어떤 방식으로 읽을지 결정하는 뒷단 프로토콜 정보다.
    enum class Kind { Rtsp, File, WebRtc, Whep, Hls, Http, Youtube };
    Kind kind;
    std::string uri;
};

enum class MediaKind {
    Video,
    Audio,
    Data,
};

enum class CodecId {
    Unknown,
    VP8,
    H264,
    H265,
    AAC,
    Opus,
    PCMU,
    PCMALaw,
};

struct TrackInfo {
    std::string track_id;
    MediaKind kind{MediaKind::Video};
    CodecId codec{CodecId::Unknown};
    std::string codec_name;
    std::string caps_string;
    int clock_rate{0};
    int channels{0};
};

struct StreamDescriptor {
    // SourceWorker가 발견한 트랙 목록이다. egress는 이 정보로 appsrc caps와 변환 경로를 만든다.
    std::vector<TrackInfo> tracks;
    bool is_live{false};
};

struct SampleObservation {
    std::string source_generation;
    std::uint64_t generation_order{0};
    std::uint64_t ordinal{0};
    std::optional<std::uint64_t> pts_ns;
    std::optional<std::uint64_t> dts_ns;
    std::optional<std::uint64_t> duration_ns;
    std::string clock_process_id;
    std::int64_t mono_before_ns{0};
    std::int64_t observed_utc_ns{0};
    std::int64_t mono_after_ns{0};
    bool discont{false};
};

// payload와 Queue/GOP container storage는 별도 영역으로 구성할 수 있다.
// 같은 Budget을 주입하면 합산 상한, 서로 다른 Budget이면 각 영역 상한이다. 기본은 모두 비활성.
template<class T> using PacketAllocator = core::PacketBudgetAllocator<T, true>;
// 수신 시 완성된 AU만 읽기 전용으로 발행한다. 큐·GOP·SDK가 마지막 참조를
// 놓을 때 원래 allocator에 한 번 반환한다. 개별 작성 중인 값의 복사는 독립적이다.
class PacketPayload {
public:
    using Allocator = PacketAllocator<unsigned char>;
    using Bytes = std::vector<unsigned char, Allocator>;
    static constexpr std::size_t decoder_padding = 64;

private:
    struct ProducerKey {};
    friend bool CopyGstreamerPacketPayload(::_GstBuffer*, PacketPayload&);

public:
    class SharedBytes {
        friend class PacketPayload;
        Allocator allocator_;
        std::size_t size_;
        unsigned char* bytes_;
    public:
        SharedBytes(ProducerKey, const Allocator& allocator, std::size_t size)
            : allocator_(allocator), size_(size),
              bytes_(allocator_.AllocatePaddedBytes(size, decoder_padding)) {
            std::memset(bytes_ + size_, 0, decoder_padding);
        }
        SharedBytes(const SharedBytes&) = delete;
        SharedBytes& operator=(const SharedBytes&) = delete;
        ~SharedBytes() { allocator_.FreePaddedBytes(bytes_, size_, decoder_padding); }
        const unsigned char* data() const noexcept { return bytes_; }
        std::size_t size() const noexcept { return size_; }
    };
    using Owner = std::shared_ptr<const SharedBytes>;

    PacketPayload() = default;
    PacketPayload(const PacketPayload&) = default;
    PacketPayload(PacketPayload&&) noexcept = default;
    PacketPayload& operator=(PacketPayload&&) noexcept = default;
    PacketPayload& operator=(const PacketPayload& other) {
        if (this != &other) {
            PacketPayload next(other);
            local_.swap(next.local_);
            shared_.swap(next.shared_);
        }
        return *this;
    }
    explicit PacketPayload(const Allocator& allocator) : local_(allocator) {}
    PacketPayload(std::initializer_list<unsigned char> bytes) : local_(bytes) {}
    PacketPayload& operator=(std::initializer_list<unsigned char> bytes) {
        local_.assign(bytes);
        shared_.reset();
        return *this;
    }
    Allocator get_allocator() const noexcept { return local_.get_allocator(); }
    const Owner& shared_owner() const noexcept { return shared_; }
    std::size_t size() const noexcept { return shared_ ? shared_->size() : local_.size(); }
    std::size_t capacity() const noexcept { return shared_ ? shared_->size() : local_.capacity(); }
    bool empty() const noexcept { return size() == 0; }
    const unsigned char* data() const noexcept { return shared_ ? shared_->data() : local_.data(); }
    const unsigned char* begin() const noexcept { return data(); }
    const unsigned char* end() const noexcept { return empty() ? data() : data() + size(); }
    unsigned char operator[](std::size_t i) const noexcept { return data()[i]; }
    unsigned char& operator[](std::size_t i) { return Writable()[i]; }
    unsigned char back() const noexcept { return data()[size()-1]; }
    unsigned char* mutable_data() { return Writable().data(); }

private:
    template<class Fill>
    bool Publish(std::size_t size, Fill fill) {
        Owner ready;
        if (size) {
            auto bytes = std::allocate_shared<SharedBytes>(
                PacketAllocator<SharedBytes>{}, ProducerKey{}, get_allocator(), size);
            if (!fill(bytes->bytes_)) return false;
            ready = std::move(bytes);
        } else if (!fill(nullptr)) {
            return false;
        }
        Bytes empty_storage(get_allocator());
        local_.swap(empty_storage);
        shared_ = std::move(ready);
        return true;
    }

public:
    void clear() { local_.clear(); shared_.reset(); }
    void reserve(std::size_t count) { if (count > capacity()) Writable().reserve(count); }
    void resize(std::size_t count, unsigned char value = 0) { Writable().resize(count, value); }
    template<class Input>
    void assign(Input first, Input last) { local_.assign(first, last); shared_.reset(); }
    void assign(std::size_t count, unsigned char value) { local_.assign(count, value); shared_.reset(); }
    friend bool operator==(const PacketPayload& a, const PacketPayload& b) {
        return a.size() == b.size() && (a.data() == b.data() || a.empty() ||
               std::memcmp(a.data(), b.data(), a.size()) == 0);
    }
    friend bool operator!=(const PacketPayload& a, const PacketPayload& b) { return !(a == b); }

private:
    Bytes& Writable() {
        if (shared_) {
            local_.assign(begin(), end());
            shared_.reset();
        }
        return local_;
    }
    Bytes local_;
    Owner shared_;
};
struct PacketAllocation {
    PacketAllocator<unsigned char> payload;
    PacketAllocator<unsigned char> containers;
    // 서비스 구성은 Budget 객체도 마지막 Stream/Publisher 구성까지 보유한다.
    std::shared_ptr<core::PacketByteBudget> service_owner;
    bool validation_vp01{false};
    std::shared_ptr<core::AllocationTelemetry> telemetry;
};

struct MediaSample {
    // SourceWorker가 fan-out하는 최소 미디어 단위다. payload는 codec elementary stream 형태를 유지한다.
    MediaKind kind{MediaKind::Video};
    CodecId codec{CodecId::Unknown};
    std::string track_id;
    bool is_key_frame{false};
    std::int64_t pts{0};
    std::int64_t dts{0};
    PacketPayload payload;
    std::optional<SampleObservation> observation;
    // Recorder 구독 큐에서 video가 유실된 뒤 처음 전달하는 video에만 설정한다.
    // 원본 observation/시간/ordinal을 변경하지 않는 전달 경계의 통지다.
    bool recorder_video_discontinuity{false};
    // 분석 입력의 경계와 손상 표시는 원본 시각·녹화·송출 정책과 독립적으로 전달한다.
    bool analysis_video_discontinuity{false};
    bool analysis_video_corrupted{false};
};

using Packet = MediaSample;
using PacketHistory = std::list<Packet, PacketAllocator<Packet>>;
using PacketQueue = std::deque<Packet, PacketAllocator<Packet>>;

inline Packet MakePacket(const PacketAllocation& allocation) {
    Packet packet;
    packet.payload = PacketPayload(allocation.payload);
    return packet;
}

inline std::string ToString(SourceSpec::Kind kind) {
    switch (kind) {
        case SourceSpec::Kind::Rtsp:
            return "rtsp";
        case SourceSpec::Kind::File:
            return "file";
        case SourceSpec::Kind::WebRtc:
            return "webrtc";
        case SourceSpec::Kind::Whep:
            return "whep";
        case SourceSpec::Kind::Hls:
            return "hls";
        case SourceSpec::Kind::Http:
            return "http";
        case SourceSpec::Kind::Youtube:
            return "youtube";
    }
    return "unknown";
}

inline std::string ToString(MediaKind kind) {
    switch (kind) {
        case MediaKind::Video:
            return "video";
        case MediaKind::Audio:
            return "audio";
        case MediaKind::Data:
            return "data";
    }
    return "unknown";
}

inline std::string ToString(CodecId codec) {
    switch (codec) {
        case CodecId::Unknown:
            return "unknown";
        case CodecId::VP8:
            return "vp8";
        case CodecId::H264:
            return "h264";
        case CodecId::H265:
            return "h265";
        case CodecId::AAC:
            return "aac";
        case CodecId::Opus:
            return "opus";
        case CodecId::PCMU:
            return "pcmu";
        case CodecId::PCMALaw:
            return "pcma";
    }
    return "unknown";
}

}  // namespace media
