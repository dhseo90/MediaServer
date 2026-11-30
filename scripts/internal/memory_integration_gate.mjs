// 파일 용도: 통합 판정에는 두 실제 소유 경계가 모두 필요하다. 그룹이 누락되면 실패 처리한다.
export function integrationGate(x){
 const failures=[];const need=(v,k)=>{if(!v)failures.push(k);};
 need(x.externalGate?.pass===true,'EXTERNAL_NOT_QUALIFIED');need(x.mediaGate?.pass===true,'MEDIA_NOT_QUALIFIED');
 need(x.cycles?.length===1&&x.cycles.every(c=>c.pass===true),'RECORDING_NOT_COMPLETE');
 need(x.rtspCycles?.length===2&&x.rtspCycles.every(c=>c.pass===true&&c.frames===75&&c.frameGate?.pass===true&&c.lifecycleGate?.pass===true&&c.code===0&&!c.signal),'RTSP_NOT_COMPLETE');
 need(x.sourceClosure?.workerStarts===1&&x.sourceClosure?.workerStops===1&&x.sourceClosure?.branchJoins===3,'SOURCE_NOT_CLOSED');
 need(x.packetOwners?.length>=3&&x.packetOwners.every(p=>p.valid===1&&p.queuedBytes===0&&p.queuedCapacity===0&&p.callbackBytes===0&&p.callbackCapacity===0&&p.acquiredBytes>0&&p.acquiredBytes===p.releasedBytes),'PACKET_NOT_CLOSED');
 need(x.packetCaches?.length>0&&x.packetCaches.every(p=>p.valid===1&&p.videoBytes===0&&p.videoCapacity===0&&p.audioBytes===0&&p.audioCapacity===0),'GOP_NOT_CLOSED');
 need(x.resource?.status==='captured'&&x.resource.final?.ram===0&&x.resource.final?.scratchFd===0&&x.resource.final?.scratchDisk===0,'RESOURCE_NOT_CLOSED');
 need(x.sourceBindings?.length===4&&x.sourceBindings.every(s=>s.gate?.pass===true),'SOURCE_BINDING_NOT_QUALIFIED');need(x.recordingEvidence?.gate?.pass===true,'SEGMENT_EVIDENCE_NOT_QUALIFIED');need(x.sharedSourceBinding?.recording?.length===1&&x.sharedSourceBinding?.rtsp?.length===2,'SHARED_RESOURCE_BINDING_MISSING');
 need(x.productExit===0,'PRODUCT_EXIT');return {pass:failures.length===0,failures};
}
