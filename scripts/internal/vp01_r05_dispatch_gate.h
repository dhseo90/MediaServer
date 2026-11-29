#pragma once
// 파일 용도: 검증 전용 event barrier. Worker callback 직전(제품/SDK lock 없음),
// gst_app_sink_try_pull_sample 반환 뒤 FanOut Input에서만 대기한다.
// 실패 주입 동안 실제 storage를 가진 worker는 보유를 유지한다. charge 강제 환불 없음.
#include <chrono>
#include <atomic>
#include <condition_variable>
#include <mutex>
#include <set>
#include <string>
#include <stdexcept>
namespace vp05 {
struct DispatchGate {
 std::mutex mu;std::condition_variable cv;
 std::set<std::string> live,waiting,source_waiting,expected_sources;
 std::string target_source;bool callbacks=false,producers=false;std::atomic<bool> timedout{false};
 void Register(const std::string& id){std::lock_guard lock(mu);live.insert(id);cv.notify_all();}
 void Unregister(const std::string& id){std::lock_guard lock(mu);live.erase(id);waiting.erase(id);cv.notify_all();}
 void Callback(const std::string& id){std::unique_lock lock(mu);if(!callbacks)return;waiting.insert(id);cv.notify_all();
  if(!cv.wait_for(lock,std::chrono::seconds(1),[&]{return !callbacks;})){timedout=true;callbacks=producers=false;cv.notify_all();}
  waiting.erase(id);
 }
 void Producer(const std::string& key){std::unique_lock lock(mu);if(!producers||key==target_source)return;source_waiting.insert(key);cv.notify_all();
  if(!cv.wait_for(lock,std::chrono::seconds(1),[&]{return !producers;})){timedout=true;callbacks=producers=false;cv.notify_all();}
  source_waiting.erase(key);
 }
 void Arm(const std::string& target,const std::set<std::string>& sources){
  std::unique_lock lock(mu);if(callbacks||producers)throw std::runtime_error("dispatch barrier already owned");
  timedout=false;callbacks=true;target_source=target;expected_sources=sources;expected_sources.erase(target);
  const auto deadline=std::chrono::steady_clock::now()+std::chrono::milliseconds(500);
  if(!cv.wait_until(lock,deadline,[&]{return waiting==live;})){callbacks=false;cv.notify_all();throw std::runtime_error("callback quiescence UNKNOWN");}
  producers=true;
  if(!cv.wait_until(lock,deadline,[&]{return source_waiting==expected_sources;})){callbacks=producers=false;cv.notify_all();throw std::runtime_error("source quiescence UNKNOWN");}
 }
 void Release(){std::lock_guard lock(mu);callbacks=producers=false;cv.notify_all();}
};
inline DispatchGate dispatch;
struct WorkerRegistration {std::string id;explicit WorkerRegistration(std::string value):id(std::move(value)){dispatch.Register(id);}~WorkerRegistration(){dispatch.Unregister(id);}};
}
