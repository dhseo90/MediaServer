// 파일 용도: 기존에 고정된 세대 fixture를 사용하고 과거 suite의 main은 실행하지 않는다.
#define main IntegrationProjectionFixtureMain
#include "recording_catalog_generation_projection_smoke.cpp"
#undef main
// 기존 임시 fixture의 세대 확정 방식을 쓰며 비공개 probe에는 의존하지 않는다.
void Install(Fixture f,const std::filesystem::path& root) {
    f.Seal(root);RecordingIdentityShard shard;shard.store_id="store";shard.generation=2;
    shard.archives={{"evidence-1-0.jsonl",f.archive.size(),Hash(f.archive)}};
    for(const auto& first:f.chain.first_acceptances)shard.rows.push_back(first.first_row);
    std::string bytes;Need(SerializeRecordingIdentityShard(shard,&bytes,&error));Write(root/"identity-2.jsonl",bytes);
    f.snapshot.identity_head={"identity-2.jsonl",bytes.size(),Hash(bytes)};
    Need(SerializeRecordingCatalogSnapshot(f.snapshot,&bytes,&error));Write(root/"snapshot-2.jsonl",bytes);
    f.manifest.snapshot={"snapshot-2.jsonl",bytes.size(),Hash(bytes)};
    Need(SerializeRecordingGenerationManifest(f.manifest,&bytes,&error));Write(root/"recording-generation.json",bytes);
    Write(root/"active-2.jsonl","");
    Write(root/".recording-store-format",R"({"format":"media-server.managed-recording-store.v2","storeId":"store","manifest":"recording-generation.json"})" "\n");
}
int main(int argc,char** argv) {
    if(argc!=2)return 2;
    try {
        const std::filesystem::path root(argv[1]);
        if(std::filesystem::exists(root))return 2;
        std::filesystem::create_directories(root);
        Install(Active(InputValue()),root);
        // 제품과 같이 현재 세대와 비어 있는 이전 Journal이 공존할 수 있다.
        Write(root/"recording-v2-mutations.jsonl","");
        std::cout<<"FIXTURE_CREATED\n";return 0;
    }catch(const std::exception& e){std::cerr<<"FIXTURE_ENGINE_ERROR: "<<e.what()<<'\n';return 4;}
}
