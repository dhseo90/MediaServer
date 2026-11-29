// 파일 용도: 검증 전용 TU에서만 사용한다. 제품 allocator 판정/Writer 반환값을 바꾸지 않는다.
#pragma once
#include "vp01_recording_readiness.h"
#include "vp01_r05_dispatch_gate.h"
#include "core/packet_byte_budget.h"
#include "media_types.h"
#include <atomic>
#include <functional>
#include <fstream>
#include <iomanip>
#include <map>
#include <sstream>
#include <vector>
namespace vp05 {
inline std::string Q(const std::string& s){std::ostringstream o;o<<std::quoted(s);return o.str();}
inline std::mutex log_mu;
inline std::vector<std::string> rows;
inline std::map<std::string,std::uint64_t> accepted;
inline void Log(std::string row){std::lock_guard lock(log_mu);rows.push_back(std::move(row));}
inline void Write(const std::string& path){std::lock_guard lock(log_mu);std::ofstream o(path);for(const auto& r:rows)o<<r<<'\n';if(!o)throw std::runtime_error("R05 observation I/O");}
inline std::uint64_t Accepted(const std::string& channel){std::lock_guard lock(log_mu);return accepted[channel];}
struct RequestContext {std::string source,generation,subscription;std::uint64_t ordinal{};};
inline thread_local RequestContext request;
inline std::map<std::string,std::string> source_keys;
inline void Source(const std::string& generation,const std::string& key){std::lock_guard lock(log_mu);source_keys.emplace(generation,key);}
inline void Callback(const std::string& id,const media::Packet& p){
 const auto generation=p.observation?p.observation->source_generation:"";
 std::string key;{std::lock_guard lock(log_mu);auto it=source_keys.find(generation);if(it!=source_keys.end())key=it->second;}
 request={key,generation,id,p.observation?p.observation->ordinal:0};
}
inline thread_local bool pressure_request=false;
inline thread_local const void* pressure_budget_state=nullptr;
struct ReserveObserver {
 virtual ~ReserveObserver()=default;
 virtual void Before(const void*,const std::string&,std::uint64_t) noexcept=0;
 virtual void After(const void*,const std::string&,std::uint64_t,core::PacketAdmissionStatus,const core::PacketByteBudget::Snapshot&) noexcept=0;
};
inline std::shared_ptr<ReserveObserver> reserve_observer;
inline std::string Budget(const core::PacketByteBudget::Snapshot& b){return "\"cap\":"+std::to_string(b.cap)+",\"used\":"+std::to_string(b.used)+",\"reserved\":"+std::to_string(b.reserved)+",\"committed\":"+std::to_string(b.committed)+",\"live\":"+std::to_string(b.live)+",\"valid\":"+(b.valid?"true":"false");}
struct Finally {std::function<void()> fn;~Finally(){try{fn();}catch(...){std::fputs("R05_OBSERVATION_ERROR\n",stderr);}}};
inline void Writer(const std::string& channel,const std::string& epoch,const media::Packet& p,const char* reason,
 std::uint64_t before,std::uint64_t after,bool started,bool open,bool failed,bool recovery){
 std::ostringstream o;o<<"{\"kind\":\"writer\",\"channel\":"<<Q(channel)<<",\"recordingGeneration\":"<<Q(epoch)
 <<",\"sourceGeneration\":"<<Q(p.observation?p.observation->source_generation:"")<<",\"ordinal\":"<<(p.observation?p.observation->ordinal:0)
 <<",\"pts\":"<<(p.observation&&p.observation->pts_ns?std::to_string(*p.observation->pts_ns):"null")
 <<",\"originalDts\":"<<(p.observation&&p.observation->dts_ns?std::to_string(*p.observation->dts_ns):"null")
 <<",\"key\":"<<p.is_key_frame<<",\"reason\":"<<Q(after>before?"ACCEPTED":reason)<<",\"acceptedBefore\":"<<before<<",\"acceptedAfter\":"<<after
 <<",\"started\":"<<started<<",\"segmentOpen\":"<<open<<",\"inputFailed\":"<<failed<<",\"recoveryPending\":"<<recovery<<"}";
 std::lock_guard lock(log_mu);accepted[channel]=after;rows.push_back(o.str());
}
inline void Session(const std::string& channel,const media::Packet& p,const char* reason,int api,
 std::uint64_t admitted,std::uint64_t rejected,bool started,bool failed){
 Log("{\"kind\":\"session\",\"channel\":"+Q(channel)+",\"sourceGeneration\":"+Q(p.observation?p.observation->source_generation:"")+",\"ordinal\":"+std::to_string(p.observation?p.observation->ordinal:0)+",\"reason\":"+Q(reason)+",\"apiReturn\":"+std::to_string(api)+",\"admitted\":"+std::to_string(admitted)+",\"rejected\":"+std::to_string(rejected)+",\"writerStarted\":"+std::to_string(started)+",\"inputFailed\":"+std::to_string(failed)+"}");
}
}
