// 파일 용도: Checkpoint 고정 페이지와 쓰기 전 사본의 불변성·반환을 검사한다.
#include "recording_history_index.h"
#include <iostream>
#include <thread>
#include <future>
using Index=recording::RecordingHistoryIndex;
static void Need(bool value,const std::string& label){if(!value)throw std::runtime_error(label);}
static std::string Key(unsigned n){const auto v=std::to_string(n);return std::string(8-v.size(),'0')+v;}
static std::string Value(unsigned n,char c){return std::to_string(n)+std::string(1600,c);}
static void Match(Index& index,unsigned count,char c){std::string error;unsigned seen=0;
    Need(index.Visit([&](const auto& key,const auto& value,std::string*){Need(key==Key(seen)&&value==Value(seen,c),"fixed cut bytes/order");++seen;return true;},&error),error);
    Need(seen==count,"fixed count");}
int main(int argc,char** argv){try{
    Need(argc==2,"scratch directory");std::string error;const std::string dir=argv[1];
    auto owner=recording::RecordingScratchResidency::Default(dir);const auto before=owner->usage();
    {
        Index source,first,second;
        Need(source.Create(dir,Index::BytesForRows(3000),&error,owner),error);
        for(unsigned i=0;i<2000;++i)Need(source.Put(Key(i),Value(i,'a'),false,&error),error);
        Need(first.CheckpointFrom(source,&error),error);Need(first.checkpoint_usage().copied_pages==0,"no initial copy");
        auto reader=std::async(std::launch::async,[&]{for(unsigned round=0;round<2;++round)Match(first,2000,'a');});
        for(unsigned i=0;i<2000;++i)Need(source.Put(Key(i),Value(i,'b'),true,&error),error);
        reader.get();Match(first,2000,'a');Match(source,2000,'b');
        Need(second.CheckpointFrom(source,&error),error);
        for(unsigned i=0;i<2000;++i)Need(source.Put(Key(i),Value(i,'c'),true,&error),error);
        for(unsigned i=2000;i<2100;++i)Need(source.Put(Key(i),Value(i,'c'),false,&error),error);
        Match(first,2000,'a');Match(second,2000,'b');Match(source,2100,'c');
        auto usage=first.checkpoint_usage();Need(usage.copied_pages>0&&usage.copied_pages<=usage.shared_pages+usage.copied_pages,"bounded pages");
        std::cout<<"{\"case\":\"page-cuts\",\"shared\":"<<usage.shared_pages<<",\"copied\":"<<usage.copied_pages<<",\"cowLogical\":"<<usage.logical_bytes<<",\"cowAllocated\":"<<usage.allocated_bytes<<"}\n";
        Need(source.Close(&error),error);Match(first,2000,'a');Match(second,2000,'b');
        Need(first.Close(&error),error);Match(second,2000,'b');Need(second.Close(&error),error);
    }
    {
        Index source,cut;Need(source.Create(dir,Index::BytesForRows(2),&error,owner),error);
        Need(source.Put("key","old",false,&error),error);Need(cut.CheckpointFrom(source,&error),error);
        Need(!cut.Put("key","invalid",true,&error),"cut mutation must reject");
        Need(cut.Close(&error),error);Need(source.Put("key","new",true,&error),error);Need(source.Close(&error),error);
    }
    {
        Index source,cut;Need(source.Create(dir,Index::BytesForRows(2),&error,owner),error);
        Need(source.Put("key","old",false,&error),error);Need(cut.CheckpointFrom(source,&error),error);
        Index::probe_fault=3;Need(!source.Put("key","new",true,&error),"partial source write rejects");Index::probe_fault=0;
        std::string value;Need(cut.Get("key",&value,&error)==Index::Lookup::Found&&value=="old","preimage before partial write");
        Need(source.Close(&error)&&cut.Close(&error),error);
    }
    {
        Index source,cut;Need(source.Create(dir,Index::BytesForRows(2),&error,owner),error);
        Need(source.Put("key","old",false,&error),error);Need(cut.CheckpointFrom(source,&error),error);
        Need(source.Put("key","new",true,&error),error);
        const unsigned char altered=255;Need(pwrite(cut.ProbeCheckpointCopyFd(),&altered,1,Index::kNodeBytes+Index::kNodeBytes+500)==1,"tamper saved page");
        std::string value;Need(cut.Get("key",&value,&error)==Index::Lookup::Error,"saved page corruption rejected");
        Need(cut.Close(&error)&&source.Close(&error),error);
    }
    {
        auto limited=std::make_shared<recording::RecordingScratchResidency>(recording::RecordingScratchResidency::Usage{Index::BytesForRows(2),8,16*1024*1024},owner->memory());
        Index source,cut;Need(source.Create(dir,Index::BytesForRows(2),&error,limited),error);
        Need(source.Put("key","old",false,&error),error);
        Need(!cut.CheckpointFrom(source,&error)&&source.Healthy(&error),"cut reservation denial preserves source");
        Need(cut.Close(&error)&&source.Close(&error),error);Need(limited->usage().disk_bytes==0&&limited->usage().file_descriptors==0,"denial releases reservation");
    }
    {
        Index source,cut;Need(source.Create(dir,Index::BytesForRows(2),&error,owner),error);
        Need(source.Put("key","old",false,&error),error);Need(cut.CheckpointFrom(source,&error),error);Need(cut.Close(&error),error);
        Index::probe_fault=4;const bool closed=source.Close(&error);Index::probe_fault=0;
        Need(!closed&&!source.Close(&error),"shared last close uncertainty remains sticky");
    }
    const auto after=owner->usage();Need(before.disk_bytes==after.disk_bytes&&before.file_descriptors==after.file_descriptors&&before.ram_bytes==after.ram_bytes,"all reservations returned");
    std::cout<<"{\"case\":\"result\",\"pass\":true,\"disk\":"<<after.disk_bytes<<",\"fd\":"<<after.file_descriptors<<",\"ram\":"<<after.ram_bytes<<"}\n";
    return 0;
}catch(const std::exception& e){std::cerr<<e.what()<<'\n';return 1;}}
