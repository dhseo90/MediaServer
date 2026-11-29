// 파일 용도: 제품 종료 후 관리 녹화 Catalog를 실제로 다시 읽는 검증이다.
#include "recording/recording_catalog.h"
#include "recording/recording_contracts.h"
#include "recording/recording_generation_manifest.h"
#include <filesystem>
#include <iomanip>
#include <iostream>
#include <limits>
#include <sstream>
int main(int argc,char** argv) {
    if(argc!=3)return 2;
    try {
        const std::filesystem::path root(argv[1]);
        if(!std::filesystem::is_regular_file(root/".recording-store-format")||
           !std::filesystem::is_regular_file(root/"recording-generation.json")) {
            std::cerr<<"CATALOG_REJECT: managed generation files absent\n";return 3;
        }
        const auto fail=[](const char* stage,const std::string& error){std::cerr<<"CATALOG_REJECT: "<<stage<<": "<<error<<'\n';return 3;};
        constexpr std::uint64_t component=1024ULL*1024*1024,row=16ULL*1024*1024+1;
        // RecordingRuntimeStorage와 같은 저장 형식 수락 조건을 쓴다. 메모리 정책 판정은 별개다.
        recording::RecordingJournal journal({root,{}, {component,component,component,row,
            std::numeric_limits<std::size_t>::max(),std::numeric_limits<std::size_t>::max()}});
        std::string error,output,manifest;
        if(!journal.Open(&error))return fail("journal",error);
        recording::RecordingGenerationReadResult generation;
        if(!recording::ReadRecordingGenerationManifestForOpen(root,&generation,&error)||
           generation.manifest.store_id!=journal.ManagedStoreId()||
           !recording::SerializeRecordingGenerationManifest(generation.manifest,&manifest,&error))return fail("generation",error);
        {
            recording::RecordingCatalog::Options options(root/"recording-catalog.sqlite3",root,false);
            options.enable_v2_storage=true; // generation writes remain disabled; no SQLite cache rebuild.
            recording::RecordingCatalog catalog(journal,options);
            if(!catalog.Open(&error))return fail("catalog",error);
            if(catalog.catalog_mode()!="generation-jsonl-readonly")return fail("mode",catalog.catalog_mode());
            recording::RecordingLocationCatalogSnapshot locations;
            if(!catalog.SnapshotLocationsV2(argv[2],&locations,&error))return fail("locations",error);
            if(locations.segments.empty())return fail("segments","no finalized V2 segment");
            std::ostringstream out;out<<"{\"catalogMode\":"<<std::quoted(catalog.catalog_mode())<<",\"generation\":"<<manifest<<",\"rows\":[";bool first=true;
            for(const auto& segment:locations.segments) {
                const auto binding=catalog.FindSourceBinding(segment.segment_id);
                const auto media=catalog.FindSegmentMediaLocation(segment.segment_id);
                if(!binding||!media)return fail("binding","missing source binding or finalized media location");
                const auto serialized=recording::SerializeRecordingSourceBindingV1(*binding);
                if(serialized.empty())return fail("binding","invalid source binding");
                if(!first)out<<',';first=false;
                out<<"{\"segment\":"<<recording::SerializeRecordingSegmentV2(segment)
                   <<",\"sourceBinding\":"<<serialized<<",\"mediaRelpath\":"<<std::quoted(media->second.generic_string())<<'}';
            }
            out<<"]}";output=out.str();
        }
        if(!journal.Finish(&error))return fail("finish",error);
        std::cout<<output<<'\n';return 0;
    } catch(const std::exception& e) {std::cerr<<"CATALOG_ENGINE_ERROR: "<<e.what()<<'\n';return 4;}
}
