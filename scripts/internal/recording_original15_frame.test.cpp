// 파일 용도: 봉인된 MP4를 새 파일 입력으로 사용해 생산자에서 소비자까지 직접 확인한다.
#include "recording_media_test_fixture.h"
#include "recording/evidence_package_builder.h"
#include "recording/recording_file_evidence.h"
#include "recording/recording_frame_proof.h"
#include "recording/recording_visual_source.h"
#include "analysis/siglip2_encoder.h"
#include "recording/visual_index_worker.h"
#include <thread>
#include <fstream>
#include <fcntl.h>
#include <unistd.h>

using namespace recording;
namespace {
unsigned checks=0;
void Check(bool ok,const std::string& label) {
    if (!ok) throw std::runtime_error(label);
    ++checks;
    std::cout<<"PASS "<<label<<std::endl;
}
unsigned failures=0;
template<class F> void Case(const char* name,F&& fn) {
    try { fn(); std::cout<<"CASE PASS "<<name<<std::endl; }
    catch(const std::exception& ex) {
        ++failures;
        std::cerr<<"CASE FAIL "<<name<<" "<<ex.what()<<std::endl;
    }
}
struct Input {
    Encoded encoded;
    std::vector<std::string> vcl;
};
Input ReadInput(const std::filesystem::path& table) {
    std::ifstream index(table);
    std::string path, avcc;
    std::getline(index,path); std::getline(index,avcc);
    std::ifstream file(path,std::ios::binary);
    Input input;
    const std::string caps="video/x-h264,stream-format=avc,alignment=au,width=1280,height=720,framerate=15/1,codec_data=(buffer)"+avcc;
    const std::string track=std::string(64,'b')+"/001";
    input.encoded.descriptor.tracks.push_back({track,media::MediaKind::Video,media::CodecId::H264,"h264",caps,0,0});
    int key;
    std::int64_t pos,n,pts,dts,dur;
    std::string vcl,raw;
    while(index>>pos>>n>>key>>pts>>dts>>dur>>vcl>>raw) {
        Check(pos>=0&&n>0&&n<=32*1024*1024,"bounded independent sample location");
        media::Packet packet;
        packet.kind=media::MediaKind::Video; packet.codec=media::CodecId::H264;
        packet.track_id=track; packet.is_key_frame=key;
        packet.payload.resize(n); file.seekg(pos);
        file.read(reinterpret_cast<char*>(packet.payload.mutable_data()),n);
        Check(bool(file)&&EvidenceSha256(packet.payload.data(),n)==raw,"new input sample bytes match sealed MP4");
        const auto ns=[](std::int64_t ticks){return (ticks*1000000000LL+750)/1500;};
        packet.pts=7000000000LL+ns(pts); packet.dts=7000000000LL+ns(dts);
        media::SampleObservation obs;
        obs.ordinal=61+input.vcl.size(); obs.source_generation="forward-file-generation"; obs.generation_order=3;
        obs.pts_ns=packet.pts; obs.dts_ns=packet.dts; obs.duration_ns=ns(pts+dur)-ns(pts);
        obs.clock_process_id="forward-native-clock"; obs.mono_before_ns=packet.pts;
        obs.mono_after_ns=packet.pts+1000; obs.observed_utc_ns=1789200000000000000LL+packet.pts;
        packet.observation=obs;
        input.encoded.packets.push_back(std::move(packet)); input.vcl.push_back(vcl);
    }
    Check(index.eof()&&input.vcl.size()==30,"independent 30-sample input with actual DTS");
    return input;
}
}
int main(int argc,char** argv) { try {
    Check(argc==4,"owned Store and sealed input arguments");
    gst_init(nullptr,nullptr);
    auto input=ReadInput(argv[2]); Store store(argv[1]); std::string error;
    GStreamerSegmentWriter::Options options(store.root,10000);
    options.managed_journal=&store.journal; options.managed_catalog=&store.catalog; options.managed_store_id="probe-store";
    Check(!options.validation_file_evidence_v2,"ordinary Writer defaults");
    GStreamerSegmentWriter writer(options);
    Check(writer.Start("8101","forward-media",input.encoded.descriptor,[](auto,auto,auto*){return false;},&error),"ordinary Writer start");
    for(const auto& packet:input.encoded.packets) writer.Push(packet,0);
    const auto stop=writer.StopObserved();
    Check(stop.operation_complete&&stop.accepted==30&&stop.finalized==1,"30 newly accepted and one finalized");
    const auto segments=store.Segments(); Check(segments.size()==1,"one committed Journal/Catalog segment");
    const auto& seg=segments.front(); auto b=store.catalog.FindSourceBinding(seg.segment_id);
    Check(b&&b->file_evidence_v2&&!b->file_evidence&&Original15FrameProof(*b->file_evidence_v2),"ordinary V2 issuance");
    Check(ValidateRecordingSourceBindingForSegment(*b,seg,&error),"store segment and source identity");
    const auto& proof=*b->file_evidence_v2;
    Check(proof.samples.size()==30&&proof.movie_duration==6000&&proof.media_duration==3000&&proof.track_duration==6000&&proof.edit_duration==6000,"separate movie and track tick domains");
    for(std::size_t i=0;i<input.vcl.size();++i) {
        const auto& s=proof.samples[i];const auto& o=*input.encoded.packets[i].observation;
        Check(s.ordinal==o.ordinal&&s.original_dts_ns&&*s.original_dts_ns==*o.dts_ns&&s.original_pts_ns==*o.pts_ns&&
              s.native_pts==static_cast<std::int64_t>(i*100)&&s.native_pts==s.native_dts&&s.native_duration==100&&s.vcl_sha256==input.vcl[i],"new receipt ordinal/DTS/PTS/VCL agrees with independent sample");
    }
    RecordingReadService reader(store.catalog);
    auto media=reader.ResolveMedia("8101",seg.segment_id);Check(bool(media),"read current source FD");
    Check(VerifyRecordingFrameProofFd(media->fd(),*b,&error),"native sample hashes and actual header");
    Case("proof negatives",[&] {
    auto corrupt=[&](auto mutate,const char* label){
        auto bad=*b; mutate(*bad.file_evidence_v2);
        Check(!VerifyRecordingFrameProofFd(media->fd(),bad,&error),label);
    };
    corrupt([](auto& e){e.samples[5].sample_sha256=std::string(64,'a');},"reject forged raw sample digest");
    corrupt([](auto& e){e.samples[5].vcl_sha256=std::string(64,'b');},"reject forged accepted VCL digest");
    corrupt([](auto& e){e.sps_hex="00";},"reject SPS not present in actual file");
    corrupt([](auto& e){++e.samples[5].ordinal;},"reject missing or duplicated ordinal");
    corrupt([](auto& e){std::swap(e.samples[3],e.samples[4]);},"reject reordered samples");
    corrupt([](auto& e){e.samples[5].original_dts_ns.reset();},"reject absent original DTS");
    corrupt([](auto& e){++e.samples[5].original_pts_ns;},"reject shifted PTS");
    corrupt([](auto& e){e.timescale=0;},"reject zero scale");
    corrupt([](auto& e){e.edit_media_time=-1;},"reject unqualified edit");
    corrupt([](auto& e){++e.generation_order;},"reject foreign generation");
    corrupt([](auto& e){++*e.samples[5].original_dts_ns;},"reject incorrect original DTS");
    });
    Case("terminal duration",[&] {
        const auto& last=proof.samples.back();
        const __int128 end=static_cast<__int128>(last.mux_dts_ns)+last.mux_duration_ns;
        Check(last.mux_dts_ns>0 && last.mux_duration_ns>0 && end<=INT64_MAX &&
              (end*proof.timescale+500000000)/1000000000==proof.media_duration &&
              ValidateRecordingFileEvidenceV2(*b,&error) && VerifyRecordingFrameProofFd(media->fd(),*b,&error),
              "unchanged terminal duration valid in contract and actual MP4");
        auto bad=*b;
        bad.file_evidence_v2->samples.back().mux_duration_ns=INT64_MAX;
        Check(static_cast<__int128>(last.mux_dts_ns)+INT64_MAX>INT64_MAX,"terminal mux end exceeds signed 64-bit domain");
        error.clear();
        const bool contract=ValidateRecordingFileEvidenceV2(bad,&error);
        const auto contract_reason=error;
        error.clear();
        const bool file=VerifyRecordingFrameProofFd(media->fd(),bad,&error);
        std::cout<<"TERMINAL ordinal="<<last.ordinal<<" originalDuration="<<last.mux_duration_ns
                 <<" muxDts="<<last.mux_dts_ns<<" contract="<<contract_reason<<" file="<<error<<std::endl;
        Check(!contract&&contract_reason=="v2-file-evidence-forward-overflow","exact terminal forward-overflow rejection");
        Check(!file&&error=="v2-contract-invalid","terminal contract failure propagates through FD verifier");
    });
    Case("segment and absent",[&] {
    auto foreign=seg;foreign.segment_id="12345678-1234-4234-8234-123456789abc";
    Check(!ValidateRecordingSourceBindingForSegment(*b,foreign,&error),"reject foreign segment binding");
    auto absent=*b;absent.file_evidence_v2.reset();
    Check(!VerifyRecordingFrameProofFd(media->fd(),absent,&error),"absent file proof gives no frame authority");
    });
    media.reset();
    const auto holds=[&](){
        for(const auto& row:store.catalog.RetentionSnapshot().candidates)
            if(row.Id()==seg.segment_id)return row.hold_count;
        throw std::runtime_error("source absent from retention snapshot");
    };
    const auto deadline=[](){return std::chrono::steady_clock::now()+std::chrono::seconds(30);};
    RecordingVisualSource visual(store.catalog,reader);
    Case("visual frames",[&] {
    std::vector<VisualSearchDocument> docs;std::map<std::string,VisualSourceCoverage> coverage;
    Check(visual.Collect({"8101"},1,&docs,&coverage,&error)&&docs.size()==2&&coverage.at("8101").unsupported_segments==0,"Visual selects two real frames one second apart");
    Check(holds()==0,"Visual initial source hold zero");
    SearchSeekTarget seek;
    auto prepared=visual.PrepareResolved(docs.back(),&seek,&error,{},deadline());
    Check(prepared&&seek.sample_ordinal==76&&docs.back().frame_sha256==proof.samples[15].sample_sha256,"Visual validates current FD and seeks ordinal 76");
    Check(visual.ResolvePrepared(docs.back(),*prepared,&seek,&error,{},deadline())&&seek.sample_ordinal==76,"Visual rechecks prepared currentness");
    auto image=visual.PrepareImage(docs.back(),&error,{},prepared.get());
    if(!image)throw std::runtime_error("Visual index frame decode: "+error);
    Check(image->rgb_bytes()==1280U*720*3,"Visual index decoded selected RGB frame");
    const int held_fd=prepared->Hold()->fd();
    Check(holds()==1&&::fcntl(held_fd,F_GETFD)>=0,"actual reader and prepared image share one active hold");
    const auto charged=store.catalog.SearchResidency()->used();
    image.reset();
    Check(store.catalog.SearchResidency()->used()<charged,"decoded RGB owner releases its reservation");
    auto wrong=docs.back();wrong.frame_sha256=std::string(64,'a');
    Check(!visual.ResolvePrepared(wrong,*prepared,&seek,&error,{},deadline()),"Visual rejects wrong frame hash");
    prepared.reset();
    errno=0;
    Check(::fcntl(held_fd,F_GETFD)==-1&&errno==EBADF,"prepared reader closes final FD");
    Check(holds()==0,"Visual final reference releases catalog hold");
    });
    Case("visual publication",[&] {
        const auto directory=store.root/"visual-index";
        std::filesystem::create_directory(directory);
        analysis::Siglip2Encoder encoder(argv[3]);
        VisualIndexWorker::SourceWithCoverage source=[&](auto* rows,auto* coverage,const auto& cancelled,std::string* why) {
            std::map<std::string,VisualSourceCoverage> counts;
            if(!visual.Collect({"8101"},1,rows,&counts,why,cancelled))return false;
            *coverage=std::move(counts);
            return true;
        };
        VisualIndexWorker::EncodeFactory factory=[&] {
            return [&](VisualSearchDocument* doc,const auto& cancelled,std::string* why) {
                return visual.Encode(doc,encoder,why,cancelled);
            };
        };
        VisualIndexWorker worker(VisualIndexStore(directory),source,factory,std::chrono::hours(1));
        Check(worker.Start(),"real Visual Index worker starts on empty cache");
        const auto limit=deadline();
        auto view=worker.ReadView();
        while(view.status.generation==0 && view.status.attempt_state!="failed" && std::chrono::steady_clock::now()<limit){
            std::this_thread::sleep_for(std::chrono::milliseconds(10));
            view=worker.ReadView();
        }
        worker.Stop();
        Check(view.index&&view.publication&&view.publication->origin=="rebuild"&&view.status.generation==1&&
              view.status.attempt_state=="succeeded"&&view.index->documents().size()==2,"real publication generation 1 with two frames: "+view.status.error);
        const auto& counts=view.publication->coverage.value().at("8101");
        Check(counts.representative_frames==2&&counts.unsupported_segments==0,"publication coverage for V2 source");
        for(unsigned i=0;i<2;++i){
            const auto& sample=proof.samples[i*15];
            const auto& docs=view.index->documents();
            Check(std::any_of(docs.begin(),docs.end(),[&](const auto& doc){
                return doc.segment_id==seg.segment_id&&doc.media_sha256==seg.checksum_sha256&&
                    doc.media_pts==sample.original_pts_ns&&doc.frame_sha256==sample.sample_sha256&&doc.embedding.size()==768;
            }),"published embedding bound to selected V2 frame");
        }
        Check(holds()==0&&worker.Status().state=="stopped","index worker joined and reader holds returned");
    });
    RecordingSearchReader search(store.catalog,reader);std::shared_ptr<const RecordingSearchModel> model;
    EvidencePackageStore packages(store.root/"evidence-packages",{});
    Check(packages.Recover(&error),"Evidence Store ready");
    EvidencePackageBuilder builder(store.catalog,reader,packages);
    Case("complete package",[&] {
    Check(search.Refresh({"8101"},{},&model,&error),"real recording search model");
    auto hit=std::find_if(model->documents().begin(),model->documents().end(),[&](const auto& x){return x.segment_id==seg.segment_id&&x.media_pts&&x.media_end_pts;});
    Check(hit!=model->documents().end(),"actual recording range in search model");
    std::string id;EvidencePackageV1 pkg;
    if(!builder.Create(*hit,"structured","",&id,&pkg,&error,deadline()))throw std::runtime_error("Evidence package: "+error);
    Check(pkg.status=="complete"&&pkg.frames.size()==8&&pkg.assets.size()==8,"builder publishes complete eight-frame package");
    for(const auto& f:pkg.frames){
        Check(f.sample_ordinal>=61&&f.sample_ordinal<=90,"frame ordinal within newly accepted prefix");
        const auto& sample=proof.samples[f.sample_ordinal-61];
        Check(f.width==1280&&f.height==720&&f.media_sha256==seg.checksum_sha256&&f.source_generation==b->source_generation&&
              std::llabs(f.presentation_ns-(sample.native_pts*1000000000LL+750)/1500)<=1&&
              f.sample_sha256==sample.sample_sha256&&f.pts_ns==sample.original_pts_ns&&f.png_sha256.size()==64&&f.rgb_sha256.size()==64,
              "decoded asset identity and compressed frame reference");
    }
    const auto file=packages.Open(id,&error);
    Check(file&&file->manifest().frames.size()==8&&file->manifest().status=="complete","persisted package reopened");
    Check(holds()==0,"package publish returns source reader");
    });
    Case("partial package",[&] {
    std::string id;
    GStreamerSegmentWriter missing(options);
    Check(missing.Start("8102","missing-dts",input.encoded.descriptor,[](auto,auto,auto*){return false;},&error),"ordinary Writer with missing DTS starts");
    input.encoded.packets[5].observation->dts_ns.reset();
    for(const auto& packet:input.encoded.packets)missing.Push(packet,0);
    const auto stopped=missing.StopObserved();
    const auto both=store.Segments();
    Check(stopped.operation_complete&&stopped.finalized==1&&both.size()==2,"absent original DTS allows finalization");
    const auto without=store.catalog.FindSourceBinding(both.back().segment_id);
    Check(without&&!without->file_evidence&&!without->file_evidence_v2,"ordinary writer refuses proof for missing original DTS");
    std::vector<VisualSearchDocument> excluded;
    Check(!RecordingVisualSource::SelectSamples(both.back(),*without,1,&excluded,&error),"Visual refuses unproven segment");
    std::shared_ptr<const RecordingSearchModel> partial_model;
    Check(search.Refresh({"8102"},{},&partial_model,&error),"actual partial source model");
    const auto partial_hit=std::find_if(partial_model->documents().begin(),partial_model->documents().end(),[&](const auto& x){return x.segment_id==both.back().segment_id&&x.media_end_pts;});
    Check(partial_hit!=partial_model->documents().end(),"partial source range available");
    EvidencePackageV1 partial;
    Check(builder.Create(*partial_hit,"structured","",&id,&partial,&error,deadline())&&partial.status=="partial"&&partial.frames.empty(),"missing proof package stays partial");
    Check(partial.assets.empty()&&partial.frames.empty(),"no fabricated asset in partial manifest");
    const auto file=packages.Open(id,&error);
    Check(file&&file->manifest().status=="partial","partial package reopened");
    std::vector<std::string> before, after;
    Check(packages.ListIds(&before,&error),"capture published package inventory");
    bool saw_pending=false; std::string untouched="unchanged"; EvidenceFailure failure;
    const auto pending=store.root/"evidence-packages"/".pending-evp-v1";
    const bool published=packages.Publish(partial,{},&untouched,&error,{},[&](const auto&){
        saw_pending=std::filesystem::is_regular_file(pending);
        return false;
    },&failure);
    Check(!published && saw_pending && !failure.published && std::string(failure.first_stage)=="publish-guard" &&
          std::string(failure.first_code)=="evidence-publish-failed" && untouched=="unchanged","publication rejected after pending file creation");
    Check(!std::filesystem::exists(pending)&&packages.ListIds(&after,&error)&&after==before&&holds()==0,
          "failed publication cleans pending file and leaves immutable inventory");
    });
    Check(store.journal.Finish(&error),"clean Journal close");
    std::cout<<"SUMMARY assertions_pass="<<checks<<" cases_failed="<<failures<<std::endl;return failures?1:0;
} catch(const std::exception& e){std::cerr<<"FAIL "<<e.what()<<'\n';return 1;} }

