# 파일 용도: 원본 번역 단위에서 검증용 관측 코드를 생성한다.
"""원본 제품 TU 바이트를 읽어 관측만 삽입한 검증용 별도 object를 생성한다.
정상 Binary/Archive와 제품 소스는 변경하지 않는다. 변환/입출력 SHA를 보존한다.
"""
from pathlib import Path
import hashlib,json,sys
C=Path(__file__).resolve().parents[2];D=Path(sys.argv[1]);D.mkdir(exist_ok=True)
H=C/'scripts/internal/vp01_r07_observation.h';rows=[]
def replace(s,a,b):
 assert s.count(a)==1,(a,s.count(a))
 return s.replace(a,b)
def emit(name,s,original):
 out=D/(name+'.cpp');out.write_text('#include "'+str(H)+'"\n'+s)
 sha=lambda b:hashlib.sha256(b).hexdigest()
 rows.append(dict(source=str(original.relative_to(C)),sourceSha256=sha(original.read_bytes()),generated=str(out),generatedSha256=sha(out.read_bytes())))
p=C/'src/core/packet_byte_budget.cpp';s=p.read_text()
s=replace(s,'    if (out.active()) return Status::InvalidState;', '''    if(vp05::pressure_request)vp05::pressure_budget_state=state.get();
    auto observer=vp05::pressure_request ? nullptr : std::atomic_load(&vp05::reserve_observer);
    const auto owner=current_allocation_metrics?current_allocation_metrics->name:std::string("unscoped");
    if(observer)observer->Before(state.get(),owner,bytes);
    PacketByteBudget::Snapshot observed{};
    const auto actual=[&]() -> Status {
    if (out.active()) return Status::InvalidState;''')
s=replace(s,'    auto& c = state->counters;','    auto& c = state->counters;\n    vp05::Finally capture{[&]{observed=c;}};')
s=replace(s,'    return Status::Ok;\n}\nStatus PacketByteBudget::TryReserve', '''    return Status::Ok;
    };
    const auto result=actual();
    if(observer)observer->After(state.get(),owner,bytes,result,observed);
    return result;
}
Status PacketByteBudget::TryReserve''')
emit('budget-observed',s,p)
p=C/'src/recording/gstreamer_segment_writer.cpp';s=p.read_text()
s=replace(s,'#include "recording_gst_packet.h"', '#include "'+str(p.with_name('recording_gst_packet.h'))+'"')
s=replace(s,'    void Push(const media::Packet& packet, std::int64_t utc_ms, const std::shared_ptr<const media::Packet>& owner = {}) {\n        std::lock_guard lock(mu);','''    const char* observed_reason="UNCLASSIFIED";
    void Push(const media::Packet& packet, std::int64_t utc_ms, const std::shared_ptr<const media::Packet>& owner = {}) {
        std::lock_guard lock(mu);
        observed_reason="UNCLASSIFIED";const auto observed_before=accepted_total.load();
        vp05::Finally observed_exit{[&]{vp06::readiness.Writer(channel_id,base_epoch_id,this,epoch_id,packet);vp05::Writer(channel_id,epoch_id,packet,observed_reason,observed_before,accepted_total.load(),started,segment_open,input_failed,recovery_pending);}};''')
