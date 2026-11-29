// 파일 용도: HTTP에서 녹화 검색의 준비·송신·종료 관측을 제품 응답과 독립적으로 연결한다.
#pragma once
#include <optional>
#include "recording/recording_blocker_observation.h"
#include "recording/recording_operation_trace.h"
#include "recording/recording_search_diagnostic.h"
#include "recording/recording_shutdown_phase.h"

namespace ingress {
class RecordingHttpObservation final {
public:
    static bool SearchEnabled() noexcept { return recording::SearchDiagnostic::Enabled(); }
    RecordingHttpObservation(std::string_view search_id, bool visual)
        : search_(search_id), visual_(visual), whole_("http-parsed-through-send", visual) {}
    static bool AccessEnabled() noexcept { return recording::BlockerRequestObservation::Enabled(); }
    void BeginAccess(std::string id) { access_.emplace(std::move(id)); }
    void Authenticated(bool ok) { access_->Authenticated(ok); }
    void Access(bool granted) { access_->Access(granted); }
    void AccessPrepared(int code) { access_->Prepared(code); }
    auto Handler() const { return recording::latency::VisualPhase("http-auth-handler", visual_); }
    auto Sending() const { return recording::latency::VisualPhase("http-send", visual_); }
    void Prepared(int code) noexcept { search_.Prepared(code); }
    void SendBegin() noexcept { search_.SendBegin(); }
    void SendEnd(bool sent) noexcept { search_.SendEnd(sent); }
    void End() noexcept { search_.End(); }
private:
    recording::SearchDiagnostic::HttpRequest search_;
    std::optional<recording::BlockerRequestObservation> access_;
    bool visual_;
    recording::latency::VisualPhase whole_;
};

class RecordingHttpDrainObservation final {
public:
    static void BeforeClose(unsigned flights) { recording::shutdown_probe::Emit("http-flights","before-close",0,flights); }
    static void Closed() {
        recording::shutdown_probe::Emit("http-admission","closed");
        BlockerPhase("admission-closed");
    }
    static void Drained(unsigned flights) {
        recording::shutdown_probe::Emit("http-flights","after-drain",0,flights);
        BlockerPhase("requests-drained");
    }
    static auto AcceptJoin() { return recording::ShutdownPhase(recording::ShutdownStage::HttpAcceptJoin); }
    static auto Drain() { return recording::ShutdownPhase(recording::ShutdownStage::HttpDrain); }
private:
    static void BlockerPhase(const char* phase) {
        const char* p=std::getenv("MEDIA_SERVER_VERIFY_MULTIFINALIZE_BLOCKERS");
        if (p && std::strcmp(p,"1")==0)
            std::fprintf(stderr,"[blocker-stop] {\"phase\":\"%s\",\"ns\":%llu}\n",
                phase,static_cast<unsigned long long>(recording::latency::Now()));
    }
};
} // namespace ingress
