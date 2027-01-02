// 파일 용도: 시청자 화면 시험 서버에 외부 연결 없이 게시 중과 게시 종료 상태를 준비한다.
#include "application/media_server_application.h"
#include "core/webrtc_source_registry.h"
#include "recording/recording_completion_trace.h"

int main(int argc, char** argv) {
    for (const std::string id : {"fixture-ended", "fixture-starting", "fixture-hidden"}) {
        auto source = std::make_shared<ingress::PublishedWebRtcSource>(id);
        if (!ingress::WebRtcSourceRegistry::Instance().Register(source)) return 1;
        if (id != "fixture-starting") source->Close();
    }
    const int result = media_server::application::RunMediaServerApplication(argc, argv);
    recording::completion::FinishReceipt(result == 0);
    return result;
}
