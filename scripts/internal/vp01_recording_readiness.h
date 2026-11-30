#pragma once
// 파일 용도: R06 검증용 관측 상태. 제품 반환값/Writer 상태/Accepted를 생성하거나 수정하지 않는다.
#include "media_types.h"
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <fstream>
#include <functional>
#include <iomanip>
#include <map>
#include <mutex>
#include <optional>
#include <sstream>
#include <vector>
namespace vp06 {
using Clock=std::chrono::steady_clock;
struct ReadyState {
 std::string channel,epoch,recording_generation,source,generation,subscription,reason,event;
 std::uintptr_t session{},writer{},writer_impl{};std::uint64_t incarnation{},sequence{},ordinal{},callbacks{},keyframes{},accepted{},rejected{};
 bool registered=false,registration_seen=false,policy=false,start_returned=false,writer_started=false,accepted_known=false,failed=false,stopped=false;
};
struct Ticket {std::string channel,epoch;std::uintptr_t session{},writer{};std::uint64_t incarnation{};};
struct Decision {bool ready=false,failed=false;std::string reason;};
inline Ticket Bind(const ReadyState& s){return {s.channel,s.epoch,s.session,s.writer,s.incarnation};}
inline Decision Evaluate(const ReadyState& s,const Ticket& t,const std::string& source,const std::string& generation,bool expired=false){
 auto wait=[&](const char* why){return Decision{false,expired,why};};
 if(t.incarnation&&(s.incarnation!=t.incarnation||s.session!=t.session||s.writer!=t.writer||s.epoch!=t.epoch))return {false,true,"OWNER_GENERATION_MISMATCH"};
 if(s.failed)return {false,true,s.reason};if(s.stopped)return {false,true,"RECORDER_STOPPED"};
 if(!s.registered)return wait("REGISTRATION_NOT_READY");
 if(!s.policy)return {false,s.incarnation!=0||expired,"POLICY_NOT_READY"};
 if(!s.start_returned)return wait("RECORDER_START_PENDING");
 if(!s.callbacks)return wait("CALLBACK_NOT_OBSERVED");
 if(s.generation.empty()||!s.ordinal)return {false,true,"CALLBACK_IDENTITY_UNKNOWN"};
 if(s.source!=source||(!generation.empty()&&s.generation!=generation))return {false,true,"SOURCE_GENERATION_MISMATCH"};
 if(!s.keyframes)return wait("KEYFRAME_NOT_OBSERVED");
 if(!s.writer_started)return wait("WRITER_NOT_READY");
 if(!s.accepted_known||!s.accepted)return wait("FIRST_PACKET_NOT_ACCEPTED");
 if(s.recording_generation.empty()||!s.writer_impl)return {false,true,"WRITER_GENERATION_UNKNOWN"};
 return {true,false,"FIRST_PACKET_ACCEPTED"};
}
inline bool NormalProgress(const ReadyState& before,const ReadyState& after){
 const auto d=Evaluate(after,Bind(before),before.source,before.generation);
 return d.ready&&!d.failed&&after.recording_generation==before.recording_generation&&after.writer_impl==before.writer_impl&&after.accepted>before.accepted&&after.rejected==before.rejected;
}
class Readiness {
 std::mutex mu_;std::condition_variable cv_;std::map<std::string,ReadyState> current_;
 std::vector<ReadyState> history_;std::uint64_t sequence_=0;
 void Publish(ReadyState& s,const char* event){s.event=event;s.sequence=++sequence_;history_.push_back(s);cv_.notify_all();}
 bool Match(const ReadyState& s,const void* owner,const std::string& epoch){return s.session==reinterpret_cast<std::uintptr_t>(owner)&&s.epoch==epoch;}
public:
 void Registration(const std::string& ch,int status){std::lock_guard lock(mu_);auto& s=current_[ch];s.channel=ch;s.registration_seen=true;s.registered=status>=200&&status<300;if(!s.registered){s.failed=true;s.reason="SOURCE_REGISTRATION_FAILED";}Publish(s,"REGISTERED");}
 void Policy(const std::string& ch,bool ready){std::lock_guard lock(mu_);auto& s=current_[ch];s.channel=ch;s.policy=ready;Publish(s,"POLICY_READY");}
 void Created(const std::string& ch,const std::string& epoch,const void* owner,const void* writer){std::lock_guard lock(mu_);auto& s=current_[ch];const bool reg=s.registered,seen=s.registration_seen,policy=s.policy;s={};s.channel=ch;s.epoch=epoch;s.subscription="recording:"+ch;s.session=reinterpret_cast<std::uintptr_t>(owner);s.writer=reinterpret_cast<std::uintptr_t>(writer);s.registered=reg;s.registration_seen=seen;s.policy=policy;s.incarnation=sequence_+1;Publish(s,"RECORDER_START_REQUESTED");}
 void Started(const std::string& ch,const std::string& epoch,const void* owner,const std::string& source){std::lock_guard lock(mu_);auto& s=current_[ch];if(!Match(s,owner,epoch))return;s.start_returned=true;s.source=source;Publish(s,"START_RETURNED");}
 void Failure(const std::string& ch,const std::string& epoch,const void* owner,const char* reason){std::lock_guard lock(mu_);auto& s=current_[ch];if(!Match(s,owner,epoch))return;s.failed=true;s.reason=reason;Publish(s,"FAILED");}
 void Stop(const std::string& ch,const std::string& epoch,const void* owner){std::lock_guard lock(mu_);auto& s=current_[ch];if(!Match(s,owner,epoch))return;s.stopped=true;Publish(s,"STOPPED");}
 void Packet(const std::string& ch,const std::string& epoch,const void* owner,const std::string& source,const media::Packet& p,bool started,std::optional<std::uint64_t> accepted,std::uint64_t rejected,bool failed,const char* reason,bool entry,int api=-1){
  std::lock_guard lock(mu_);auto& s=current_[ch];if(!Match(s,owner,epoch))return;
  const auto generation=p.observation?p.observation->source_generation:std::string();
  if(!s.generation.empty()&&s.generation!=generation){s.failed=true;s.reason="CALLBACK_GENERATION_CHANGED";}
  s.source=source;s.generation=generation;s.ordinal=p.observation?p.observation->ordinal:0;
  if(entry){++s.callbacks;if(p.is_key_frame)++s.keyframes;}
  s.writer_started=started;s.accepted_known=bool(accepted);if(accepted)s.accepted=*accepted;s.rejected=rejected;
  if(failed){s.failed=true;s.reason=reason;}
  if(!entry&&api==0&&p.is_key_frame&&started&&accepted&&!*accepted){s.failed=true;s.reason="FIRST_PACKET_ACCEPT_REJECTED";}
  Publish(s,entry?"CALLBACK":(started&&s.accepted==0?"WRITER_READY":"PACKET_RETURNED"));
 }
 void Writer(const std::string& ch,const std::string& request_epoch,const void* implementation,const std::string& generation,const media::Packet& p){
  std::lock_guard lock(mu_);auto& s=current_[ch];if(s.epoch!=request_epoch||!p.observation||s.generation!=p.observation->source_generation||s.ordinal!=p.observation->ordinal)return;
  const auto id=reinterpret_cast<std::uintptr_t>(implementation);if(s.writer_impl&&s.writer_impl!=id){s.failed=true;s.reason="WRITER_IMPLEMENTATION_CHANGED";}
  s.writer_impl=id;s.recording_generation=generation;Publish(s,"WRITER_GENERATION_OBSERVED");
 }
 ReadyState Snapshot(const std::string& ch){std::lock_guard lock(mu_);auto it=current_.find(ch);if(it==current_.end()){ReadyState s;s.channel=ch;return s;}return it->second;}
 template<class P> ReadyState Wait(const std::string& ch,P predicate,Clock::time_point deadline){std::unique_lock lock(mu_);cv_.wait_until(lock,deadline,[&]{return predicate(current_[ch]);});return current_[ch];}
 std::vector<ReadyState> History(){std::lock_guard lock(mu_);return history_;}
 void Write(const std::string& path,const std::string& run){auto rows=History();std::ofstream o(path);for(const auto& s:rows)o<<"{\"runId\":"<<std::quoted(run)<<",\"event\":"<<std::quoted(s.event)<<",\"sequence\":"<<s.sequence<<",\"incarnation\":"<<s.incarnation<<",\"sourceId\":"<<std::quoted(s.channel)<<",\"sourceKey\":"<<std::quoted(s.source)<<",\"sourceGeneration\":"<<std::quoted(s.generation)<<",\"recordingGeneration\":"<<std::quoted(s.recording_generation)<<",\"requestedEpoch\":"<<std::quoted(s.epoch)<<",\"writerImplementation\":"<<s.writer_impl<<",\"subscription\":"<<std::quoted(s.subscription)<<",\"sessionOwner\":"<<s.session<<",\"writerOwner\":"<<s.writer<<",\"callbackOrdinal\":"<<s.ordinal<<",\"callbacks\":"<<s.callbacks<<",\"keyframes\":"<<s.keyframes<<",\"registered\":"<<s.registered<<",\"policyReady\":"<<s.policy<<",\"startReturned\":"<<s.start_returned<<",\"writerStarted\":"<<s.writer_started<<",\"acceptedKnown\":"<<s.accepted_known<<",\"accepted\":"<<s.accepted<<",\"rejected\":"<<s.rejected<<",\"failed\":"<<s.failed<<",\"stopped\":"<<s.stopped<<",\"reason\":"<<std::quoted(s.reason)<<"}\n";if(!o)throw std::runtime_error("readiness evidence I/O");}
};
inline Readiness readiness;
// 직접 Stop/Callback 경쟁만 제어. Runtime에서는 설치하지 않는다. 실제 callback 실행 전 경계다.
inline std::function<void(const std::string&)> before_packet;
}
