// 파일 용도: 검색과 녹화에서 카메라 권한이 유효한 동안 유일한 저장 이벤트만 연결한다.
import type {EventClock} from './event-time';
import {eventSnapshotRecord,opsGet} from './ops-scene-media';
import {checkChannel} from './ops-scene-thumbnail';

type Row=EventClock & {
  channelId:string; eventId:string; eventType:string; updateTime:number; snapshotPath?:string;
};
export type StoredEvent=Row & {photoKey:ReturnType<typeof eventSnapshotRecord>};
type Source={sourceId:string; canonicalSourceKey?:string; enabled:boolean};

async function channelKeys(channelId:string,signal:AbortSignal) {
  const response=await opsGet('/ops/api/sources',signal);
  if(!response.ok)throw Error('sources unavailable');
  const sources:Source[]=(await response.json()).sources;
  const matches=(key:string)=>sources.filter(s=>s.sourceId===key || s.canonicalSourceKey===key);
  const owners=matches(channelId);
  if(owners.length!==1 || owners[0].sourceId!==channelId || !owners[0].enabled)throw Error('unknown camera');
  const alias=owners[0].canonicalSourceKey;
  return alias && alias!==channelId && matches(alias).length===1 ? [channelId,alias] : [channelId];
}

async function lookup(eventId:string,signal:AbortSignal,channelId?:string):Promise<{records:Row[];hasMore:boolean;truncated:boolean}> {
  const params=new URLSearchParams({eventId,includeArchives:'1',limit:channelId?'2':'30'});
  if(channelId)params.set('channelId',channelId);
  const response=await opsGet('/ops/api/events/status?'+params,signal);
  if(!response.ok)throw Error('event unavailable');
  const {records:page}=await response.json();
  if(page?.hasMore!==false || page.truncated!==false || !Array.isArray(page.records))throw Error('incomplete events');
  return page;
}

async function readStoredEvent(keys:string[],eventId:string,signal:AbortSignal) {
  const {records:direct}=await lookup(eventId,signal,keys[0]);
  if(direct.length>1)return null;
  // 원본 주소를 조회 문자열에 넣지 않는다. ID와 별칭 양쪽에 같은 사건이 있으면 선택하지 않는다.
  const page=keys.length===1?null:await lookup(eventId,signal);
  const rows=page?page.records.filter(row=>keys.includes(row.channelId)):direct;
  if(rows.length!==1)return null;
  const [record]=rows;
  if(!keys.includes(record.channelId) || record.eventId!==eventId || typeof record.eventType!=='string' ||
     !record.eventType.trim() || !Number.isSafeInteger(record.updateTime))return null;
  if(direct.length && (record.channelId!==keys[0] || record.updateTime!==direct[0].updateTime))return null;
  // 별칭 대조에서 이미 읽은 전체 응답으로 사진 키도 검증한다. 다른 채널의 행은 보관하지 않는다.
  const photoKey=page && eventSnapshotRecord({records:page},record.channelId,eventId,record.updateTime);
  return {...record,photoKey};
}

// 같은 카메라·이벤트를 한 번만 조회한다. 권한이 끝난 카메라에만 폐기를 알린다.
export function observeStoredEvents(channelId:string,ids:Set<string>,show:(id:string,row:StoredEvent|null)=>void) {
  const owner=new AbortController(),queue=ids.values();
  const end=()=>{
    owner.abort();
    for(const id of ids)show(id,null);
  };
  async function next(keys:string[]) {
    for(const id of queue){
      if(owner.signal.aborted)return;
      const record=await readStoredEvent(keys,id,owner.signal).catch(()=>null);
      if(!owner.signal.aborted)show(id,record);
    }
  }
  const release=checkChannel(channelId,channelId,allowed=>{
    if(owner.signal.aborted)return;
    if(!allowed)return end();
    void channelKeys(channelId,owner.signal).then(keys=>{
      for(let i=0;i<Math.min(3,ids.size);i++)void next(keys);
    }).catch(()=>{if(!owner.signal.aborted)end();});
  });
  return ()=>{owner.abort();release();};
}
