// 파일 용도: 실제 제품 TU와 SQLite를 사용한다. 할당 실패만 SDK 반환 직후 한 번 주입한다.
#include <sqlite3.h>
#include <cstdlib>
#include <new>
#include <cstring>
#include <cstdio>
#include <filesystem>
#include <iostream>
#include <string>
#include <vector>
#include <memory>
#include <map>
#include <mutex>
#include <functional>
#include <sstream>
#include <utility>
#include <exception>
static thread_local bool fail_new=false;
static bool injected=false;
void* operator new(std::size_t n) {if(fail_new){fail_new=false;injected=true;throw std::bad_alloc();}if(void* p=std::malloc(n?n:1))return p;throw std::bad_alloc();}
void operator delete(void* p) noexcept {std::free(p);}
void* operator new[](std::size_t n){return ::operator new(n);}
void operator delete[](void* p) noexcept {std::free(p);}
static sqlite3* last_db=nullptr;
static const char* prepare_fault=nullptr;
static bool column_fault=false,error_fault=false,bind_fault=false;
static void* error_allocation=nullptr;
static int opened=0,closed=0,busy_close=0;
static sqlite3_stmt* owned[512]{};
static sqlite3* owned_db[512]{};
static int tracking_error=0;
static void Track(sqlite3* db,sqlite3_stmt* stmt){if(!stmt)return;for(int i=0;i<512;++i)if(!owned[i]){owned[i]=stmt;owned_db[i]=db;return;}++tracking_error;}
static int ProbeFinalize(sqlite3_stmt* stmt){if(!stmt)return SQLITE_OK;for(int i=0;i<512;++i)if(owned[i]==stmt){owned[i]=nullptr;owned_db[i]=nullptr;return sqlite3_finalize(stmt);}++tracking_error;return SQLITE_MISUSE;}
static bool blob_fault=false;static int blobs=0;
static int ProbeBlobOpen(sqlite3* db,const char* a,const char* b,const char* c,sqlite3_int64 row,int mode,sqlite3_blob** out){int rc=sqlite3_blob_open(db,a,b,c,row,mode,out);if(rc==SQLITE_OK){++blobs;if(blob_fault){blob_fault=false;fail_new=true;}}return rc;}
static int ProbeBlobClose(sqlite3_blob* b){if(b)--blobs;return sqlite3_blob_close(b);}
static int ProbeSqliteOpen(const char* s,sqlite3** db){int rc=sqlite3_open(s,db);if(*db){last_db=*db;++opened;}return rc;}
static int ProbeSqliteOpenV2(const char* s,sqlite3** db,int f,const char* v){int rc=sqlite3_open_v2(s,db,f,v);if(*db){last_db=*db;++opened;}return rc;}
static int ProbeSqliteClose(sqlite3* db){int rc=sqlite3_close(db);if(db&&rc==SQLITE_OK)++closed;if(rc==SQLITE_BUSY)++busy_close;return rc;}
static int ProbeSqlitePrepare(sqlite3* db,const char* q,int n,sqlite3_stmt** s,const char** tail){int rc=sqlite3_prepare_v2(db,q,n,s,tail);if(rc==SQLITE_OK)Track(db,*s);if(rc==SQLITE_OK&&prepare_fault&&std::strstr(q,prepare_fault)){prepare_fault=nullptr;if(std::strstr(q,"recording_segments VALUES"))bind_fault=true;else fail_new=true;}return rc;}
// C++ 검증 경계에서 실제 bind가 끝난 뒤 SQLite의 C 호출 스택 밖에서 예외를 던진다.
// iostream 직렬화기가 bad_alloc을 잡을 수 있어 예외 경로의 판정 근거로 쓰지 않는다.
static int ProbeBindText(sqlite3_stmt* stmt,int i,const char* s,int n,void(*d)(void*)){int rc=sqlite3_bind_text(stmt,i,s,n,d);if(bind_fault){bind_fault=false;injected=true;throw std::bad_alloc();}return rc;}
static const unsigned char* ProbeSqliteColumn(sqlite3_stmt* s,int i){auto* p=sqlite3_column_text(s,i);if(p&&column_fault){column_fault=false;fail_new=true;}return p;}
static int Exec(sqlite3* db,const char* q,int(*cb)(void*,int,char**,char**),void* arg,char** e){int rc=sqlite3_exec(db,q,cb,arg,e);if(rc!=SQLITE_OK&&e&&*e&&error_fault){error_fault=false;error_allocation=*e;fail_new=true;}return rc;}
static void ProbeSqliteFree(void* p){if(p==error_allocation)error_allocation=nullptr;sqlite3_free(p);}
#define sqlite3_bind_text ProbeBindText
#define sqlite3_finalize ProbeFinalize
#define sqlite3_blob_open ProbeBlobOpen
#define sqlite3_blob_close ProbeBlobClose
#define sqlite3_open ProbeSqliteOpen
#define sqlite3_open_v2 ProbeSqliteOpenV2
#define sqlite3_close ProbeSqliteClose
#define sqlite3_prepare_v2 ProbeSqlitePrepare
#define sqlite3_column_text ProbeSqliteColumn
#define sqlite3_exec Exec
#define sqlite3_free ProbeSqliteFree
#include CATALOG_SOURCE
#include INCIDENT_SOURCE
#undef sqlite3_bind_text
#undef sqlite3_finalize
#undef sqlite3_blob_open
#undef sqlite3_blob_close
#undef sqlite3_open
#undef sqlite3_open_v2
#undef sqlite3_close
#undef sqlite3_prepare_v2
#undef sqlite3_column_text
#undef sqlite3_exec
#undef sqlite3_free
namespace recording {
struct RecordingAggregateResourceProbe {
 static bool Open(RecordingCatalog& c,std::string* e){return c.OpenSqliteLocked(e);}
 static sqlite3* Db(RecordingCatalog& c){return c.sqlite_db_;}
 static bool Project(RecordingCatalog& c,const RecordingMutationV1& m,std::string* e,bool own=true){return c.ProjectMutationSqliteInTransactionLocked(m,e,nullptr,own);}
};
}
static int failures=0;
static void Check(const char* id,bool ok){std::cout<<(ok?"PASS ":"FAIL ")<<id<<'\n';if(!ok)++failures;}
static int Stmts(sqlite3* db){int n=0;for(int i=0;i<512;++i)if(owned[i]&&owned_db[i]==db)++n;return n;}
static void CleanupLeaked(sqlite3* db){for(int i=0;i<512;++i)if(owned[i]&&owned_db[i]==db)ProbeFinalize(owned[i]);sqlite3_exec(db,"ROLLBACK",nullptr,nullptr,nullptr);}
static recording::RecordingMutationV1 Mutation(const std::string& id){
 recording::RecordingSegmentV1 s;s.segment_id=id;s.source_id="source-1";s.channel_id="channel-1";s.stream_epoch_id="epoch-1";
 s.start={1000,0,1,1000000000};s.end={2000,1000000000,1,1000000000};s.container="mp4";s.video_codecs={"h264"};s.audio_omitted_reason="source-no-audio";s.size_bytes=12;s.checksum_sha256=std::string(64,'a');s.retention_class=recording::RecordingRetentionClass::Continuous;s.lifecycle=recording::RecordingLifecycle::Finalized;s.created_at_ms=1000;s.finalized_at_ms=2000;
 recording::RecordingMutationV1 m;m.mutation_id="mutation-"+id;m.entity_id=id;m.mutation_type=recording::RecordingMutationType::SegmentFinalized;m.occurred_at_ms=2000;m.payload_json="{\"segment\":"+recording::SerializeRecordingSegmentV1(s)+",\"mediaRelpath\":\"segment.mp4\"}";return m;
}
int main(int argc,char** argv){try{
 std::cout<<std::unitbuf;if(argc!=2)return 2;std::filesystem::path root=argv[1];std::filesystem::create_directories(root);std::string error;
 std::cout<<"SQLite "<<sqlite3_libversion()<<'\n';
 {
 recording::RecordingJournal journal(root/"journal.jsonl");recording::RecordingCatalog catalog(journal,{root/"catalog.sqlite",root,true});
 using P=recording::RecordingAggregateResourceProbe;Check("catalog-open",P::Open(catalog,&error));auto* db=P::Db(catalog);if(!db)throw std::runtime_error("catalog absent");
 auto m=Mutation("segment-1");Check("catalog-normal-projection",P::Project(catalog,m,&error));Check("catalog-normal-statement-release",Stmts(db)==0);
 auto m2=Mutation("segment-2");prepare_fault="INSERT OR IGNORE INTO recording_segments VALUES";injected=false;bool oom=false;
 try{P::Project(catalog,m2,&error);}catch(const std::bad_alloc&){oom=true;}
 fail_new=false;prepare_fault=nullptr;Check("catalog-bind-boundary-fault-exact",injected&&oom);
 int retained=Stmts(db);std::cout<<"OBS catalog-retained="<<retained<<" autocommit="<<sqlite3_get_autocommit(db)<<'\n';
 Check("catalog-exception-statement-release",retained==0);Check("catalog-exception-rollback",sqlite3_get_autocommit(db)!=0);CleanupLeaked(db);
 Check("catalog-retry-after-exception",P::Project(catalog,m2,&error));
 sqlite3_exec(db,"BEGIN",nullptr,nullptr,nullptr);auto m3=Mutation("segment-3");prepare_fault="INSERT OR IGNORE INTO recording_segments VALUES";injected=false;oom=false;
 try{P::Project(catalog,m3,&error,false);}catch(const std::bad_alloc&){oom=true;}
 fail_new=false;prepare_fault=nullptr;Check("catalog-caller-transaction-preserved",oom&&injected&&!sqlite3_get_autocommit(db));Check("catalog-caller-transaction-statement-release",Stmts(db)==0);CleanupLeaked(db);
 error_fault=true;injected=false;oom=false;
 try{recording::Exec(db,"SELECT definitely_absent_column_with_long_error FROM definitely_absent_table",&error);}catch(const std::bad_alloc&){oom=true;}
 fail_new=false;Check("catalog-error-string-fault-exact",oom&&injected);Check("catalog-error-buffer-release",error_allocation==nullptr);if(error_allocation)ProbeSqliteFree(error_allocation);
 Check("catalog-sql-error-not-success",!recording::Exec(db,"SELECT absent_column FROM absent_table",&error));Check("catalog-error-recovery",recording::Exec(db,"SELECT 1",&error)&&Stmts(db)==0);
#if EXTERNAL_OWNER_FIXED
 sqlite3_exec(db,"CREATE TABLE b_current(value_json BLOB)",nullptr,nullptr,nullptr);
 recording::EventRecordingLinkV1 event;event.completeness_reason=std::string(200,'x');const auto text=recording::SerializeEventRecordingLinkV1(event);const auto query="INSERT INTO b_current VALUES(zeroblob("+std::to_string(text.size())+"))";sqlite3_exec(db,query.c_str(),nullptr,nullptr,nullptr);
 Check("catalog-blob-normal",recording::WriteEventCacheBlob(db,event,text.size(),&error)&&blobs==0);
 blob_fault=true;injected=false;oom=false;bool blob_result=true;try{blob_result=recording::WriteEventCacheBlob(db,event,text.size(),&error);}catch(const std::bad_alloc&){oom=true;}
 fail_new=false;blob_fault=false;Check("catalog-blob-fault-exact",injected&&(oom||!blob_result));Check("catalog-blob-exception-release",blobs==0);
 Check("catalog-blob-length-rejection",!recording::WriteEventCacheBlob(db,event,1,&error)&&blobs==0);
 Check("catalog-blob-recovery",recording::WriteEventCacheBlob(db,event,text.size(),&error)&&blobs==0);
#endif
 }
 Check("catalog-connection-close",opened==closed&&busy_close==0);
 {
 analysis::IncidentMemoryIndex index;analysis::IncidentMemoryIndexConfig cfg;cfg.sqlite_path=(root/"incident.sqlite").string();
 Check("incident-open-fts",index.Open(cfg,&error)&&index.Report().backend=="sqlite-fts5");auto* db=last_db;
 analysis::IncidentProjectionDocument d;d.document_id="document-1-long-identity";d.source_kind="event-record";d.title="harbor person movement";d.summary="observed person in harbor";d.searchable_text="person harbor movement";d.tokens={"person","harbor","movement"};
 Check("incident-normal-upsert",index.Upsert(d,&error));Check("incident-normal-finalize",Stmts(db)==0);
 prepare_fault="REPLACE INTO incident_memory_documents";injected=false;bool oom=false;
 try{index.Upsert(d,&error);}catch(const std::bad_alloc&){oom=true;}
 fail_new=false;prepare_fault=nullptr;Check("incident-serializer-fault-exact",injected&&oom);std::cout<<"OBS incident-retained="<<Stmts(db)<<'\n';Check("incident-exception-statement-release",Stmts(db)==0);CleanupLeaked(db);
 Check("incident-upsert-recovery",index.Upsert(d,&error));
 std::vector<analysis::IncidentMemorySearchHit> hits;column_fault=true;injected=false;oom=false;
 try{index.Search({"harbor",10},&hits,&error);}catch(const std::bad_alloc&){oom=true;}
 fail_new=false;column_fault=false;Check("incident-cursor-fault-exact",injected&&oom);Check("incident-cursor-exception-release",Stmts(db)==0);CleanupLeaked(db);
 Check("incident-search-recovery",index.Search({"harbor",10},&hits,&error)&&!hits.empty());
 column_fault=true;injected=false;oom=false;
 try{index.Open(cfg,&error);}catch(const std::bad_alloc&){oom=true;}
 fail_new=false;column_fault=false;Check("incident-reopen-fault-exact",injected&&oom);
 // 다시 열기에 실패하면 로딩용 statement와 연결을 즉시 반환해야 한다.
 Check("incident-partial-open-release",opened==closed);
 if(opened!=closed){CleanupLeaked(last_db);} // baseline-only test cleanup, before normal retry
 Check("incident-reopen-recovery",index.Open(cfg,&error)&&index.Report().document_count==1);
 for(int i=0;i<3;++i)Check("incident-repeat-open-close",index.Open(cfg,&error)&&Stmts(last_db)==0);
 }
 Check("all-connections-released",opened==closed&&busy_close==0);Check("statement-tracker-not-sdk-internals",tracking_error==0);
 std::cout<<"COUNTS opened="<<opened<<" closed="<<closed<<" busy="<<busy_close<<" failures="<<failures<<'\n';return failures?1:0;
 }catch(const std::exception& e){std::cerr<<"TEST_ENGINE_ERROR "<<e.what()<<'\n';return 2;}}
