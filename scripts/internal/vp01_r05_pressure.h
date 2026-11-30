// 파일 용도: R05 검증에서 메모리 압력과 예약 거부 조건을 구성한다.
#pragma once
#include "vp01_r05_observation.h"
#include "core/packet_admission_service.h"
#include "core/shared_stream.h"
namespace vp05 {
// 요청 경계에서 실제 vector capacity를 보유한다. Budget 판정은 원본 Reserve가 한다.
// 압력 중 다른 요청도 정상적으로 같은 Budget에 접근하며, 그 실패를 따로 기록한다.
// 표적 요청이 성공하면 UNKNOWN/FAIL이다. 다른 소비자 실패로 대체하지 않는다.
struct TargetPressure final:ReserveObserver {
 std::shared_ptr<core::PacketAdmissionService> service;
 std::shared_ptr<core::AllocationMetrics> metrics;
 media::Packet owner;
 std::string source,generation,subscription,site,error;
 std::atomic<bool> armed{false},requested{false},returned{false},dispatched{false};core::SharedStream::AdmissionFailure failure;
 const void* budget_state{};std::uint64_t bytes{},ordinal{};core::PacketAdmissionStatus result{core::PacketAdmissionStatus::InvalidState};
 core::PacketByteBudget::Snapshot at_reserve{};
 explicit TargetPressure(std::shared_ptr<core::PacketAdmissionService> s):service(std::move(s)),metrics(service->Allocation().telemetry->Owner("R05-pressure")),owner(media::MakePacket(service->Allocation())){}
 void Arm(std::string src,std::string gen,std::string sub,bool cache=false){
  if(armed||owner.payload.capacity()||metrics->Inspect().used)throw std::runtime_error("previous pressure owner retained");
  source=std::move(src);generation=std::move(gen);subscription=std::move(sub);site=cache?"source-cache":"queue:"+subscription;
  error.clear();requested=false;returned=false;budget_state=nullptr;bytes=ordinal=0;armed=true;
 }
 void Before(const void* state,const std::string& ownerName,std::uint64_t n) noexcept override {
  if(ownerName!=site||request.source!=source||request.generation!=generation||!armed.exchange(false))return;
  budget_state=state;bytes=n;ordinal=request.ordinal;requested=true;
  try {pressure_request=true;core::AllocationScope scoped(metrics);const auto b=*service->Inspect();
   // reserve는 실제 allocator/Reservation/commit을 모두 실행한다. size 카운터를 조작하지 않는다.
   owner.payload.reserve(b.cap-b.used);pressure_request=false;if(pressure_budget_state!=state)error="pressure/target Budget state mismatch";
  }catch(const std::exception& e){pressure_request=false;error=e.what();}
 }
 void After(const void* state,const std::string& ownerName,std::uint64_t n,core::PacketAdmissionStatus status,const core::PacketByteBudget::Snapshot& b) noexcept override {
  try {
   const bool target=requested&&!returned&&state==budget_state&&ownerName==site&&request.source==source&&request.generation==generation&&request.ordinal==ordinal;
   if(status!=core::PacketAdmissionStatus::Ok||target){
    Log("{\"kind\":\"reserve\",\"target\":"+std::string(target?"true":"false")+",\"owner\":"+Q(ownerName)+",\"source\":"+Q(request.source)+",\"sourceGeneration\":"+Q(request.generation)+",\"subscription\":"+Q(request.subscription)+",\"ordinal\":"+std::to_string(request.ordinal)+",\"requestedBytes\":"+std::to_string(n)+",\"result\":"+std::to_string(int(status))+",\"state\":"+Q(std::to_string(reinterpret_cast<std::uintptr_t>(state)))+",\"pressureBytes\":"+std::to_string(target?owner.payload.capacity():0)+","+Budget(b)+"}");
   }
   if(target){result=status;at_reserve=b;owner=media::MakePacket(service->Allocation());dispatch.Release();returned=true;}
  }catch(...){error="pressure observation exception";owner=media::Packet{};dispatch.Release();returned=true;}
 }
};
}
