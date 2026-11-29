// 파일 용도: 실제 Writer 파일에 V2 단언을 적용한다. V1 구현과 단언은 별도로 유지한다.
#include "recording_media_test_fixture.h"
#include "recording/recording_file_evidence.h"
#include "recording/recording_frame_proof.h"
#include "recording/recording_finalize_recovery.h"
#include <fstream>
#include <fcntl.h>
#include <unistd.h>
#include <chrono>
#include <set>
using namespace recording;
static unsigned passes=0;
static void Check(bool value,const std::string& label){if(!value)throw std::runtime_error(label);++passes;std::cout<<"PASS "<<label<<'\n';}
static void Write(const std::filesystem::path& p,const std::string& s){std::ofstream out(p,std::ios::binary);out<<s;Check(bool(out),"write owned evidence");}
static bool Verify(const std::filesystem::path& p,const RecordingSourceBindingV1& b){int fd=::open(p.c_str(),O_RDONLY|O_NOFOLLOW);std::string error;bool ok=fd>=0&&VerifyRecordingFileEvidenceFd(fd,b,&error);if(fd>=0)::close(fd);if(!ok)std::cerr<<"expected/actual verifier reason="<<error<<'\n';return ok;}
static WriterStopResult ObserveStop(GStreamerSegmentWriter& writer,const char* version) {
 const auto ns=[] {return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();};
 const auto begin=ns();const auto stopped=writer.StopObserved();const auto end=ns();
 std::cout<<"STOP_RESULT version="<<version<<" run="<<(std::getenv("MEDIA_SERVER_TEST_RUN_ID")?std::getenv("MEDIA_SERVER_TEST_RUN_ID"):"unknown")
  <<" sourceGeneration=probe-generation-a generationOrder=1 beginMonoNs="<<begin<<" returnMonoNs="<<end
  <<" outcome="<<StopOutcomeName(stopped.outcome)<<" operation_complete="<<stopped.operation_complete<<" accepted_known="<<stopped.accepted_known
  <<" acceptedPackets="<<stopped.accepted<<" finalizedSegments="<<stopped.finalized<<" cancelledBeforeAccept="<<stopped.cancelled_before_accept
  <<" durable_ready="<<stopped.durable_ready<<" catalog_applied="<<stopped.catalog_applied<<" reservation_retained="<<stopped.reservation_retained
  <<" unfinishedField=NOT_DEFINED failedCountField=NOT_DEFINED legacyPredicate="<<(stopped.operation_complete&&stopped.accepted==30&&stopped.finalized==30)<<'\n';
 return stopped;
}

enum class Proof { Absent, V1, V2 };

