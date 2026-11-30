// 파일 용도: 공식 인코딩 패킷 fixture를 실제 제품 Writer와 세대 저장소에 전달한다.
#include "recording_media_test_fixture.h"
#include "recording/recording_runtime_composition.h"
#include "recording/recording_scratch_reservation.h"
int main(int argc,char** argv) {
    if(argc!=2)return 2;
    try {
        const std::filesystem::path root(argv[1]);if(std::filesystem::exists(root))throw std::runtime_error("store already exists");
        gst_init(nullptr,nullptr);auto input=Encode(30,false,false,160,90,30,250);std::string error;
        std::shared_ptr<recording::SearchModelResidency> memory;std::shared_ptr<recording::RecordingScratchResidency> scratch;
        std::size_t count=0;
        {
            recording::RecordingRuntimeStorage storage(root);
            if(!storage.Open(&error))throw std::runtime_error(error);
            memory=storage.catalog().SearchResidency();scratch=storage.catalog().ScratchResidency();
            {
                recording::GStreamerSegmentWriter writer(storage.WriterOptions(10000));
                if(!writer.Start("1","generation-direct",input.descriptor,[](auto,auto,auto*){return false;},&error))throw std::runtime_error(error);
                for(const auto& packet:input.packets)writer.Push(packet,0);
                const auto stop=writer.StopObserved();
                if(stop.outcome!=recording::StopOutcome::Completed||stop.accepted!=30||!stop.operation_complete||!stop.catalog_applied||stop.durable_ready||stop.reservation_retained||stop.finalized!=1)throw std::runtime_error("writer finalization contract");
            }
            recording::RecordingLocationCatalogSnapshot rows;
            if(!storage.catalog().SnapshotLocationsV2("1",&rows,&error)||rows.segments.empty())throw std::runtime_error("published segment missing: "+error);
            count=rows.segments.size();
            if(!storage.Finish(&error))throw std::runtime_error(error);
        }
        const auto usage=scratch->usage();
        if(memory->used()||usage.disk_bytes||usage.file_descriptors||usage.ram_bytes)throw std::runtime_error("writer/catalog owner retained");
        std::cout<<"{\"status\":\"PASS\",\"inputPackets\":30,\"publishedSegments\":"<<count<<",\"writerComplete\":true,\"storeFinished\":true,\"finalRam\":0,\"finalScratch\":0,\"finalFd\":0}"<<'\n';return 0;
    }catch(const std::exception& e){std::cerr<<"WRITER_FIXTURE_FAILURE: "<<e.what()<<'\n';return 4;}
}
