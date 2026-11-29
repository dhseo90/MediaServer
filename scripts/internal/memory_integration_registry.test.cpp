// 파일 용도: 실제 SourceViewRegistry에 통합 Fixture를 적용한다. 제품 Runtime을 실행하지 않는다.
#include "ingress/source_view_registry.h"
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <cstdlib>
#include <iterator>
std::string read(const char* p){std::ifstream f(p);if(!f)throw std::runtime_error("fixture read");return {std::istreambuf_iterator<char>(f),{}};}
void check(bool b,const char* s){if(!b)throw std::runtime_error(s);std::cout<<"PASS "<<s<<'\n';}
int main(int argc,char**argv){try{
 if(argc!=4)throw std::runtime_error("arguments");
 const std::filesystem::path root(argv[1]);std::filesystem::create_directory(root);
 const std::string initial=read(argv[2]),active=read(argv[3]);
 std::ofstream(root/"sources.json")<<initial;std::ofstream(root/"views.json")<<"{\"views\":[]}";
 setenv("MEDIA_SERVER_SOURCE_REGISTRY",(root/"sources.json").c_str(),1);setenv("MEDIA_SERVER_PUBLISHED_VIEWS",(root/"views.json").c_str(),1);setenv("MEDIA_SERVER_STATE_DIR",root.c_str(),1);
 auto&r=ingress::SourceViewRegistry::Instance();std::vector<ingress::SourceViewRegistry::SourceRecord> rows;std::string error;int callbacks=0;r.SetSourceMutationCallback([&](const auto&){++callbacks;});
 check(r.Snapshot(&rows,nullptr,&error)&&rows.size()==1&&rows[0].source_id=="1"&&!rows[0].enabled,"initial disabled source");
 const auto reject=r.CreateSource(R"({"sourceId":"9101","kind":"file","file":"owner.mp4","enabled":true})");
 check(reject.status==409&&reject.body.find("\"duplicateSourceId\":\"1\"")!=std::string::npos&&callbacks==0,"historical duplicate rejected without mutation");
 const auto ok=r.UpsertSource("1",active);check(ok.status==200&&callbacks==1&&r.Snapshot(&rows,nullptr,&error)&&rows.size()==1&&rows[0].enabled&&rows[0].source_id=="1"&&!rows[0].recording.enabled,"existing source enabled without duplicate");
 auto on=active;const std::string needle="\"recording\":{\"enabled\":false";const auto pos=on.find(needle);if(pos==std::string::npos)throw std::runtime_error("fixture recording shape");on.replace(pos,needle.size(),"\"recording\":{\"enabled\":true");
 check(r.UpsertSource("1",on).status==200&&callbacks==2&&r.Snapshot(&rows,nullptr,&error)&&rows.size()==1&&rows[0].recording.enabled,"recording transition same identity");
 check(r.UpsertSource("1",active).status==200&&callbacks==3&&r.Snapshot(&rows,nullptr,&error)&&rows.size()==1&&!rows[0].recording.enabled,"recording stopped same identity");
 check(r.UpsertSource("1",R"({"kind":"invalid"})").status==400&&callbacks==3&&r.Snapshot(&rows,nullptr,&error)&&rows.size()==1&&rows[0].source_id=="1","invalid mutation rejected state preserved");
 r.SetSourceMutationCallback({});return 0;
 }catch(const std::exception&e){std::cerr<<"TEST_ENGINE_FAILURE "<<e.what()<<'\n';return 1;}}
