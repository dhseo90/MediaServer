// 파일 용도: 검증용 macOS SDK 관측기는 실제 호출을 모두 전달하며 제품 오류를 주입하지 않는다.
#include <onnxruntime_c_api.h>
#include <sqlite3.h>
#include <glib.h>
#include <pthread.h>
#include <unistd.h>
#include <fcntl.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <type_traits>
#include "external_owner_process_identity.h"
namespace {
enum Kind {Env,Session,Value,Connection,Statement,Blob,Lower,Digest,Error,Count};
const char* names[]={"env","session","value","connection","statement","blob","lower","digest","error"};
pthread_mutex_t mutex=PTHREAD_MUTEX_INITIALIZER;
struct Entry{void* pointer;Kind kind;void* parent;unsigned references;};Entry entries[4096]{};
unsigned long acquired[Count]{},released[Count]{},live[Count]{},peak[Count]{};
unsigned long errors=0,runs=0,sqlErrors=0,sequence=0,envOrderErrors=0;int fd=-2;
ExternalProcessIdentity processIdentity;char identityJson[12000]{},runId[80]{},streamId[160]{};unsigned long collectorErrors=0;
void CollectorError(){++collectorErrors;const char msg[]="EXTERNAL_OWNER_COLLECTOR_ERROR\n";(void)write(STDERR_FILENO,msg,sizeof(msg)-1);}
void InitializeLog(){
 processIdentity=ExternalIdentity(getpid());const char* run=std::getenv("MEDIA_SERVER_TEST_EXTERNAL_OWNER_RUN");const char* directory=std::getenv("MEDIA_SERVER_TEST_EXTERNAL_OWNER_LOG");
 if(!processIdentity.valid||!run||std::strlen(run)!=36||!directory){fd=-1;CollectorError();return;}
 for(const char* c=run;*c;++c)if(!((*c>='0'&&*c<='9')||(*c>='a'&&*c<='f')||*c=='-')){fd=-1;CollectorError();return;}
 std::snprintf(runId,sizeof(runId),"%s",run);std::snprintf(streamId,sizeof(streamId),"%s-%d-%llu-%llu",run,getpid(),processIdentity.seconds,processIdentity.micros);
 const int n=ExternalIdentityJson(identityJson,sizeof(identityJson),processIdentity);char file[8192];const int m=std::snprintf(file,sizeof(file),"%s/%s.jsonl",directory,streamId);
 if(n<=0||n>=int(sizeof(identityJson))||m<=0||m>=int(sizeof(file))){fd=-1;CollectorError();return;}
 fd=open(file,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW,0600);if(fd<0)CollectorError();
}
void EmitLocked(const char* stage){
 if(fd<0||processIdentity.pid!=getpid()){CollectorError();return;}
 char text[16000];int n=std::snprintf(text,sizeof(text),"{\"runId\":\"%s\",\"streamId\":\"%s\",\"identity\":%s,\"timestampMs\":%.3f,\"pid\":%d,\"seq\":%lu,\"stage\":\"%s\",\"collectorErrors\":%lu,\"errors\":%lu,\"envOrderErrors\":%lu,\"runs\":%lu,\"sqlErrors\":%lu,\"owners\":{",runId,streamId,identityJson,ExternalClockMs(),getpid(),sequence++,stage,collectorErrors,errors,envOrderErrors,runs,sqlErrors);
 for(int i=0;i<Count;++i)n+=std::snprintf(text+n,sizeof(text)-n,"%s\"%s\":{\"acquired\":%lu,\"released\":%lu,\"live\":%lu,\"peak\":%lu}",i?",":"",names[i],acquired[i],released[i],live[i],peak[i]);n+=std::snprintf(text+n,sizeof(text)-n,"}}\n");
 if(n<=0||n>=int(sizeof(text))){CollectorError();return;}size_t done=0;while(done<static_cast<size_t>(n)){ssize_t w=write(fd,text+done,n-done);if(w<0&&errno==EINTR)continue;if(w<=0){CollectorError();break;}done+=w;}
}
void Emit(const char* stage){pthread_mutex_lock(&mutex);if(fd==-2){InitializeLog();EmitLocked("start");}EmitLocked(stage);pthread_mutex_unlock(&mutex);}
__attribute__((constructor)) void Start(){pthread_mutex_lock(&mutex);if(fd==-2){InitializeLog();EmitLocked("start");}pthread_mutex_unlock(&mutex);}
void Add(void* p,Kind k,void* parent=nullptr){if(!p)return;pthread_mutex_lock(&mutex);int slot=-1;for(int i=0;i<4096;++i){if(entries[i].pointer==p){if(k==Env&&entries[i].kind==Env){++entries[i].references;++acquired[k];++live[k];if(live[k]>peak[k])peak[k]=live[k];}else ++errors;pthread_mutex_unlock(&mutex);return;}if(!entries[i].pointer&&slot<0)slot=i;}if(slot<0)++errors;else{entries[slot]={p,k,parent,1};++acquired[k];++live[k];if(live[k]>peak[k])peak[k]=live[k];}pthread_mutex_unlock(&mutex);}
void Drop(void* p,Kind k,bool required=true){if(!p)return;pthread_mutex_lock(&mutex);bool found=false;for(auto& e:entries)if(e.pointer==p&&e.kind==k){found=true;if(--e.references==0)e.pointer=nullptr;++released[k];--live[k];break;}if(!found&&required)++errors;pthread_mutex_unlock(&mutex);}
void DropGlib(void* p){if(!p)return;pthread_mutex_lock(&mutex);for(auto& e:entries)if(e.pointer==p&&(e.kind==Lower||e.kind==Digest)){++released[e.kind];--live[e.kind];e.pointer=nullptr;break;}pthread_mutex_unlock(&mutex);}
const OrtApi* realApi=nullptr;OrtApi api{};pthread_once_t once=PTHREAD_ONCE_INIT;
OrtStatus* ORT_API_CALL NewEnv(OrtLoggingLevel level,const char* name,OrtEnv** out) noexcept{auto* s=realApi->CreateEnv(level,name,out);if(!s)Add(*out,Env);Emit("env-create");return s;}
void ORT_API_CALL FreeEnv(OrtEnv* p){pthread_mutex_lock(&mutex);bool last=false;for(const auto& e:entries)if(e.pointer==p&&e.kind==Env)last=e.references==1;if(last)for(const auto& e:entries)if(e.pointer&&e.kind==Session&&e.parent==p)++envOrderErrors;pthread_mutex_unlock(&mutex);realApi->ReleaseEnv(p);Drop(p,Env);Emit("env-release");}
OrtStatus* ORT_API_CALL NewSession(const OrtEnv* e,const ORTCHAR_T* path,const OrtSessionOptions* opts,OrtSession** out) noexcept{auto* s=realApi->CreateSession(e,path,opts,out);if(!s)Add(*out,Session,const_cast<OrtEnv*>(e));Emit("session-create");return s;}
void ORT_API_CALL FreeSession(OrtSession* p){realApi->ReleaseSession(p);Drop(p,Session);Emit("session-release");}
OrtStatus* ORT_API_CALL NewValue(const OrtMemoryInfo* i,void* data,size_t len,const int64_t* shape,size_t dims,ONNXTensorElementDataType t,OrtValue** out) noexcept{auto* s=realApi->CreateTensorWithDataAsOrtValue(i,data,len,shape,dims,t,out);if(!s)Add(*out,Value);return s;}
void ORT_API_CALL FreeValue(OrtValue* p){realApi->ReleaseValue(p);Drop(p,Value);}
OrtStatus* ORT_API_CALL Run(OrtSession* s,const OrtRunOptions* o,const char* const* names,const OrtValue* const* values,size_t n,const char* const* outputNames,size_t m,OrtValue** out) noexcept{auto* status=realApi->Run(s,o,names,values,n,outputNames,m,out);if(!status){pthread_mutex_lock(&mutex);++runs;pthread_mutex_unlock(&mutex);for(size_t i=0;i<m;++i)if(out[i])Add(out[i],Value);}return status;}
void Init(){realApi=OrtGetApiBase()->GetApi(ORT_API_VERSION);if(!realApi){++errors;return;}api=*realApi;api.CreateEnv=NewEnv;api.ReleaseEnv=FreeEnv;api.CreateSession=NewSession;api.ReleaseSession=FreeSession;api.CreateTensorWithDataAsOrtValue=NewValue;api.ReleaseValue=FreeValue;api.Run=Run;}
const OrtApi* ORT_API_CALL GetApi(uint32_t version) noexcept{if(version!=ORT_API_VERSION)return OrtGetApiBase()->GetApi(version);pthread_once(&once,Init);return realApi?&api:nullptr;}
const char* ORT_API_CALL Version() noexcept{return OrtGetApiBase()->GetVersionString();}
const OrtApiBase* ORT_API_CALL GetBase() noexcept{static const OrtApiBase base={GetApi,Version};return &base;}
static_assert(std::is_same_v<decltype(&NewSession),decltype(OrtApi::CreateSession)>);
static_assert(std::is_same_v<decltype(&NewValue),decltype(OrtApi::CreateTensorWithDataAsOrtValue)>);
static_assert(std::is_same_v<decltype(&Run),decltype(OrtApi::Run)>);
int Open(const char* path,sqlite3** out){int rc=sqlite3_open(path,out);if(*out)Add(*out,Connection);Emit("sqlite-open");return rc;}
int Open2(const char* path,sqlite3** out,int flags,const char* vfs){int rc=sqlite3_open_v2(path,out,flags,vfs);if(*out)Add(*out,Connection);Emit("sqlite-open-v2");return rc;}
int Close(sqlite3* p){int rc=sqlite3_close(p);if(rc==SQLITE_OK)Drop(p,Connection);else{pthread_mutex_lock(&mutex);++errors;pthread_mutex_unlock(&mutex);}Emit("sqlite-close");return rc;}
int Prepare(sqlite3* db,const char* q,int n,sqlite3_stmt** out,const char** tail){int rc=sqlite3_prepare_v2(db,q,n,out,tail);if(rc==SQLITE_OK&&*out)Add(*out,Statement);return rc;}
int Finalize(sqlite3_stmt* p){int rc=sqlite3_finalize(p);Drop(p,Statement,false);return rc;}
int BlobOpen(sqlite3* db,const char* a,const char* b,const char* c,sqlite3_int64 row,int mode,sqlite3_blob** out){int rc=sqlite3_blob_open(db,a,b,c,row,mode,out);if(rc==SQLITE_OK)Add(*out,Blob);return rc;}
int BlobClose(sqlite3_blob* p){int rc=sqlite3_blob_close(p);Drop(p,Blob);return rc;}
int Exec(sqlite3* db,const char* q,int(*cb)(void*,int,char**,char**),void* arg,char** error){int rc=sqlite3_exec(db,q,cb,arg,error);if(error&&*error)Add(*error,Error);if(rc!=SQLITE_OK){pthread_mutex_lock(&mutex);++sqlErrors;pthread_mutex_unlock(&mutex);}return rc;}
void SqlFree(void* p){sqlite3_free(p);Drop(p,Error,false);}
gchar* Lowercase(const gchar* s,gssize len){auto* p=g_utf8_strdown(s,len);Add(p,Lower);return p;}
gchar* Checksum(GChecksumType t,const guchar* p,gsize len){auto* value=g_compute_checksum_for_data(t,p,len);Add(value,Digest);return value;}
void GlibFree(gpointer p){DropGlib(p);(g_free)(p);}
__attribute__((destructor)) void Finish(){Emit("final");if(fd>=0){if(fsync(fd)!=0)CollectorError();if(close(fd)!=0)CollectorError();}}
}
// dyld interpose의 대체 함수에서 원래 심벌을 그대로 호출한다.
// 명시한 필드 형식으로 컴파일 시 시그니처를 확인한다. 콜백 캐스팅이나 ABI 우회를 쓰지 않는다.
#define INTERPOSE(replacement,original) __attribute__((used)) static const struct {decltype(&original) replacement_pointer;decltype(&original) original_pointer;} interpose_##replacement __attribute__((section("__DATA,__interpose")))={replacement,original}
INTERPOSE(GetBase,OrtGetApiBase);
INTERPOSE(Open,sqlite3_open);INTERPOSE(Open2,sqlite3_open_v2);INTERPOSE(Close,sqlite3_close);
INTERPOSE(Prepare,sqlite3_prepare_v2);INTERPOSE(Finalize,sqlite3_finalize);
INTERPOSE(BlobOpen,sqlite3_blob_open);INTERPOSE(BlobClose,sqlite3_blob_close);INTERPOSE(Exec,sqlite3_exec);INTERPOSE(SqlFree,sqlite3_free);
INTERPOSE(Lowercase,g_utf8_strdown);INTERPOSE(Checksum,g_compute_checksum_for_data);INTERPOSE(GlibFree,g_free);
