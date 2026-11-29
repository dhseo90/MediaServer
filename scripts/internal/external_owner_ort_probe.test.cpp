// 파일 용도: 실제 SDK 호출을 전달하고 소유 수와 지정한 일회 실패만 주입한다.
#define ORT_API_MANUAL_INIT
#include <onnxruntime_cxx_api.h>
#include <glib.h>
#include <cstdlib>
#include <new>
#include <iostream>
#include <string>
#include <atomic>
#include <thread>
#include <vector>
#include <type_traits>
#include <utility>
static thread_local bool fail_new=false;static bool injected=false,lower_fault=false;
static void* digest_live=nullptr;static int digest_acquired=0,digest_freed=0;static bool digest_fault=false,digest_null=false;
static void* lower_live=nullptr;static bool lower_null=false;static int lower_acquired=0,lower_freed=0,lower_invalid_free=0;
void* operator new(std::size_t n){if(fail_new){fail_new=false;injected=true;throw std::bad_alloc();}if(void* p=std::malloc(n?n:1))return p;throw std::bad_alloc();}
void operator delete(void* p) noexcept{std::free(p);}
void* operator new[](std::size_t n){return ::operator new(n);}
void operator delete[](void* p) noexcept{std::free(p);}
static gchar* Lower(const gchar* s,gssize n){if(lower_null){lower_null=false;injected=true;return nullptr;}auto* p=g_utf8_strdown(s,n);lower_live=p;if(p)++lower_acquired;if(lower_fault){lower_fault=false;fail_new=true;}return p;}
static gchar* Digest(GChecksumType type,const guchar* bytes,gsize length){if(digest_null){digest_null=false;injected=true;return nullptr;}auto* p=g_compute_checksum_for_data(type,bytes,length);digest_live=p;if(p)++digest_acquired;if(digest_fault){digest_fault=false;fail_new=true;}return p;}
static void Free(gpointer p){if(p&&p==digest_live){digest_live=nullptr;++digest_freed;g_free(p);return;}if(p){if(p!=lower_live){++lower_invalid_free;return;}++lower_freed;lower_live=nullptr;}g_free(p);}
#define g_compute_checksum_for_data Digest
#define g_utf8_strdown Lower
#define g_free Free
#include ENCODER_SOURCE
#undef g_compute_checksum_for_data
#undef g_utf8_strdown
#undef g_free
static const OrtApi* real_api=nullptr;
static int sessions=0,creates=0,releases=0,create_calls=0,fail_create=0,values=0,runs=0;
static bool run_fault=false,tensor_fault=false,callback_throw=false;static int callback_errors=0,envs=0,env_created=0,env_released=0,owner_errors=0;
static OrtStatus* ORT_API_CALL Create(const OrtEnv* env,const ORTCHAR_T* path,const OrtSessionOptions* options,OrtSession** out) noexcept {++create_calls;if(fail_create==create_calls){injected=true;return real_api->CreateStatus(ORT_FAIL,"synthetic session construction failure");}auto* s=real_api->CreateSession(env,path,options,out);if(!s){++sessions;++creates;}return s;}
static void ORT_API_CALL Release(OrtSession* s){if(s){--sessions;++releases;}real_api->ReleaseSession(s);}
static OrtStatus* ORT_API_CALL Tensor(const OrtMemoryInfo* info,void* data,size_t len,const int64_t* shape,size_t dims,ONNXTensorElementDataType type,OrtValue** out) noexcept {if(tensor_fault){tensor_fault=false;injected=true;return real_api->CreateStatus(ORT_FAIL,"synthetic tensor construction failure");}auto* s=real_api->CreateTensorWithDataAsOrtValue(info,data,len,shape,dims,type,out);if(!s)++values;return s;}
static void ORT_API_CALL ReleaseValue(OrtValue* v){if(v)--values;real_api->ReleaseValue(v);}
static OrtStatus* ORT_API_CALL Run(OrtSession* s,const OrtRunOptions* o,const char* const* names,const OrtValue* const* in,size_t n,const char* const* outnames,size_t m,OrtValue** out) noexcept {try {if(callback_throw){callback_throw=false;throw std::bad_alloc();}if(run_fault){run_fault=false;injected=true;return real_api->CreateStatus(ORT_FAIL,"synthetic inference failure");}auto* status=real_api->Run(s,o,names,in,n,outnames,m,out);if(!status){++runs;for(size_t i=0;i<m;++i)if(out[i])++values;}return status;}catch(...){++callback_errors;return real_api->CreateStatus(ORT_FAIL,"test callback internal exception");}}
static OrtStatus* ORT_API_CALL CreateEnv(OrtLoggingLevel level,const char* name,OrtEnv** out) noexcept {auto* status=real_api->CreateEnv(level,name,out);if(!status){++envs;++env_created;}return status;}
static void ORT_API_CALL ReleaseEnv(OrtEnv* env){if(env){if(sessions)++owner_errors;--envs;++env_released;}real_api->ReleaseEnv(env);}
// C++17 형식 비교에 설치된 SDK의 예외 명세를 포함하며 캐스팅하지 않는다.
static_assert(std::is_same_v<decltype(&Create),decltype(OrtApi::CreateSession)>);
static_assert(std::is_same_v<decltype(&Tensor),decltype(OrtApi::CreateTensorWithDataAsOrtValue)>);
static_assert(std::is_same_v<decltype(&Run),decltype(OrtApi::Run)>);
static_assert(std::is_same_v<decltype(&Release),decltype(OrtApi::ReleaseSession)>);
static_assert(std::is_same_v<decltype(&ReleaseValue),decltype(OrtApi::ReleaseValue)>);
static_assert(std::is_same_v<decltype(&CreateEnv),decltype(OrtApi::CreateEnv)>);
static_assert(std::is_same_v<decltype(&ReleaseEnv),decltype(OrtApi::ReleaseEnv)>);
using ThrowingCreate=OrtStatus* (ORT_API_CALL *)(const OrtEnv*,const ORTCHAR_T*,const OrtSessionOptions*,OrtSession**);
static_assert(!std::is_convertible_v<ThrowingCreate,decltype(OrtApi::CreateSession)>);
static int failures=0;
static void Check(const char* id,bool ok){std::cout<<(ok?"PASS ":"FAIL ")<<id<<'\n';if(!ok)++failures;}
int main(int argc,char** argv){try{std::cout<<std::unitbuf;if(argc!=2)return 2;real_api=OrtGetApiBase()->GetApi(ORT_API_VERSION);OrtApi api=*real_api;api.CreateEnv=CreateEnv;api.ReleaseEnv=ReleaseEnv;api.CreateSession=Create;api.ReleaseSession=Release;api.CreateTensorWithDataAsOrtValue=Tensor;api.ReleaseValue=ReleaseValue;api.Run=Run;Ort::InitApi(&api);std::cout<<"ORT "<<OrtGetApiBase()->GetVersionString()<<'\n';
 char** providers=nullptr;int provider_count=0;Ort::ThrowOnError(real_api->GetAvailableProviders(&providers,&provider_count));bool cpu=false;for(int i=0;i<provider_count;++i){std::cout<<"PROVIDER "<<providers[i]<<'\n';if(std::string(providers[i])=="CPUExecutionProvider")cpu=true;}Ort::ThrowOnError(real_api->ReleaseAvailableProviders(providers,provider_count));Check("ort-provider-cpu-available",cpu);
 {
 const auto token_path=std::filesystem::path(argv[1])/"upstream/tokenizer.model";
 digest_fault=true;injected=false;bool failed=false;try{analysis::VerifiedBytes(token_path,analysis::Siglip2Encoder::kTokenizerBytes,analysis::Siglip2Encoder::kTokenizerSha256);}catch(const std::bad_alloc&){failed=true;}fail_new=false;
 Check("glib-checksum-allocation-exception",failed&&injected&&digest_live==nullptr);
 digest_null=true;injected=false;failed=false;try{analysis::VerifiedBytes(token_path,analysis::Siglip2Encoder::kTokenizerBytes,analysis::Siglip2Encoder::kTokenizerSha256);}catch(const std::runtime_error& e){failed=std::string(e.what())=="SigLIP2 asset checksum failed";}
 Check("glib-checksum-null-rejected",failed&&injected&&digest_live==nullptr);
 auto bytes=analysis::VerifiedBytes(token_path,analysis::Siglip2Encoder::kTokenizerBytes,analysis::Siglip2Encoder::kTokenizerSha256);Check("glib-checksum-recovery",bytes.size()==analysis::Siglip2Encoder::kTokenizerBytes&&digest_live==nullptr);
 }
 {
 analysis::Siglip2Encoder encoder(argv[1]);Check("ort-two-real-sessions",sessions==2);Check("ort-env-live",envs==1);
 auto tokens=encoder.TokenizeText("a person near the harbor");Check("tokenizer-normal-release",lower_live==nullptr&&tokens.size()==64);
 lower_fault=true;injected=false;bool oom=false;
 try{encoder.TokenizeText(std::string(180,'A'));}catch(const std::bad_alloc&){oom=true;}
 fail_new=false;lower_fault=false;Check("glib-normalization-fault-exact",oom&&injected);Check("glib-exception-release",lower_live==nullptr);if(lower_live)Free(lower_live);
 lower_null=true;injected=false;bool null_rejected=false;try{encoder.TokenizeText("camera");}catch(const std::runtime_error& e){null_rejected=std::string(e.what())=="SigLIP2 lowercase failed";}Check("glib-null-return-rejected",null_rejected&&injected&&lower_live==nullptr);
 auto info=encoder.InspectText("A PERSON");Check("glib-copy-survives-free",info.encoder_text=="a person"&&lower_live==nullptr);
 auto vector=encoder.EncodeText("a person near the harbor");Check("ort-inference-output-owned",vector.size()==768&&values==0&&runs==1);
 run_fault=true;injected=false;bool failed=false;try{encoder.EncodeText("harbor");}catch(const std::runtime_error&){failed=true;}Check("ort-inference-failure-release",failed&&injected&&values==0);
 tensor_fault=true;injected=false;bool tensor_rejected=false;try{encoder.EncodeText("tree");}catch(const Ort::Exception& e){tensor_rejected=e.GetOrtErrorCode()==ORT_FAIL;}Check("ort-value-create-failure",injected&&tensor_rejected&&values==0);
 callback_throw=true;int prior_errors=callback_errors;bool callback_rejected=false;try{encoder.EncodeText("boat");}catch(const std::runtime_error& e){callback_rejected=std::string(e.what())=="SigLIP2 local inference failed";}Check("ort-callback-exception-status",callback_rejected&&callback_errors==prior_errors+1&&values==0);
 auto after=encoder.EncodeText("a car");Check("ort-inference-recovery",after.size()==768&&values==0);
 bool invalid=false;try{encoder.EncodeText("");}catch(const analysis::Siglip2Encoder::TextInputError& e){invalid=std::string(e.code())=="visual-text-empty";}Check("ort-invalid-input-no-allocation",invalid&&values==0&&sessions==2);
 std::atomic<int> ok{0};std::thread a([&]{try{if(encoder.EncodeText("tree").size()==768)++ok;}catch(...){ok-=100;}});std::thread b([&]{try{if(encoder.EncodeText("road").size()==768)++ok;}catch(...){ok-=100;}});a.join();b.join();Check("ort-concurrent-calls-joined",ok==2&&values==0);
 }
 Check("ort-destruction-release",sessions==0&&creates==releases&&values==0);
 fail_create=create_calls+2;injected=false;bool failed=false;try{analysis::Siglip2Encoder encoder(argv[1]);}catch(const std::runtime_error& e){failed=std::string(e.what())=="SigLIP2 text model is invalid";}Check("ort-partial-construction-failure",failed&&injected);Check("ort-partial-construction-release",sessions==0&&creates==releases&&values==0);
 fail_create=0;{analysis::Siglip2Encoder encoder(argv[1]);Check("ort-recreate-after-failure",sessions==2&&encoder.TokenizeText("camera").size()==64);}Check("ort-final-release",sessions==0&&creates==releases&&values==0&&lower_live==nullptr);
 Check("ort-env-final-release",envs==0&&env_created==env_released&&owner_errors==0);Check("glib-ref-balance-no-double-free",lower_acquired==lower_freed&&lower_invalid_free==0);Check("ort-no-unexpected-callback-error",callback_errors==1);Check("glib-checksum-final-balance",digest_acquired==digest_freed&&digest_live==nullptr);
 std::cout<<"COUNTS envCreated="<<env_created<<" envReleased="<<env_released<<" digestAcquired="<<digest_acquired<<" digestFreed="<<digest_freed<<" lowerAcquired="<<lower_acquired<<" lowerFreed="<<lower_freed<<" callbackErrors="<<callback_errors<<" creates="<<creates<<" releases="<<releases<<" values="<<values<<" runs="<<runs<<" failures="<<failures<<'\n';return failures?1:0;
 }catch(const std::exception& e){std::cerr<<"TEST_ENGINE_ERROR "<<e.what()<<'\n';return 2;}}
