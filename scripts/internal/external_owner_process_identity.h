// 파일 용도: SDK 관측기와 독립 RSS 측정기가 공유하는 macOS 프로세스 식별 정보다.
#pragma once
#include <libproc.h>
#include <sys/proc_info.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <cerrno>
#include <cstdio>
#include <cstring>
#include <unistd.h>
struct ExternalProcessIdentity {
 int pid=0,ppid=0,pgid=0,status=0; unsigned long long seconds=0,micros=0,parentSeconds=0,parentMicros=0;
 unsigned long long device=0,inode=0,fileSize=0,mtimeSeconds=0,mtimeNanos=0;
 char executableHex[PROC_PIDPATHINFO_MAXSIZE*2+1]{}; bool valid=false; int error=0;
};
inline ExternalProcessIdentity ExternalIdentity(int pid) {
 ExternalProcessIdentity x; x.pid=pid; proc_bsdinfo a{},b{},parent{};char exe[PROC_PIDPATHINFO_MAXSIZE]{};struct stat st{};
 errno=0;if(proc_pidinfo(pid,PROC_PIDTBSDINFO,0,&a,sizeof(a))!=sizeof(a)){x.error=errno;return x;}
 if(a.pbi_pid!=static_cast<unsigned>(pid)||!a.pbi_start_tvsec||a.pbi_start_tvusec>=1000000){x.error=EINVAL;return x;}
 x.seconds=a.pbi_start_tvsec;x.micros=a.pbi_start_tvusec;x.ppid=a.pbi_ppid;x.pgid=a.pbi_pgid;x.status=a.pbi_status;
 if(proc_pidpath(pid,exe,sizeof(exe))<=0||stat(exe,&st)!=0){x.error=errno?errno:EINVAL;return x;}
 if(proc_pidinfo(pid,PROC_PIDTBSDINFO,0,&b,sizeof(b))!=sizeof(b)||a.pbi_start_tvsec!=b.pbi_start_tvsec||a.pbi_start_tvusec!=b.pbi_start_tvusec||a.pbi_ppid!=b.pbi_ppid){x.error=ESTALE;return x;}
 if(proc_pidinfo(x.ppid,PROC_PIDTBSDINFO,0,&parent,sizeof(parent))==sizeof(parent)&&parent.pbi_pid==static_cast<unsigned>(x.ppid)){x.parentSeconds=parent.pbi_start_tvsec;x.parentMicros=parent.pbi_start_tvusec;}
 const char* hex="0123456789abcdef";for(size_t i=0;exe[i];++i){const auto c=static_cast<unsigned char>(exe[i]);x.executableHex[i*2]=hex[c>>4];x.executableHex[i*2+1]=hex[c&15];}
 x.device=st.st_dev;x.inode=st.st_ino;x.fileSize=st.st_size;x.mtimeSeconds=st.st_mtimespec.tv_sec;x.mtimeNanos=st.st_mtimespec.tv_nsec;x.valid=true;return x;
}
inline int ExternalIdentityJson(char* out,size_t size,const ExternalProcessIdentity& x){return std::snprintf(out,size,"{\"pid\":%d,\"startIdentity\":\"macos:%llu:%llu\",\"ppid\":%d,\"parentStartIdentity\":\"macos:%llu:%llu\",\"pgid\":%d,\"processStatus\":%d,\"executableHex\":\"%s\",\"device\":\"%llu\",\"inode\":\"%llu\",\"fileSize\":\"%llu\",\"mtimeSeconds\":\"%llu\",\"mtimeNanos\":\"%llu\",\"valid\":%s,\"error\":%d}",x.pid,x.seconds,x.micros,x.ppid,x.parentSeconds,x.parentMicros,x.pgid,x.status,x.executableHex,x.device,x.inode,x.fileSize,x.mtimeSeconds,x.mtimeNanos,x.valid?"true":"false",x.error);}
inline double ExternalClockMs(){struct timeval t{};gettimeofday(&t,nullptr);return double(t.tv_sec)*1000.0+double(t.tv_usec)/1000.0;}
