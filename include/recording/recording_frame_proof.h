#pragma once
// 파일 용도: V2 녹화 프레임 증명의 수락 조건을 정의한다.
#include "recording/recording_contracts.h"
#include <algorithm>

namespace recording {
// V2 소비자를 위한 추가 수락 조건이다. 결속 정보와 실제 파일은
// 각각 기존 검증기로 독립 확인한다.
inline bool Original15FrameProof(const RecordingFileEvidenceV2& e) {
    if (e.version != 2 || e.profile != "gst-qtmux-1.28.1-hrd-v2" ||
        e.movie_timescale != 3000 || e.timescale != 1500 || e.edit_media_time != 0 ||
        e.samples.empty() || e.samples.size() > 4096) return false;
    for (std::size_t i = 0; i < e.samples.size(); ++i) {
        const auto& s = e.samples[i];
        if (!s.original_dts_ns || *s.original_dts_ns != s.original_pts_ns || s.derived_dts_ns ||
            s.native_pts != s.native_dts || s.native_duration != 100 ||
            (i && (s.ordinal <= e.samples[i-1].ordinal || s.ordinal - e.samples[i-1].ordinal != 1)))
            return false;
    }
    return true;
}

inline bool HasFrameProof(const RecordingSourceBindingV1& b) {
    if (b.file_evidence) return !b.file_evidence_v2;
    return b.file_evidence_v2 && Original15FrameProof(*b.file_evidence_v2);
}

// 같은 불변 결속 정보로 HasFrameProof를 확인한 뒤에만 호출한다.
template<class F>
decltype(auto) VisitFrameProof(const RecordingSourceBindingV1& b, F&& f) {
    if (b.file_evidence) return f(*b.file_evidence);
    return f(b.file_evidence_v2.value());
}
inline bool MatchesFrameProof(const RecordingSourceBindingV1& b,std::int64_t pts,const std::string& hash) {
    return VisitFrameProof(b,[&](const auto& proof) {
        return std::count_if(proof.samples.begin(),proof.samples.end(),[&](const auto& sample) {
            return sample.original_pts_ns==pts && sample.sample_sha256==hash;
        })==1;
    });
}
} // namespace recording
