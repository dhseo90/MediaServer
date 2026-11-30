// 파일 용도: 서비스 생성 전 패킷 용량·세대 설정값의 계약을 정의한다.
#pragma once
#include <cstdint>
#include <optional>

namespace core {
struct PacketAdmissionOptions {
    // 미지정=비활성, 명시적 0=모든 양수 allocation 거부. RSS 상한이 아니다.
    std::optional<std::uint64_t> global_capacity_bytes;
    std::uint64_t generation{1};
    // 운영 loader/env는 이 값을 설정하지 않는다. 명시적 검증 composition 전용.
    bool validation_vp01{false};
    static PacketAdmissionOptions ValidationProfile01() { return {33554432, 1, true}; }
};
} // namespace core
