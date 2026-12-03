// 파일 용도: 카탈로그 snapshot을 검색 모델로 연결하고 잠금 밖에서 원본 참조를 해석한다.
#pragma once
#include "recording/recording_read_service.h"
#include "recording/recording_search_source.h"
#ifdef RECORDING_SEARCH_TESTING
#include "recording/recording_search_capture_test_hooks.h"
#endif
#include "recording/recording_search_precedence.h"

namespace recording {


struct SearchSeekTarget {
    double seconds{0}, frame_duration_seconds{0};
    std::uint64_t sample_ordinal{0};
    std::string basis;
};
struct TimelineSeekTarget {
    RecordingLocationCandidate location;
    SearchSeekTarget target;
    std::string source_id, checksum_sha256;
    std::shared_ptr<const ResolvedRecordingMedia> media;
};
class RecordingSearchReader {
public:
    RecordingSearchReader(RecordingCatalog& catalog, RecordingReadService& reader)
        : catalog_(catalog), reader_(reader) {}
    // 호출자는 channels 전체를 권한 검사한 뒤 호출한다. 실패 시 output과 previous는 불변이다.
    bool Refresh(const std::vector<std::string>& channels,
                 const std::shared_ptr<const RecordingSearchModel>& previous,
                 std::shared_ptr<const RecordingSearchModel>* output,
                 std::string* error, SearchModelLimits limits = {}, bool include_observations = true, SearchSourceBatch* retry_capture = nullptr) const;
    bool WithPlayback(const RecordingSearchModel&, const RecordingSearchQuery&,
        std::shared_ptr<const RecordingSearchModel>*, std::string* error, SearchModelLimits limits = {}) const;
    // 무후보이며 이미 원본 ns 축인 recording-only 모델은 같은 불변 소유권을 게시한다.
    bool WithPlayback(const std::shared_ptr<const RecordingSearchModel>&, const RecordingSearchQuery&,
        std::shared_ptr<const RecordingSearchModel>*, std::string* error, SearchModelLimits limits = {}) const;
    bool DerivedSeek(const std::string& channel, const std::string& job,
        const std::string& original_segment, const std::string& output_segment,
        std::int64_t original_ns, SearchSeekTarget*, std::string* error) const;
    // 호출자가 채널 권한을 확인한다. 성공한 결과가 검증한 파일과 재생 hold를 함께 소유한다.
    bool TimelineSeek(const std::string& channel, std::int64_t utc_ns, TimelineSeekTarget*, std::string* error,
        const std::function<bool()>& cancelled = {},
        std::chrono::steady_clock::time_point deadline = std::chrono::steady_clock::time_point::max()) const;
    bool SourceSeek(const std::string& channel, const std::string& segment,
        std::int64_t media_pts, std::int32_t time_base_num, std::int32_t time_base_den,
        SearchSeekTarget*, std::string* error, const ResolvedRecordingMedia* verified_media = nullptr,
        const std::function<bool()>& cancelled = {},
        std::chrono::steady_clock::time_point deadline = std::chrono::steady_clock::time_point::max()) const;
    // 전체 물리/native 검증에 성공한 요청 내 증명이다. 외부에서 미검증 객체를 만들 수 없다.
    class PreparedSource {
    public:
        ~PreparedSource();
        PreparedSource(const PreparedSource&)=delete;
        PreparedSource& operator=(const PreparedSource&)=delete;
        bool Matches(const std::string& channel,const std::string& segment,const std::string& media_sha256) const;
        bool MatchesFrame(std::int64_t pts,const std::string& sha256) const;
        std::size_t retained_bytes() const;
        std::shared_ptr<const ResolvedRecordingMedia> Hold() const;
    private:
        friend class RecordingSearchReader;
        struct Impl;
        explicit PreparedSource(std::unique_ptr<Impl>);
        std::unique_ptr<Impl> impl_;
        std::size_t diagnostic_bytes_{0};
    };
    std::unique_ptr<PreparedSource> PrepareSource(const std::string& channel,const std::string& segment,
        std::string* error,const std::function<bool()>& cancelled = {},
        std::chrono::steady_clock::time_point deadline = std::chrono::steady_clock::time_point::max(),bool* retirement_candidate=nullptr) const;
    // 최초 준비의 최종 현재성 검사와 같은 호출에서 정확한 frame seek를 만든다.
    // 이후 사용은 SourceSeekPrepared로 다시 현재성을 확인한다.
    std::unique_ptr<PreparedSource> PrepareSourceAndSeek(const std::string& channel,const std::string& segment,
        const std::string& media_sha256,std::int64_t original_ns,const std::string& frame_sha256,
        SearchSeekTarget*,std::string*,const std::function<bool()>&,
        std::chrono::steady_clock::time_point,bool* retirement_candidate=nullptr) const;
    bool SourceSeekPrepared(const PreparedSource&,std::int64_t media_pts,std::int32_t time_base_num,
        std::int32_t time_base_den,SearchSeekTarget*,std::string* error,
        const std::function<bool()>& cancelled = {},
        std::chrono::steady_clock::time_point deadline = std::chrono::steady_clock::time_point::max()) const;
    bool PlaybackCandidates(const RecordingSearchModel&, const RecordingSearchQuery&,
        std::vector<SearchPlaybackCandidate>*, std::string* error,SearchSourceBatch* proof = nullptr) const;
    // 새 검색마다 호출한다. 카탈로그 revision과 별개인 이벤트 사실을 재사용하지 않는다.
    static bool WithEventFacts(const RecordingSearchModel& source,
        std::shared_ptr<const RecordingSearchModel>* output, std::string* error,
        SearchModelLimits limits = {}, const RecordingSearchQuery* query = nullptr);
private:
    bool RefreshImpl(const std::vector<std::string>& channels,
        const std::shared_ptr<const RecordingSearchModel>& previous,
        std::shared_ptr<const RecordingSearchModel>* output, std::string* error,
        SearchModelLimits limits, bool include_observations,
        SearchSourceBatch* retry_capture, bool allow_document_sharing) const;
    bool WithPlaybackImpl(const RecordingSearchModel&, const RecordingSearchQuery&,
        std::shared_ptr<const RecordingSearchModel>*, std::string*, SearchModelLimits,
        const std::shared_ptr<const RecordingSearchModel>*) const;
    std::unique_ptr<PreparedSource> PrepareSourceImpl(const std::string&,const std::string&,std::string*,
        const std::function<bool()>&,std::chrono::steady_clock::time_point,
        const std::string*,std::int64_t,const std::string*,SearchSeekTarget*,bool* retirement_candidate=nullptr,
        bool retain_full_evidence=false) const;
    RecordingCatalog& catalog_;
    RecordingReadService& reader_;
};
} // namespace recording