s=s.replace('if (recovery_pending) return;','if (recovery_pending) {observed_reason="RECOVERY_PENDING";return;}')
s=replace(s,'if (!started || packet.kind != media::MediaKind::Video || packet.codec != video_track.codec) return;','if (!started || packet.kind != media::MediaKind::Video || packet.codec != video_track.codec) {observed_reason="NOT_STARTED_OR_TRACK";return;}')
s=replace(s,'        input_failed=true;\n        operation_failed=true;','        observed_reason=reason;\n        input_failed=true;\n        operation_failed=true;')
s=replace(s,'if(input_failed || packet.track_id!=video_track.track_id || packet.payload.empty())return;','if(input_failed || packet.track_id!=video_track.track_id || packet.payload.empty()){observed_reason=input_failed?"INPUT_FAILED":packet.payload.empty()?"EMPTY_PAYLOAD":"TRACK_MISMATCH";return;}')
s=replace(s,'if(o.generation_order<generation_order)return;','if(o.generation_order<generation_order){observed_reason="STALE_GENERATION";return;}')
s=replace(s,'if(same && o.ordinal<=last_ordinal)return;','if(same && o.ordinal<=last_ordinal){observed_reason="DUPLICATE_ORDINAL";return;}')
s=replace(s,'if(!packet.is_key_frame)return;','if(!packet.is_key_frame){observed_reason="WAIT_KEYFRAME_SEGMENT_CLOSED";return;}')
s=replace(s,'            if (!decision.allowed) {\n                admission_blocked = true;','            if (!decision.allowed) {\n                observed_reason="SEGMENT_ADMISSION_DENIED";\n                admission_blocked = true;')

s=replace(s,'    const char* observed_reason="UNCLASSIFIED";', '''
    const media::Packet* observed_packet=nullptr;
    void ObserveState(const char* event,const char* reason) {
        const auto* p=observed_packet;
        vp07::Observe({event,reason,channel_id,epoch_id,v2_mode?current_v2.segment_id:current.segment_id,
            p&&p->observation?p->observation->source_generation:source_generation,base_epoch_id,
            reinterpret_cast<std::uintptr_t>(this),p&&p->observation?p->observation->ordinal:0,
            p?p->payload.size():0,current_reserved_bytes,current_payload_bytes,options.container_overhead_reservation_bytes,
            accepted_total.load(),finalized_total,segment_open,input_failed,operation_failed.load(),recovery_pending,
            reservation_active,started,durable_ready,catalog_applied},p);
    }
    const char* observed_reason="UNCLASSIFIED";''')
s=replace(s,'        observed_reason="UNCLASSIFIED";const auto observed_before=accepted_total.load();', '        observed_packet=&packet;observed_reason="UNCLASSIFIED";ObserveState("PACKET_ENTER","ENTER");const auto observed_before=accepted_total.load();')
s=replace(s,'vp05::Finally observed_exit{[&]{vp06::readiness.Writer', 'vp05::Finally observed_exit{[&]{ObserveState("PACKET_RETURN",accepted_total.load()>observed_before?"ACCEPTED":observed_reason);observed_packet=nullptr;vp06::readiness.Writer')
s=replace(s,'        if(!same) {\n            FinalizeLocked();', '        if(!same) {\n            observed_reason="SOURCE_GENERATION_CHANGE";FinalizeLocked();')
s=replace(s,'            time_snapshot.Invalidate();\n            FinalizeLocked();if(recovery_pending)return;', '            observed_reason="SOURCE_DISCONTINUITY";time_snapshot.Invalidate();\n            FinalizeLocked();if(recovery_pending)return;')
s=replace(s,'            FinalizeLocked();if(recovery_pending)return;\n            v2_origin=std::min(pts,progress);', '            observed_reason="DURATION_KEYFRAME_ROTATION";FinalizeLocked();if(recovery_pending)return;\n            v2_origin=std::min(pts,progress);')
s=replace(s,'            FinalizeLocked();admission_blocked=true;if(!packet.is_key_frame || recovery_pending)return;', '            observed_reason="STORAGE_RESERVATION_EXHAUSTED";ObserveState("STORAGE_BOUNDARY",observed_reason);FinalizeLocked();admission_blocked=true;if(!packet.is_key_frame || recovery_pending)return;')
s=replace(s,'    void FinalizeLocked() {\n        if (!segment_open) return;', '    void FinalizeLocked() {\n        if (!segment_open) return;\n        ObserveState("FINALIZE_BEGIN",observed_reason);vp05::Finally final_observed{[&]{ObserveState("FINALIZE_END",observed_reason);}};')
s=replace(s,'    bool OpenLocked(const media::Packet& first, std::int64_t utc_ms) {', '    bool OpenLocked(const media::Packet& first, std::int64_t utc_ms) {\n        ObserveState("OPEN_BEGIN",observed_reason);vp05::Finally open_observed{[&]{ObserveState("OPEN_END",observed_reason);}};')
s=replace(s,'    void Stop() {\n        std::unique_lock lock(mu);', '    void Stop() {\n        std::unique_lock lock(mu);\n        observed_reason="STOP_FINALIZE";')
s=replace(s,'        return result;\n    }\n\n    std::shared_ptr<const RecordingTimeSnapshot>', r'''
        vp05::Log("{\"kind\":\"writer-stop\",\"channel\":"+vp05::Q(channel_id)+",\"writerImplementation\":"+std::to_string(reinterpret_cast<std::uintptr_t>(this))+",\"accepted\":"+std::to_string(result.accepted)+",\"finalized\":"+std::to_string(result.finalized)+",\"operationComplete\":"+std::to_string(result.operation_complete)+",\"durableReady\":"+std::to_string(result.durable_ready)+",\"catalogApplied\":"+std::to_string(result.catalog_applied)+",\"reservationRetained\":"+std::to_string(result.reservation_retained)+",\"outcome\":"+std::to_string(int(result.outcome))+"}");
        return result;
    }

    std::shared_ptr<const RecordingTimeSnapshot>''')

