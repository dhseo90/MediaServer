#include "ingress/analysis_session_lifecycle_application_adapter.h"
// 파일 용도: 분석 세션 attach/detach lifecycle application adapter를 구현한다.
#include <utility>

#include "analysis/analysis_query.h"

namespace ingress {
namespace {

class CanonicalAnalysisSessionLifecycleApplicationAdapter final
    : public AnalysisSessionLifecycleApplicationService {
public:
    explicit CanonicalAnalysisSessionLifecycleApplicationAdapter(
        analysis::AnalysisSessionService& service)
        : service_(service) {}

    AnalysisSessionLifecycleApplicationAttachResult Attach(
        const AnalysisSessionLifecycleApplicationRequest& request) override {
        media::IngressRequest canonical_request;
        canonical_request.protocol = request.protocol;
        canonical_request.path = request.path;
        canonical_request.query = request.query;
        canonical_request.client_id = request.client_id;
        auto result = service_.AttachAnalysisTap(
            canonical_request,
            BuildAnalysisProfileFromQuery(canonical_request.query));
        AnalysisSessionLifecycleApplicationAttachResult output;
        output.ok = result.ok;
        output.message = std::move(result.message);
        output.tap_id = std::move(result.tap_id);
        output.stream_key = std::move(result.stream_key);
        output.stream_created = result.stream_created;
        output.reused = result.reused;
        output.reuse_key = std::move(result.reuse_key);
        output.ref_count = result.ref_count;
        return output;
    }

    AnalysisSessionLifecycleApplicationDetachResult Detach(
        const std::string& tap_id) override {
        auto result = service_.DetachAnalysisTapRef(tap_id);
        AnalysisSessionLifecycleApplicationDetachResult output;
        output.ok = result.ok;
        output.removed = result.removed;
        output.tap_id = std::move(result.tap_id);
        output.reuse_key = std::move(result.reuse_key);
        output.ref_count = result.ref_count;
        return output;
    }

    bool ReleaseTap(const std::string& id, bool& removed, bool discard_idle) override {
        const auto result = service_.DetachAnalysisTapRef(id, false, discard_idle);
        removed = result.removed;
        return result.ok;
    }

private:
    analysis::AnalysisSessionService& service_;
};

}  // namespace

std::unique_ptr<AnalysisSessionLifecycleApplicationService>
MakeAnalysisSessionLifecycleApplicationAdapter(analysis::AnalysisSessionService& service) {
    return std::make_unique<CanonicalAnalysisSessionLifecycleApplicationAdapter>(service);
}

}  // namespace ingress
