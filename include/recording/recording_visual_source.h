// 파일 용도: 기존 녹화 증명과 영상 색인 문서를 연결하는 내부 adapter.
#pragma once
#include "analysis/siglip2_encoder.h"
#include "recording/recording_search_reader.h"
#include "recording/visual_search_index.h"
#include "recording/visual_frame_decoder.h"
#include <functional>
#include <map>
namespace recording {
struct VisualSnapshotEvent {
    std::string event_id,channel_id,stream_epoch_id;
};
class RecordingVisualSource {
public:
    RecordingVisualSource(RecordingCatalog& catalog,RecordingReadService& reader,std::string snapshots={})
        :catalog_(catalog),reader_(reader),snapshots_(std::move(snapshots)){}
    bool CollectSnapshots(const std::vector<VisualSnapshotEvent>& event_channels,
        std::vector<VisualSearchDocument>*,std::map<std::string,VisualSourceCoverage>*,std::string*,
        const std::function<bool()>& cancelled={},VisualBuildReservation* work=nullptr) const;
    bool SnapshotMatchesEvent(const VisualSearchDocument&,const std::string& event_epoch,std::string* error = nullptr) const;
    // 지원하지 않는 구형/무증명 원본은 채널별 수로 명시한다. 용량 초과에서 부분 결과를 내지 않는다.
    bool Collect(const std::vector<std::string>& channels,unsigned sample_period_seconds,
        std::vector<VisualSearchDocument>*,std::map<std::string,VisualSourceCoverage>*,
        std::string* error,const std::function<bool()>& cancelled={},VisualBuildReservation* work=nullptr) const;
    using PreparedSource=RecordingSearchReader::PreparedSource;
    // 단일 Rebuild의 동기 인계 값. 외부 생성/복사 불가, 소비 시 성공/실패 모두 해제한다.
    class PreparedImage {
        friend class RecordingVisualSource;
        PreparedImage()=default;
        SearchModelResidency::Reservation metadata_memory_,rgb_memory_;
        const RecordingVisualSource* source_{};
        VisualSearchDocument identity_;
        std::shared_ptr<const ResolvedRecordingMedia> hold_;
        VisualRgbFrame frame_;
    public:
        PreparedImage(const PreparedImage&)=delete;
        PreparedImage& operator=(const PreparedImage&)=delete;
        std::size_t rgb_bytes()const{return frame_.rgb.size();}
    };
    // 단일 rebuild에서만 소유한다. 마지막 원본 hold와 선택적 RGB 추론 결과를 함께 반환한다.
    class IndexBuild {
        friend class RecordingVisualSource;
        struct Table;
        SearchModelResidency::Reservation table_memory_;
        std::unique_ptr<Table> table_;
        std::size_t reused_=0,computed_=0;
        std::unique_ptr<PreparedSource> last_;
        const analysis::Siglip2Encoder& encoder_;
    public:
        IndexBuild(SearchModelResidency&,const analysis::Siglip2Encoder&);
        ~IndexBuild();
    };
    std::unique_ptr<PreparedImage> PrepareIndexImage(const VisualSearchDocument&,IndexBuild&,
        std::string*,const std::function<bool()>&) const;
    std::unique_ptr<PreparedImage> PrepareImage(const VisualSearchDocument&,std::string*,
        const std::function<bool()>& cancelled={},const PreparedSource* prepared=nullptr) const;
    bool EncodePreparedImage(VisualSearchDocument*,std::unique_ptr<PreparedImage>,analysis::Siglip2Encoder&,
        std::string*,const std::function<bool()>& cancelled={},const VisualBuildReservation* candidate=nullptr,IndexBuild* build=nullptr) const;
    bool Encode(VisualSearchDocument*,analysis::Siglip2Encoder&,std::string* error,
        const std::function<bool()>& cancelled={},const PreparedSource* prepared=nullptr) const;
    // 원본 hash/sample과 현재 파일 재생을 확인한다. 성공 FD가 caller 반환/추출 동안 보존 보호한다.
    bool Resolve(const VisualSearchDocument&,SearchSeekTarget*,std::unique_ptr<ResolvedRecordingMedia>*,std::string*,
        const std::function<bool()>& cancelled = {},
        std::chrono::steady_clock::time_point deadline = std::chrono::steady_clock::time_point::max()) const;
    std::unique_ptr<PreparedSource> Prepare(const VisualSearchDocument&,std::string*,const std::function<bool()>&,
        std::chrono::steady_clock::time_point,bool index_build=false) const;
    std::unique_ptr<PreparedSource> PrepareResolved(const VisualSearchDocument&,SearchSeekTarget*,std::string*,
        const std::function<bool()>&,std::chrono::steady_clock::time_point) const;
    bool ResolvePrepared(const VisualSearchDocument&,const PreparedSource&,SearchSeekTarget*,std::string*,
        const std::function<bool()>&,std::chrono::steady_clock::time_point) const;
    bool ConfirmRetiredSource(const VisualSearchDocument& doc) const;
    bool IsDeleted(const VisualSearchDocument& doc) const { return catalog_.IsDeletedSegmentId(doc.segment_id); }
    static bool SelectSamples(const RecordingSegmentV2&,const RecordingSourceBindingV1&,unsigned period_seconds,
        std::vector<VisualSearchDocument>*,std::string* error,std::optional<std::int64_t> previous_pts={});
private:
    std::unique_ptr<PreparedImage> PrepareImageImpl(const VisualSearchDocument&,std::string*,
        const std::function<bool()>&,const PreparedSource*,const SearchSeekTarget*) const;
    bool IsRetiringSource(const VisualSearchDocument&) const;
    RecordingCatalog& catalog_;RecordingReadService& reader_;
    std::string snapshots_;
    static std::optional<std::int64_t> SampleUtc(const RecordingSegmentV2&,std::int64_t);
    bool CurrentDocument(const VisualSearchDocument&,std::string*) const;
    bool SnapshotDocument(const std::string& event,const std::string& channel,VisualSearchDocument*,std::string*) const;
    bool PrepareSnapshotImage(const VisualSearchDocument&,PreparedImage*,std::string*,const std::function<bool()>&) const;
};
} // namespace recording
