#pragma once // 파일 용도: 미디어 서버 애플리케이션의 시작·종료와 검증 진입점을 선언한다.
#include <memory>
#include "app_config.h"
namespace core { class PacketAdmissionService; class StreamRegistry; class SessionManager; }
namespace analysis { class AnalysisSessionService; }
namespace recording { class RecordingSessionService; class RecordingCatalog; }
namespace media_server::application {
struct ValidationContext {
    core::StreamRegistry& registry;
    core::SessionManager& sessions;
    analysis::AnalysisSessionService& analysis;
    recording::RecordingSessionService& recording;
    recording::RecordingCatalog& catalog;
    std::shared_ptr<core::PacketAdmissionService> admission;
};
class ValidationController {
public:
    virtual ~ValidationController() = default;
    virtual void Ready(ValidationContext&) = 0;
    virtual bool Tick(ValidationContext&) = 0; // false: orderly shutdown, not success override.
    virtual void Stopping(ValidationContext&) = 0;
};
int RunMediaServerApplication(int argc, char** argv);
// 검증 실행 파일이 이 진입점을 직접 호출한다. 일반 CLI에는 VP01 선택 경로가 없다.
int RunMediaServerValidationApplication(int argc, char** argv, ValidationController& controller);
}
