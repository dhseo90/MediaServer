// 파일 용도: 지정한 macOS 프로세스의 식별 정보와 자원 표본을 읽는다.
#include "external_owner_process_identity.h"
#include <cstdlib>
#include <csignal>
int main(int argc,char** argv){
 if(argc!=2)return 2;char* tail=nullptr;long p=std::strtol(argv[1],&tail,10);if(!tail||*tail||p<=0||p>2147483647)return 2;
 auto a=ExternalIdentity(static_cast<int>(p));char identity[12000];ExternalIdentityJson(identity,sizeof(identity),a);proc_taskinfo task{};const bool sampled=a.valid&&a.status!=5&&proc_pidinfo(p,PROC_PIDTASKINFO,0,&task,sizeof(task))==sizeof(task)&&task.pti_resident_size>0;
 auto b=ExternalIdentity(static_cast<int>(p));const bool stable=a.valid&&b.valid&&a.seconds==b.seconds&&a.micros==b.micros&&std::strcmp(a.executableHex,b.executableHex)==0;
 errno=0;const bool absent=!a.valid&&kill(p,0)!=0&&errno==ESRCH;
 const char* state=sampled&&stable?"SAMPLED":(absent?"ABSENT":(a.valid&&b.valid&&!stable?"IDENTITY_MISMATCH":"SAMPLE_FAILED"));
 std::printf("{\"state\":\"%s\",\"atMs\":%.3f,\"identity\":%s,\"rssBytes\":",state,ExternalClockMs(),identity);
 if(sampled&&stable)std::printf("%llu",static_cast<unsigned long long>(task.pti_resident_size));else std::printf("null");std::printf("}\n");return 0;
}
