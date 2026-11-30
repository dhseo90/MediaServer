// 파일 용도: RTSP 녹화 입력에서 원본 DTS 증거의 V2 결속을 확인한다.
#include "recording_media_test_fixture.h"
#include "recording/recording_file_evidence.h"
#include "recording/recording_dts_evidence_v2.h"
#include <fstream>
#include <fcntl.h>
#include <unistd.h>
#include <set>
using namespace recording;
static unsigned checks=0;
static void Check(bool ok,const std::string& what){if(!ok)throw std::runtime_error(what);++checks;std::cout<<"PASS "<<what<<'\n';}
struct Result {std::vector<RecordingSourceBindingV1> bindings;std::size_t samples=0,qualified=0;WriterStopResult stop;};
static Result Write(const Encoded& input,const std::filesystem::path& root){
 Store store(root);GStreamerSegmentWriter::Options o(root,1000);o.validation_file_evidence_v2=true;o.managed_journal=&store.journal;o.managed_catalog=&store.catalog;o.managed_store_id="probe-store";
 GStreamerSegmentWriter writer(o);std::string error;Check(writer.Start("r03","r03-dts",input.descriptor,[](auto,auto,auto*){return false;},&error),"actual Writer start");
 for(const auto& p:input.packets)writer.Push(p,0);Result out;out.stop=writer.StopObserved();
 for(const auto& segment:store.Segments()){auto b=store.catalog.FindSourceBinding(segment.segment_id);Check(bool(b),"Catalog binding exists");out.samples+=b->samples.size();
  if(b->file_evidence_v2){const auto file=root/"r03"/(segment.segment_id+".mp4");const int fd=::open(file.c_str(),O_RDONLY|O_NOFOLLOW);Check(fd>=0,"actual MP4 open");const bool valid=VerifyRecordingFileEvidenceFd(fd,*b,&error);::close(fd);Check(valid,"actual MP4 size/hash/timeline readback: "+error);out.qualified+=b->samples.size();
   std::ofstream evidence(file.string()+".binding.json");evidence<<SerializeRecordingSourceBindingV1(*b);Check(bool(evidence),"save exact source/native binding");
   const auto& e=*b->file_evidence_v2;const auto& first=e.samples.front();const auto& last=e.samples.back();
   std::cout<<"DTS_BINDING generation="<<b->source_generation<<" order="<<b->generation_order<<" ordinalFirst="<<first.ordinal<<" ordinalLast="<<last.ordinal<<" samples="<<e.samples.size()<<" originalDts="<<(first.original_dts_ns?"PRESENT":"ABSENT")<<" originalPts="<<first.original_pts_ns<<" derivedDts="<<first.derived_dts_ns.value_or(-1)<<" muxDts="<<first.mux_dts_ns<<" duration="<<first.mux_duration_ns<<" sourceTimebase=1/1000000000 muxTimebase=1/1000000000 mediaScale="<<e.timescale<<" movieScale="<<e.movie_timescale<<" mediaDuration="<<e.media_duration<<" movieDuration="<<e.movie_duration<<" method="<<first.derivation_method<<'\n';
  }out.bindings.push_back(*b);
 }
 Check(store.journal.Finish(&error),"Journal close");return out;
}
int main(int argc,char** argv){try{
 Check(argc==2,"owned root");gst_init(nullptr,nullptr);const std::filesystem::path root=argv[1];
 auto input=Encode(30,false,false,1280,720,15,15,"avc",true);for(auto& p:input.packets)p.observation->dts_ns.reset();
 auto good=Write(input,root/"qualified");Check(good.stop.outcome==StopOutcome::Completed&&good.stop.operation_complete&&good.stop.accepted==30&&good.stop.finalized==2&&good.samples==30&&good.qualified==30,"SDK missing-DTS actual30AU/two finalized MP4s");
 const auto baseline=RecordingTimestampLifetimeSnapshot();Check(baseline.input_buffers==30&&baseline.output_buffers==30&&baseline.max_inflight==1&&baseline.owners_created==baseline.owners_destroyed&&baseline.buffer_observations==baseline.buffers_destroyed,"VP01 no-reorder SDK: max one in-flight AU, zero retained after EOS");
 std::set<std::uint64_t> prefix;
 for(const auto& b:good.bindings){const auto& e=*b.file_evidence_v2;Check(e.profile==dts_v2::kSdkProfile&&!e.pps_hex.empty(),"exact SDK profile and actual PPS");Check(e.timescale==1500&&e.movie_timescale==3000&&e.media_duration==1500&&e.movie_duration==3000,"literal one second in two timebases");
  for(const auto& s:e.samples){Check(!s.original_dts_ns&&s.derived_dts_ns&&s.derivation_method==dts_v2::kSdkMethod&&*s.derived_dts_ns==s.original_pts_ns&&s.mux_dts_ns==*s.derived_dts_ns-e.writer_origin_ns&&s.mux_pts_ns==s.mux_dts_ns&&s.native_pts==s.native_dts,"original ABSENT + proven SDK/mux/native equality");Check(prefix.insert(s.ordinal).second,"unique accepted AU");}
  std::string error;RecordingSourceBindingV1 parsed;auto bytes=SerializeRecordingSourceBindingV1(b);Check(ParseRecordingSourceBindingV1(bytes,&parsed,&error)&&SerializeRecordingSourceBindingV1(parsed)==bytes,"SDK V2 strict JSON readback");
  auto reject=[&](const char* name,auto mutate){auto bad=b;mutate(*bad.file_evidence_v2);Check(!ValidateRecordingFileEvidenceV2(bad,&error),name);};
  reject("reject missing timing evidence",[](auto& e){e.samples[0].timing_sei_hex.clear();});
  reject("reject original/derived mixing",[](auto& e){e.samples[0].original_dts_ns=e.samples[0].original_pts_ns;});
  reject("reject AU decode order",[](auto& e){std::swap(e.samples[0],e.samples[1]);});
  reject("reject PTS nonmonotonicity",[](auto& e){e.samples[1].original_pts_ns=e.samples[0].original_pts_ns;});
  reject("reject source Generation mixing",[](auto& e){e.source_generation+="wrong";});
  reject("reject insufficient SPS",[](auto& e){e.sps_hex="6742001f";});
  reject("reject PPS type mismatch",[](auto& e){e.pps_hex="6780";});
  reject("reject Mux/Evidence DTS mismatch",[](auto& e){++e.samples[0].mux_dts_ns;});
  reject("reject Timestamp underflow",[](auto& e){e.writer_origin_ns=e.samples[0].original_pts_ns+1;});
  reject("reject Timestamp overflow",[](auto& e){e.samples.back().mux_duration_ns=INT64_MAX;});
  reject("reject source timebase",[](auto& e){e.source_timebase_den=90000;});
  reject("reject duration timebase conversion",[](auto& e){++e.movie_duration;});
 }
 Check(prefix.size()==30&&*prefix.begin()==1&&*prefix.rbegin()==30,"exact accepted prefix1..30");
 auto noTiming=Encode(15,false,false,1280,720,15,15,"avc",false);for(auto& p:noTiming.packets)p.observation->dts_ns.reset();auto unknown=Write(noTiming,root/"no-hrd");Check(unknown.qualified==0,"actual missing HRD remains UNKNOWN despite SDK output");
 auto bframes=Encode(15,true,false,1280,720,15,15,"avc",true);for(auto& p:bframes.packets)p.observation->dts_ns.reset();auto unsupported=Write(bframes,root/"bframes");Check(unsupported.qualified==0,"actual B-frame/reordering cannot qualify VP01 derivation");
 auto broken=input;broken.packets[9].observation->discont=true;auto separated=Write(broken,root/"discontinuity");Check(separated.samples<30&&separated.stop.accepted==separated.samples,"actual discontinuity preserves accepted prefixes without bridging missing AU");
 const auto life=RecordingTimestampLifetimeSnapshot();std::cout<<"TIMESTAMP_OWNER created="<<life.owners_created<<" destroyed="<<life.owners_destroyed<<" input="<<life.input_buffers<<" output="<<life.output_buffers<<" bufferObserved="<<life.buffer_observations<<" bufferDestroyed="<<life.buffers_destroyed<<" maxInFlight="<<life.max_inflight<<'\n';
 Check(life.owners_created>0&&life.owners_created==life.owners_destroyed&&life.buffer_observations==life.buffers_destroyed&&life.input_buffers==life.output_buffers,"actual EOS/Stop SDK owners and buffers all returned");
 std::cout<<"PASS total="<<checks<<'\n';return 0;
}catch(const std::exception& e){const auto x=RecordingTimestampLifetimeSnapshot();std::cerr<<"TIMESTAMP_OWNER created="<<x.owners_created<<" destroyed="<<x.owners_destroyed<<" input="<<x.input_buffers<<" output="<<x.output_buffers<<" buffers="<<x.buffer_observations<<" freed="<<x.buffers_destroyed<<"\nFAIL "<<e.what()<<'\n';return 1;}}
