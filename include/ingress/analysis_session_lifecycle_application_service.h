#pragma once
// 파일 용도: 분석 세션 lifecycle용 transport-neutral application service 계약을 선언한다.
#include <cstddef>
#include <string>
#include <unordered_map>

namespace ingress {

struct AnalysisSessionLifecycleApplicationRequest {
    std::string protocol;
    std::string path;
    std::unordered_map<std::string, std::string> query;
    std::string client_id;
};

struct AnalysisSessionLifecycleApplicationAttachResult {
    bool ok{false};
    std::string message;
    std::string tap_id;
    std::string stream_key;
    bool stream_created{false};
    bool reused{false};
    std::string reuse_key;
    std::size_t ref_count{0};
};

struct AnalysisSessionLifecycleApplicationDetachResult {
    bool ok{false};
    bool removed{false};
    std::string tap_id;
    std::string reuse_key;
    std::size_t ref_count{0};
};

class AnalysisSessionLifecycleApplicationService {
public:
    virtual ~AnalysisSessionLifecycleApplicationService() = default;

    virtual AnalysisSessionLifecycleApplicationAttachResult Attach(
        const AnalysisSessionLifecycleApplicationRequest& request) = 0;
    virtual AnalysisSessionLifecycleApplicationDetachResult Detach(
        const std::string& tap_id) = 0;
    virtual bool ReleaseTap(const std::string& id, bool& removed, bool discard_idle) {
        (void)discard_idle;
        const auto result = Detach(id);
        removed = result.removed;
        return result.ok;
    }
};

}  // namespace ingress
