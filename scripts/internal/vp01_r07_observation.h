// 파일 용도: R07 할당 관측 결과를 수집한다.
#pragma once
#include "vp01_r05_observation.h"
#include <thread>
#include <cstdlib>
namespace vp07 {
inline thread_local std::shared_ptr<core::PacketByteBudget> callback_budget;
struct WriterState {
 std::string event,reason,channel,recording,segment,source,request_epoch;
 std::uintptr_t writer{};std::uint64_t ordinal{},payload{},reserved{},written{},overhead{},accepted{},finalized{};
 bool open{},input_failed{},operation_failed{},recovery{},reservation{},started{},durable{},catalog{};
};
inline std::mutex writer_mu;inline std::vector<WriterState> writer_states;inline std::uint64_t sequence=0;
inline void Observe(WriterState s,const media::Packet* packet) {
 std::lock_guard lock(writer_mu);writer_states.push_back(s);
 const auto readiness=vp06::readiness.Snapshot(s.channel);
 if(s.event=="PACKET_RETURN"&&(s.input_failed||s.operation_failed)&&readiness.epoch==s.request_epoch&&(!readiness.writer_impl||readiness.writer_impl==s.writer))
  vp06::readiness.Failure(s.channel,s.request_epoch,reinterpret_cast<const void*>(readiness.session),s.reason=="ACCEPTED"?"WRITER_OPERATION_FAILED":s.reason.c_str());
 const auto number=[](const auto& n){return n?std::to_string(*n):std::string("null");};
 std::ostringstream o;o<<"{\"kind\":\"writer-state\",\"runId\":"<<vp05::Q(std::getenv("MEDIA_SERVER_TEST_EXTERNAL_OWNER_RUN")?std::getenv("MEDIA_SERVER_TEST_EXTERNAL_OWNER_RUN"):(std::getenv("MEDIA_SERVER_TEST_RUN_ID")?std::getenv("MEDIA_SERVER_TEST_RUN_ID"):"UNKNOWN"))
 <<",\"sequence\":"<<++sequence<<",\"thread\":"<<vp05::Q(std::to_string(std::hash<std::thread::id>{}(std::this_thread::get_id())))
 <<",\"event\":"<<vp05::Q(s.event)<<",\"reason\":"<<vp05::Q(s.reason)<<",\"channel\":"<<vp05::Q(s.channel)<<",\"source\":"<<vp05::Q(readiness.source)<<",\"sourceGeneration\":"<<vp05::Q(s.source)
 <<",\"recordingGeneration\":"<<vp05::Q(s.recording)<<",\"segment\":"<<vp05::Q(s.segment)<<",\"writerImplementation\":"<<s.writer<<",\"sessionOwner\":"<<readiness.session<<",\"writerOwner\":"<<readiness.writer
 <<",\"ordinal\":"<<s.ordinal<<",\"packetPresent\":"<<bool(packet)<<",\"keyframe\":"<<(packet?std::to_string(packet->is_key_frame):"null")
 <<",\"pts\":"<<(packet&&packet->observation?number(packet->observation->pts_ns):"null")<<",\"dts\":"<<(packet&&packet->observation?number(packet->observation->dts_ns):"null")<<",\"duration\":"<<(packet&&packet->observation?number(packet->observation->duration_ns):"null")
 <<",\"payload\":"<<s.payload<<",\"storageReserved\":"<<s.reserved<<",\"payloadWritten\":"<<s.written<<",\"containerOverhead\":"<<s.overhead<<",\"accepted\":"<<s.accepted<<",\"finalized\":"<<s.finalized
 <<",\"segmentOpen\":"<<s.open<<",\"inputFailed\":"<<s.input_failed<<",\"operationFailed\":"<<s.operation_failed<<",\"recoveryPending\":"<<s.recovery<<",\"reservationActive\":"<<s.reservation<<",\"started\":"<<s.started<<",\"durableReady\":"<<s.durable<<",\"catalogApplied\":"<<s.catalog
 <<",\"policyReady\":"<<readiness.policy<<",\"budgetOwner\":"<<(callback_budget?vp05::Q(std::to_string(reinterpret_cast<std::uintptr_t>(callback_budget.get()))):"null");
 if(callback_budget)o<<","<<vp05::Budget(callback_budget->Inspect());
 o<<"}";vp05::Log(o.str());
}
inline std::vector<WriterState> States(){std::lock_guard lock(writer_mu);return writer_states;}
}
