// 파일 용도: 녹화 요청·작성·작업자 종료의 고정 단계와 관측 수명을 정의한다.
#pragma once
#include "recording/shutdown_diagnostic.h"

namespace recording {
enum class ShutdownStage { Structured, WriterFinalize, WriterEos, ObservationJoin, SnapshotExpiryJoin, EventBridgeJoin, VisualWorkerJoin, HttpAcceptJoin, HttpDrain };

inline const char* ShutdownStageName(ShutdownStage stage) noexcept {
    switch (stage) {
    case ShutdownStage::Structured: return "structured";
    case ShutdownStage::WriterFinalize: return "writer-finalize";
    case ShutdownStage::WriterEos: return "writer-eos";
    case ShutdownStage::ObservationJoin: return "observation-join";
    case ShutdownStage::SnapshotExpiryJoin: return "snapshot-expiry-join";
    case ShutdownStage::EventBridgeJoin: return "event-bridge-join";
    case ShutdownStage::VisualWorkerJoin: return "visual-worker-join";
    case ShutdownStage::HttpAcceptJoin: return "http-accept-join";
    case ShutdownStage::HttpDrain: return "http-drain";
    }
    return "unknown";
}

class ShutdownPhase final {
public:
    explicit ShutdownPhase(ShutdownStage stage) : observation_(ShutdownStageName(stage)) {}
    void End() { observation_.End(); }
    ShutdownPhase(const ShutdownPhase&) = delete;
    ShutdownPhase& operator=(const ShutdownPhase&) = delete;
private:
    shutdown_probe::Scope observation_;
};
} // namespace recording
