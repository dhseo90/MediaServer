// 파일 용도: 기존 채널 1 시드를 유지하고 실제 채널 2 패키지 하나를 추가한다.
#define main EvidenceOriginalSeedMain
#include "evidence_package_smoke.cpp"
#undef main
int main(int argc,char** argv){try{
    if(argc!=3||std::string(argv[2])!="--seed")return 2;
    const int original=EvidenceOriginalSeedMain(argc,argv);if(original!=0)return original;
    const auto root=std::filesystem::canonical(argv[1]);std::string error;
    recording::RecordingRuntimeStorage runtime(root/"recordings");Check(runtime.Open(&error),"selection seed reopen");
    const auto before=runtime.catalog().FinalizedSegmentIdsForStartup();Check(before.size()==1,"existing channel1 seed preserved");
    auto input=Encode(30,false,false,160,90,30,30);Shift(input,7000000000ULL);
    const std::string track=std::string(64,'b')+"/001";input.descriptor.tracks.front().track_id=track;
    for(auto& packet:input.packets)packet.track_id=track;
    recording::GStreamerSegmentWriter writer(runtime.WriterOptions(1000));
    Check(writer.Start("2","unused",input.descriptor,[](auto,auto,auto*){return false;},&error),"selection channel2 writer start");
    for(const auto& packet:input.packets)writer.Push(packet,0);
    writer.Stop();const auto ids=runtime.catalog().FinalizedSegmentIdsForStartup();
    Check(ids.size()==2,"exact two source recordings");
    const auto added=std::find_if(ids.begin(),ids.end(),[&](const auto& id){return std::find(before.begin(),before.end(),id)==before.end();});
    Check(added!=ids.end(),"new channel2 segment identity");
    recording::RecordingReadService reader(runtime.catalog());recording::RecordingSearchReader search(runtime.catalog(),reader);
    std::shared_ptr<const recording::RecordingSearchModel> model;Check(search.Refresh({"2"},{},&model,&error),"channel2 search model");
    const auto selected=std::find_if(model->documents().begin(),model->documents().end(),[&](const auto& d){return d.segment_id==*added&&d.start_ns&&d.channel_id=="2";});
    Check(selected!=model->documents().end(),"channel2 actual search hit");
    recording::EvidencePackageStore store(root/"recordings/evidence-packages",{});Check(store.Recover(&error),"preserved package store reopen");
    recording::EvidencePackageBuilder builder(runtime.catalog(),reader,store);std::string id;recording::EvidencePackageV1 manifest;
    Check(builder.Create(*selected,"structured","",&id,&manifest,&error,Deadline()),"channel2 package from actual source");
    Check(manifest.channel_id=="2"&&manifest.status=="complete"&&manifest.frames.size()==8&&manifest.assets.size()==8,"channel2 complete eight-frame package");
    Check(runtime.catalog().Checkpoint(&error),"selection seed checkpoint");
    Save(root/"selection-seed.json","{\"channelId\":\"2\",\"packageId\":\""+id+"\",\"frames\":8}");
    Check(runtime.Finish(&error),"selection seed explicit Finish");return 0;
}catch(const std::exception&){std::cerr<<"selection diagnostic seed failed (private details suppressed)\n";return 1;}}