static void CheckWriterControl(const std::filesystem::path& directory, const std::string& name,
                               const Encoded& input, bool vp01, Proof expected, std::size_t segment_count) {
    Store store(directory / name);
    GStreamerSegmentWriter::Options options(store.root, 1000);
    options.managed_journal = &store.journal;
    options.managed_catalog = &store.catalog;
    options.managed_store_id = "probe-store";
    options.validation_file_evidence_v2 = vp01;
    GStreamerSegmentWriter writer(options);
    std::string error;
    Check(writer.Start(name, "same-input", input.descriptor, [](auto,auto,auto*){return false;}, &error),
          name + " start");
    for (const auto& packet : input.packets) writer.Push(packet, 0);
    const auto stopped = ObserveStop(writer, name.c_str());
    const auto segments = store.Segments();
    Check(stopped.outcome == StopOutcome::Completed && stopped.operation_complete && stopped.accepted_known &&
          stopped.accepted == input.packets.size() && stopped.finalized == segment_count &&
          segments.size() == segment_count, name + " accepted and finalized");
    std::size_t consumed = 0;
    for (const auto& segment : segments) {
        const auto binding = store.catalog.FindSourceBinding(segment.segment_id);
        Check(binding && ValidateRecordingSourceBindingForSegment(*binding, segment, &error),
              name + " committed source and segment binding");
        Check(binding->file_evidence.has_value() == (expected == Proof::V1) &&
              binding->file_evidence_v2.has_value() == (expected == Proof::V2), name + " proof version");
        const auto file = store.root / name / (segment.segment_id + ".mp4");
        Check(std::filesystem::file_size(file) == segment.size_bytes && segment.size_bytes > 0,
              name + " committed MP4");
        for (const auto& row : binding->samples) {
            const auto& observed = input.packets.at(consumed++).observation.value();
            Check(row.ordinal == observed.ordinal && observed.pts_ns && row.pts_ns == *observed.pts_ns,
                  name + " accepted ordinal and PTS");
        }
        if (expected == Proof::V2) {
            const auto& proof = *binding->file_evidence_v2;
            Check(Original15FrameProof(proof) && Verify(file, *binding), name + " original DTS and physical V2");
        } else if (expected == Proof::V1) {
            const auto& proof = *binding->file_evidence;
            Check(proof.version == 1 && proof.timescale == 3000 && proof.movie_timescale == 3000 &&
                  Verify(file, *binding), name + " physical V1 with equal timescales");
            auto changed = *binding;
            auto& digest = changed.file_evidence->samples.front().sample_sha256;
            digest[0] = digest[0] == 'a' ? 'b' : 'a';
            Check(ValidateRecordingFileEvidence(changed, &error), name + " forged digest remains well formed");
            const int fd = ::open(file.c_str(), O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
            Check(fd >= 0, name + " opened physical V1 negative");
            const bool accepted = VerifyRecordingFileEvidenceFd(fd, changed, &error);
            ::close(fd);
            Check(!accepted && error == "native-file-sample-mismatch", name + " forged V1 sample rejected by file");
        }
        std::cout << "PROOF_CONTROL name=" << name << " vp01=" << vp01 << " live=" << input.descriptor.is_live
                  << " segment=" << segment.segment_id << " first=" << binding->samples.front().ordinal
                  << " last=" << binding->samples.back().ordinal << " v1=" << bool(binding->file_evidence)
                  << " v2=" << bool(binding->file_evidence_v2) << " sha256=" << segment.checksum_sha256 << '\n';
    }
    Check(consumed == input.packets.size() && store.journal.Finish(&error), name + " complete prefix and close");
}

static void CheckCorruptTicketRecovery(const std::filesystem::path& directory, FinalizeReadyTicket ticket,
                                      const RecordingSourceBindingV1& damaged, const std::string& bytes,
                                      const std::vector<RecordingSegmentV2>& segments) {
    const auto& segment = *ticket.segment_v2;
    Store isolated(directory / ("recovery-negative-" + segment.segment_id));
    std::string error;
    // 원본 예약을 같은 순서로 재생해 실제 티켓의 Store와 ID, 순서를 보존한다.
    for (const auto& source : segments) {
        RecordingOrderReservationV1 order;
        Check(isolated.journal.ReserveRecordingOrder(source.store_id, source.order_request_id, source.segment_id,
              source.channel_id, &order, &error) && order.sequence == source.order_sequence,
              "recovery fixture preserves original order reservation");
        if (source.segment_id == segment.segment_id) break;
    }
    ticket.final_relative = ticket.final_relative.filename();
    ticket.partial_relative = ticket.partial_relative.filename();
    ticket.source_binding = damaged;
    ticket.segment_v2->checksum_sha256 = damaged.file_evidence_v2->file_sha256;
    Write(isolated.root / ticket.partial_relative, bytes);
    Check(WriteFinalizeReadyTicket(isolated.root, ticket, &error), "valid V2 ticket persisted with recomputed file hash");
    Check(!PublishFinalizeReady(isolated.root, ticket, &error) && error == "V2 publish에는 catalog 검증 필요",
          "direct V2 publish requires catalog");
    const auto before = isolated.journal.Replay().mutations.size();
    FinalizeRecoveryReport report;
    const bool accepted = RecoverFinalizeReadyTickets(isolated.catalog, isolated.root, &report, &error);
    Check(!accepted && report.errors == 1 && report.recovered == 0 && report.already_committed == 0 &&
          error == "publish file evidence 실제 파일 불일치", "recovery rejected by actual file verification");
    Check(!isolated.catalog.FindSegmentV2ById(segment.segment_id) &&
          !isolated.catalog.FindSourceBinding(segment.segment_id) && isolated.journal.Replay().mutations.size() == before,
          "recovery rejection leaves catalog and mutation prefix unchanged");
    const auto final = isolated.root / ticket.final_relative;
    Check(!std::filesystem::exists(final) && std::filesystem::is_regular_file(final.string() + ".finalize-ready") &&
          std::filesystem::is_regular_file(isolated.root / ticket.partial_relative),
          "recovery retains corrupt partial and ticket without publishing");
    Check(isolated.journal.Finish(&error), "recovery fixture journal close");
}

int main(int argc,char** argv){try{
 Check(argc==2,"owned root argument");gst_init(nullptr,nullptr);const std::filesystem::path suite_root=argv[1];const auto root=suite_root/"vp01";Store store(root);
 auto input=Encode(30,false,false,1280,720,15,15,"avc");
 GStreamerSegmentWriter::Options options(root,1000);options.managed_journal=&store.journal;options.managed_catalog=&store.catalog;options.managed_store_id="probe-store";options.validation_file_evidence_v2=true;
 GStreamerSegmentWriter writer(options);std::string error;Check(writer.Start("v2","v2-test",input.descriptor,[](auto,auto,auto*){return false;},&error),"V2 writer Start");
 CheckWriterControl(suite_root, "ordinary-file", input, false, Proof::V2, 2);
 // 원본 DTS 접근 단위는 유지하고 실시간 기술자만 바꿔 두 수집기를 구분한다.
 auto live = input;
 live.packets.resize(15);
 live.descriptor.is_live = true;
 CheckWriterControl(suite_root, "ordinary-live", live, false, Proof::Absent, 1);
 CheckWriterControl(suite_root, "vp01-live", live, true, Proof::V2, 1);
 // HRD 미인코딩 입력에서 mux 바이트는 유지한 채 관측된 DTS만 제거한다.
 live.packets.at(5).observation->dts_ns.reset();
 CheckWriterControl(suite_root, "vp01-no-timing", live, true, Proof::Absent, 1);
 CheckWriterControl(suite_root, "ordinary-v1", Encode(12,false,false,160,90,30,250), false, Proof::V1, 1);
 for(const auto& packet:input.packets)writer.Push(packet,0);const auto stopped=ObserveStop(writer,"V2");
 Check(stopped.outcome==StopOutcome::Completed&&stopped.operation_complete&&stopped.accepted_known&&stopped.accepted==30&&stopped.finalized==2&&stopped.cancelled_before_accept==0&&!stopped.durable_ready&&stopped.catalog_applied&&!stopped.reservation_retained,"V2 accepted packets30/finalized segments2 with completed owner");
 auto segments=store.Segments();Check(segments.size()==2,"actual two segments");std::set<std::uint64_t> prefix;std::size_t finalizedSamples=0;
 for(const auto& segment:segments){auto binding=store.catalog.FindSourceBinding(segment.segment_id);Check(binding&&binding->file_evidence_v2&&!binding->file_evidence,"separate V2 evidence issued");
  auto b=*binding;auto& e=*b.file_evidence_v2;
  std::cout<<"V2_SEGMENT id="<<segment.segment_id<<" sourceGeneration="<<b.source_generation<<" mediaGeneration="<<segment.media_epoch_id<<" samples="<<b.samples.size()<<" bytes="<<segment.size_bytes<<" sha256="<<segment.checksum_sha256<<'\n';
  for(const auto& sample:b.samples){Check(prefix.insert(sample.ordinal).second,"accepted ordinal belongs to one finalized segment");++finalizedSamples;}
  Check(ValidateRecordingSourceBindingForSegment(b,segment,&error),"actual Generation Metadata Catalog binding");
  auto generationMismatch=segment;generationMismatch.media_epoch_id+="wrong";Check(!ValidateRecordingSourceBindingForSegment(b,generationMismatch,&error),"reject metadata Generation mismatch");
  auto missingPrefix=b;missingPrefix.samples.pop_back();Check(!ValidateRecordingSourceBindingForSegment(missingPrefix,segment,&error),"reject Accepted Prefix mismatch");Check(e.timescale==1500&&e.movie_timescale==3000&&e.media_duration==1500&&e.movie_duration==3000&&e.track_duration==3000&&e.edit_duration==3000,"independent timebases literal 1-second durations");
  Check(e.samples.size()==15&&e.samples.front().native_dts==0&&e.samples.back().native_dts==1400,"actual decode/presentation timeline");for(const auto& s:e.samples)Check(s.native_duration==100&&s.native_pts==s.native_dts&&s.original_dts_ns&&!s.derived_dts_ns,"original DTS retained and sample duration 100");
  const auto file=root/"v2"/(segment.segment_id+".mp4");Check(Verify(file,b),"actual MP4 header/sample/hash readback");
  FinalizeReadyTicket ticket;ticket.segment_v2=segment;ticket.source_binding=b;ticket.final_relative=std::filesystem::relative(file,root);ticket.partial_relative=ticket.final_relative.string()+".partial.12345678-1234-4234-8234-123456789abc";
  Check(WriteFinalizeReadyTicket(root,ticket,&error),"V2 ready write");FinalizeRecoveryReport report;Check(RecoverFinalizeReadyTickets(store.catalog,root,&report,&error)&&report.already_committed==1,"V2 actual file ready recovery");
  const auto json=SerializeRecordingSourceBindingV1(b);RecordingSourceBindingV1 parsed;Check(!json.empty()&&ParseRecordingSourceBindingV1(json,&parsed,&error)&&SerializeRecordingSourceBindingV1(parsed)==json,"strict V2 roundtrip");Write(file.string()+".binding.json",json);
  auto reject=[&](const char* label,auto change){auto bad=b;change(*bad.file_evidence_v2);Check(!ValidateRecordingFileEvidenceV2(bad,&error),label);};
  reject("reject wrong movie conversion",[](auto& x){++x.movie_duration;});reject("reject wrong track conversion",[](auto& x){++x.track_duration;});reject("reject media sum",[](auto& x){++x.media_duration;});
  reject("reject version confusion",[](auto& x){x.version=1;});reject("reject source identity",[](auto& x){x.source_generation+="wrong";});
  reject("missing original DTS is UNKNOWN",[](auto& x){x.samples[0].original_dts_ns.reset();});
  reject("SPS alone cannot establish DTS",[](auto& x){auto& s=x.samples[0];s.original_dts_ns.reset();s.derived_dts_ns=s.original_pts_ns;s.derivation_method="h264-hrd-picture-timing-zero-output-delay-v1";});
  reject("original and derived DTS cannot mix",[](auto& x){x.samples[0].derived_dts_ns=x.samples[0].original_pts_ns;});
  reject("generation order mismatch",[](auto& x){++x.generation_order;});reject("original origin underflow",[](auto& x){x.samples[0].original_dts_ns=-1;});reject("negative native duration",[](auto& x){x.samples[0].native_duration=-1;});
  reject("wrong source timebase",[](auto& x){x.source_timebase_den=90000;});reject("wrong rounding rule",[](auto& x){x.conversion_rule="truncate";});
  reject("native timestamp rounding error",[](auto& x){++x.samples[0].native_pts;});reject("signed addition overflow",[](auto& x){x.samples.back().mux_duration_ns=INT64_MAX;});
  reject("native duration overflow",[](auto& x){x.samples.back().native_duration=INT64_MAX;});reject("duplicate AU order",[](auto& x){x.samples[1].ordinal=x.samples[0].ordinal;});
  auto boundary=b;boundary.samples.resize(1);auto& q=*boundary.file_evidence_v2;q.samples.resize(1);q.timescale=3;q.movie_timescale=1000;q.media_duration=1;q.track_duration=q.movie_duration=q.edit_duration=333;
  auto& a=q.samples[0];a.mux_duration_ns=166666667;a.native_duration=1;Check(ValidateRecordingFileEvidenceV2(boundary,&error),"nearest half-up above 0.5 track tick; movie 333");a.mux_duration_ns=166666666;Check(!ValidateRecordingFileEvidenceV2(boundary,&error),"below 0.5 track tick rejected with native 1");
  auto legacy=b;legacy.file_evidence_v2.reset();RecordingFileEvidenceV1 v1;v1.writer_origin_ns=e.writer_origin_ns;v1.file_size_bytes=e.file_size_bytes;v1.file_sha256=e.file_sha256;v1.timescale=1500;v1.movie_timescale=3000;v1.edit_duration=3000;v1.edit_media_time=0;
  for(const auto& a:e.samples){RecordingFileSampleEvidenceV1 x;x.ordinal=a.ordinal;x.original_pts_ns=a.original_pts_ns;x.original_dts_ns=*a.original_dts_ns;x.original_duration_ns=a.original_duration_ns;x.mux_pts_ns=a.mux_pts_ns;x.mux_dts_ns=a.mux_dts_ns;x.mux_duration_ns=a.mux_duration_ns;x.native_pts=a.native_pts;x.native_dts=a.native_dts;x.native_duration=a.native_duration;x.vcl_sha256=a.vcl_sha256;x.sample_sha256=a.sample_sha256;v1.samples.push_back(x);}legacy.file_evidence=v1;
  Check(!ValidateRecordingFileEvidence(legacy,&error),"V1 unequal timescale FAIL preserved");
  std::ifstream in(file,std::ios::binary);std::string bytes((std::istreambuf_iterator<char>(in)),{});auto at=bytes.find("stts");Check(at!=std::string::npos&&at+20<=bytes.size(),"real stts located");bytes[at+19]^=1;
  auto corrupt=root/(segment.segment_id+"-bad-stts.mp4");Write(corrupt,bytes);auto bad=b;gchar* hash=g_compute_checksum_for_data(G_CHECKSUM_SHA256,reinterpret_cast<const guchar*>(bytes.data()),bytes.size());bad.file_evidence_v2->file_sha256=hash;g_free(hash);Check(!Verify(corrupt,bad),"actual STTS mutation rejected after recomputing file hash");
  auto truncated=bytes.substr(0,bytes.size()/2);const auto truncatedPath=root/(segment.segment_id+"-truncated.mp4");Write(truncatedPath,truncated);auto incomplete=b;incomplete.file_evidence_v2->file_size_bytes=truncated.size();hash=g_compute_checksum_for_data(G_CHECKSUM_SHA256,reinterpret_cast<const guchar*>(truncated.data()),truncated.size());incomplete.file_evidence_v2->file_sha256=hash;g_free(hash);Check(!Verify(truncatedPath,incomplete),"incomplete MP4 rejected with matching truncated hash/size");
  CheckCorruptTicketRecovery(suite_root,ticket,bad,bytes,segments);

 }
 Check(finalizedSamples==30&&prefix.size()==30&&*prefix.begin()==1&&*prefix.rbegin()==30,"accepted30 equals exact finalized sample prefix1..30");
 // 파일시스템 게시 충돌 시 먼저 확정된 세그먼트를 보존하고 두 번째 세그먼트를 거부한다.
 {Store failure(suite_root/"finalize-failure");auto failureOptions=options;failureOptions.storage_root=failure.root;failureOptions.managed_journal=&failure.journal;failureOptions.managed_catalog=&failure.catalog;
  GStreamerSegmentWriter failing(failureOptions);Check(failing.Start("v2-fail","failure",input.descriptor,[](auto,auto,auto*){return false;},&error),"failure writer Start");
  for(const auto& packet:input.packets)failing.Push(packet,0);std::filesystem::path partial;
  for(const auto& entry:std::filesystem::directory_iterator(failure.root/"v2-fail"))if(entry.path().filename().string().find(".partial.")!=std::string::npos)partial=entry.path();
  Check(!partial.empty(),"owned unfinalized MP4 exists");const auto value=partial.string();const std::filesystem::path blocked=value.substr(0,value.find(".partial."));Check(std::filesystem::create_directory(blocked),"owned destination collision");
  const auto failed=ObserveStop(failing,"V2-finalize-failure");Check(failed.operation_complete&&failed.outcome==StopOutcome::Failed&&failed.accepted==30&&failed.finalized==1,"explicit finalization failure packet30/segment1");
  Check(std::filesystem::is_directory(blocked)&&failure.Segments().size()==1,"failed publish preserves destination and committed prefix");Check(failure.journal.Finish(&error),"failed store closed");}
 Check(store.journal.Finish(&error),"journal finalization");std::cout<<"PASS total="<<passes<<'\n';return 0;
}catch(const std::exception& e){std::cerr<<"FAIL "<<e.what()<<'\n';return 1;}}
