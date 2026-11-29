#pragma once
// 파일 용도: 내부 녹화 file_evidence 발급/재검증. unsupported는 기존 녹화를 실패시키지 않는다.
#include "recording/recording_contracts.h"
#include "recording/segment_writer.h"
#include <filesystem>
#include <memory>
#include <functional>
typedef struct _GstElement GstElement;
typedef struct _GstCaps GstCaps;
namespace recording {
// VP01 내부 관측용 weak notification은 SDK 소유자나 버퍼의 수명을 연장하지 않는다.
struct RecordingTimestampLifetime {std::uint64_t owners_created,owners_destroyed,input_buffers,output_buffers,buffer_observations,buffers_destroyed,max_inflight;};
RecordingTimestampLifetime RecordingTimestampLifetimeSnapshot() noexcept;
void ObserveRecordingTimestampOwner(GstElement*) noexcept;
class RecordingFileEvidenceCollector {
public:
    explicit RecordingFileEvidenceCollector(std::int64_t origin);
    ~RecordingFileEvidenceCollector();
    RecordingFileEvidenceCollector(const RecordingFileEvidenceCollector&)=delete;
    bool Attach(GstElement* parser,const GstCaps* input_caps) noexcept;
    void EnableOriginal15IfQualified(const GstCaps*) noexcept;
    std::optional<RecordingFileEvidenceV1> FinishRecording(const std::filesystem::path&,const RecordingSourceBindingV1&,
        std::uint64_t,const std::string&,std::string*,std::optional<RecordingFileEvidenceV2>*) noexcept;
    void Accept(const media::Packet&) noexcept;
    std::optional<RecordingFileEvidenceV1> Finish(const std::filesystem::path&,const RecordingSourceBindingV1&,
        std::uint64_t bytes,const std::string& sha256,std::string* reason) noexcept;
private:
    friend class RecordingFileEvidenceCollectorV2;
    bool AttachAt(GstElement* parser,const GstCaps* input_caps,GstElement* mux_upstream) noexcept;
    struct Impl;std::unique_ptr<Impl> impl_;
};
class RecordingFileEvidenceCollectorV2 {
public:
    explicit RecordingFileEvidenceCollectorV2(std::int64_t origin);
    ~RecordingFileEvidenceCollectorV2();
    bool Attach(GstElement* parser,const GstCaps* input_caps,GstElement* timestamper=nullptr,GstElement* normalizer=nullptr) noexcept;
    void Accept(const media::Packet&) noexcept;
    std::optional<RecordingFileEvidenceV2> Finish(const std::filesystem::path&,const RecordingSourceBindingV1&,
        std::uint64_t bytes,const std::string& sha256,std::string* reason) noexcept;
private:
    struct Impl;std::unique_ptr<Impl> impl_;
};
// fd는 호출자가 안전한 부모 경로/파일 identity에 결박한다. 내용 I/O는 catalog mutex 밖에서 호출한다.
bool VerifyRecordingFrameProofFd(int fd,const RecordingSourceBindingV1&,std::string* error,const std::function<bool()>& cancelled = {});
bool VerifyRecordingFileEvidenceFd(int fd,const RecordingSourceBindingV1&,std::string* error,const std::function<bool()>& cancelled = {});
}
