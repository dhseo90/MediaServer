// 파일 용도: 격리된 파일 fixture의 계약만 검사하며 일반 URL이나 상태의 허용 목록을 두지 않는다.
export function sourceBindingGate(x){
 const failures=[],check=(v,r)=>{if(!v)failures.push(r);};const s=x.response?.source,e=x.source,rows=x.list?.sources;
 check(x.responseStatus===200&&x.response?.ok===true&&x.response?.status==='updated','SOURCE_HTTP_NOT_UPDATED');
 check(e?.sourceId==='1'&&e?.kind==='file'&&e?.file==='owner.mp4','FIXTURE_SOURCE_INVALID');
 const matches=r=>r&&r.sourceId===e?.sourceId&&r.kind===e?.kind&&r.file===e?.file&&r.enabled===e?.enabled&&r.canonicalSourceKey==='file:owner.mp4'&&r.recording?.enabled===e?.recording?.enabled;
 check(matches(s),'RETURNED_SOURCE_MISMATCH');check(Array.isArray(rows)&&rows.filter(r=>r.sourceId==='1').length===1&&matches(rows.find(r=>r.sourceId==='1')),'LIST_SOURCE_MISMATCH');
 check(Array.isArray(rows)&&rows.filter(r=>r.canonicalSourceKey==='file:owner.mp4').length===1,'DUPLICATE_CANONICAL_SOURCE');
 check(Array.isArray(rows)&&Array.isArray(x.initialIds)&&JSON.stringify(rows.map(r=>r.sourceId).sort())===JSON.stringify([...x.initialIds].sort()),'SOURCE_SET_CHANGED');
 return {pass:failures.length===0,failures};
}
export function recordingEvidenceGate(rows,sourceId){
 const failures=[],check=(v,r)=>{if(!v)failures.push(r);};check(Array.isArray(rows)&&rows.length>0,'NO_FINALIZED_MEDIA');
 const stores=new Set(),ids=new Set();for(const r of rows??[]){
  const p=r.catalog,s=p?.segment,b=p?.sourceBinding;check(r.catalogMode==='generation-jsonl-readonly','CATALOG_MODE_INVALID');check(r.generation?.schema==='media-server.recording-generation.v1'&&Number.isSafeInteger(r.generation?.generation)&&r.generation.generation>0&&r.generation.storeId===s?.store_id,'GENERATION_IDENTITY_MISMATCH');check(s?.schema==='media-server.recording-segment.v2'&&s?.lifecycle==='finalized','SEGMENT_NOT_FINALIZED');
  check(s?.source_id===sourceId&&s?.channel_id===sourceId&&s?.store_id&&b?.source_id===sourceId&&b?.channel_id===sourceId&&b?.store_id===s?.store_id&&b?.segment_id===s?.segment_id&&b?.media_epoch_id===s?.media_epoch_id,'SEGMENT_IDENTITY_MISMATCH');
  check(s?.segment_id&&!ids.has(s.segment_id),'SEGMENT_ID_DUPLICATE');ids.add(s?.segment_id);stores.add(s?.store_id);
  check(s?.size_bytes>0&&s.size_bytes===r.actualSize&&/^[a-f0-9]{64}$/.test(s?.checksum_sha256??'')&&s.checksum_sha256===r.actualSha256&&b?.file_evidence?.sha256===r.actualSha256&&b?.file_evidence?.bytes===r.actualSize,'MEDIA_BYTES_MISMATCH');
  check(b?.index_complete===true&&b?.incomplete_reason===''&&b?.samples?.length>0&&b.samples.every((v,i,a)=>Number.isInteger(v.ordinal)&&(!i||v.ordinal===a[i-1].ordinal+1)),'BINDING_INCOMPLETE');
  check(r.probe?.exit===0&&r.probe?.stderr===''&&r.probe?.body?.streams?.some(s=>Number(s.nb_read_frames)>0),'MEDIA_NOT_DECODABLE');
 }
 check(stores.size===1,'STORE_ID_MISMATCH');return {pass:failures.length===0,failures};
}

// 실제 제품 단계를 마친 뒤 필수 증거 검사를 한 번 수행해 종료한다.
export function finalizeRecordingEvidence(result,collect){
 if(result.recordingFinalization){result.firstFailure??='recording evidence finalized twice';result.recordingFinalization.status='FAIL';result.recordingFinalization.duplicate=true;return false;}
 result.recordingFinalization={status:'RUNNING',attempts:1};
 try{collect();if(result.recordingEvidence?.gate?.pass!==true)throw Error('recording evidence not qualified');result.recordingFinalization.status='PASS';return true;}
 catch(e){result.recordingFinalization.status='FAIL';result.recordingFinalization.error=e.message;result.firstFailure??=e.message;return false;}
}
export function finalizeOwnedRuntime(result,cleanup){
 try{cleanup();return true;}catch(e){result.cleanupFailure=e.message;result.firstFailure??=e.message;result.pass=false;return false;}
}