emit('writer-observed',s,p)
p=C/'src/recording/recording_session_service.cpp';s=p.read_text()
s=replace(s,'    // stopping은 신규 Queue cutoff다.', '''    const char* observed_reason="WRITER_RESULT";int observed_api=-1;
    vp05::Finally observed_exit{[&]{vp05::Session(state->channel_id,packet,observed_reason,observed_api,state->recorder_admitted,state->rejected_before_accept,state->writer_started,state->input_failed);}};
    // stopping은 신규 Queue cutoff다.''')
s=replace(s,'if(context && context->CancelBeforeAccept()) { ++state->before_writer_cancelled; return; }','if(context && context->CancelBeforeAccept()) { observed_reason="STOP_CANCELLED";++state->before_writer_cancelled; return; }')
s=replace(s,'if(state->input_failed) { ++state->rejected_before_accept;return; }','if(state->input_failed) { observed_reason="SESSION_INPUT_FAILED";++state->rejected_before_accept;return; }')
s=replace(s,'if (packet.kind != media::MediaKind::Video || !packet.is_key_frame) { ++state->rejected_before_accept;return; }','if (packet.kind != media::MediaKind::Video || !packet.is_key_frame) { observed_reason="WAIT_FIRST_KEYFRAME";++state->rejected_before_accept;return; }')
s=replace(s,'if (!descriptor.has_value()) { ++state->rejected_before_accept;return; }','if (!descriptor.has_value()) { observed_reason="DESCRIPTOR_MISSING";++state->rejected_before_accept;return; }')
s=replace(s,'TraceRecordingState(state->channel_id,"writer-start-failed",error);','observed_reason="WRITER_START_FAILED";TraceRecordingState(state->channel_id,"writer-start-failed",error);')
s=replace(s,'const auto result = owner ? state->writer->PushOwned(owner, now) : state->writer->PushObserved(packet, now);','const auto result = owner ? state->writer->PushOwned(owner, now) : state->writer->PushObserved(packet, now);observed_api=int(result.outcome);')
s=replace(s,'        TraceRecordingState(channel_id,"session-created",stream_epoch_id);','        vp06::readiness.Created(channel_id,stream_epoch_id,state.get(),state->writer.get());\n        TraceRecordingState(channel_id,"session-created",stream_epoch_id);')
s=replace(s,'        state->start_failed=true;state->input_failed=true;','        vp06::readiness.Failure(channel_id,stream_epoch_id,state.get(),"RECORDER_START_FAILED");\n        state->start_failed=true;state->input_failed=true;')
s=replace(s,'        return {.ok = true, .started = true, .message = "ok"};','        vp06::readiness.Started(channel_id,stream_epoch_id,state.get(),state->handle.stream_key);\n        return {.ok = true, .started = true, .message = "ok"};')
s=replace(s,'    RecorderPacketTrace p1_context(', '    if(vp06::before_packet)vp06::before_packet(state->channel_id);\n    RecorderPacketTrace p1_context(')
s=replace(s,'    const char* observed_reason="WRITER_RESULT";int observed_api=-1;','''    const char* observed_reason="WRITER_RESULT";int observed_api=-1;
    vp06::readiness.Packet(state->channel_id,state->stream_epoch_id,state.get(),state->handle.stream_key,packet,state->writer_started,state->writer->AcceptedPacketCount(),state->rejected_before_accept,state->input_failed,"SESSION_INPUT_FAILED",true);
    vp05::Finally ready_exit{[&]{vp06::readiness.Packet(state->channel_id,state->stream_epoch_id,state.get(),state->handle.stream_key,packet,state->writer_started,state->writer->AcceptedPacketCount(),state->rejected_before_accept,state->input_failed,observed_reason,false,observed_api);}};''')
