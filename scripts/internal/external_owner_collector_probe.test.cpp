// 파일 용도: SDK 수집기의 프로세스 식별과 수명 관측을 검사한다.
#include "external_owner_process_identity.h"
#include <glib.h>
#include <sqlite3.h>
#include <spawn.h>
#include <sys/wait.h>
#include <cstdio>
extern char** environ;
int main(int argc,char** argv){
 auto* s=g_utf8_strdown("COLLECTOR",-1);if(!s)return 2;g_free(s);sqlite3* db=nullptr;sqlite3_stmt* st=nullptr;
 if(sqlite3_open(":memory:",&db)!=SQLITE_OK)return 3;if(sqlite3_prepare_v2(db,"SELECT 1",-1,&st,nullptr)!=SQLITE_OK)return 4;if(sqlite3_step(st)!=SQLITE_ROW)return 5;sqlite3_finalize(st);if(sqlite3_close(db)!=SQLITE_OK)return 6;
 if(argc==1){std::puts("READY");std::fflush(stdout);char c;if(read(STDIN_FILENO,&c,1)!=1)return 7;pid_t child=0;char* args[]={argv[0],const_cast<char*>("child"),nullptr};if(posix_spawn(&child,argv[0],nullptr,nullptr,args,environ)!=0)return 8;int status=0;if(waitpid(child,&status,0)!=child||!WIFEXITED(status)||WEXITSTATUS(status)!=0)return 9;}
 return 0;
}