s=replace(s,'        state->writer_started = true;','        state->writer_started = true;\n        vp06::readiness.Packet(state->channel_id,state->stream_epoch_id,state.get(),state->handle.stream_key,packet,true,state->writer->AcceptedPacketCount(),state->rejected_before_accept,false,"WRITER_READY",false);')
s=replace(s,'        state->stopping=true;','        state->stopping=true;\n        vp06::readiness.Stop(state->channel_id,state->stream_epoch_id,state.get());')
emit('session-observed',s,p)
p=C/'src/core/shared_stream.cpp';s=p.read_text()
s=replace(s,'void SharedStream::WorkerLoop(const std::shared_ptr<SubscriberState>& state) {','void SharedStream::WorkerLoop(const std::shared_ptr<SubscriberState>& state) {\n    vp05::WorkerRegistration worker_observation(state->id);')
s=replace(s,'            AllocationScope callback_scope(state->callback_metrics);','            vp05::dispatch.Callback(state->id);vp05::Callback(state->id,packet);\n            AllocationScope callback_scope(state->callback_metrics);')
s=replace(s,'        {\n            std::lock_guard lock(state->mu);\n            packet=media::Packet{};','''        if(state->validation_vp01)vp05::Log("{\\\"kind\\\":\\\"callback-return\\\",\\\"subscription\\\":"+vp05::Q(state->id)+",\\\"sourceGeneration\\\":"+vp05::Q(vp05::request.generation)+",\\\"ordinal\\\":"+std::to_string(vp05::request.ordinal)+"}");
        vp05::request={};
        {
            std::lock_guard lock(state->mu);
            packet=media::Packet{};''')
s=replace(s,'vp05::dispatch.Callback(state->id);vp05::Callback(state->id,packet);','vp05::dispatch.Callback(state->id);vp05::Callback(state->id,packet);vp07::callback_budget=state->budget;')
s=replace(s,'        vp05::request={};','        vp05::request={};vp07::callback_budget.reset();')
emit('stream-observed',s,p)
p=C/'src/recording/retention_coordinator.cpp';s=p.read_text()
s=replace(s,'    policies_[channel_id] = policy;','    policies_[channel_id] = policy;\n    vp06::readiness.Policy(channel_id,true);')
s=replace(s,'    policies_.erase(channel_id);','    policies_.erase(channel_id);\n    vp06::readiness.Policy(channel_id,false);')
emit('retention-observed',s,p)
p=C/'src/ingress/source_view_application_service.cpp';s=p.read_text()
s=replace(s,'    return ToApplicationServiceResult(SourceViewRegistry::Instance().UpsertSource(source_id, body));','    auto result=ToApplicationServiceResult(SourceViewRegistry::Instance().UpsertSource(source_id, body));\n    vp06::readiness.Registration(source_id,result.status);return result;')
emit('registration-observed',s,p)
(D/'instrumentation.json').write_text(json.dumps(dict(version=1,normalProductUnchanged=True,hookSha256=hashlib.sha256(H.read_bytes()).hexdigest(),sources=rows),indent=2)+'\n')
