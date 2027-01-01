// 파일 용도: 운영 라이브의 저장 이벤트를 허용 카메라와 결합하고 상세와 사진에 같은 기록 키를 전달한다.
import type {ClientEventItem} from './live-types.ts';

export type OpsCamera = {sourceId:string; canonicalSourceKey?:string; name:string};
type RecordKey = {channelId:string; eventId:string; updateTime:number};
type EventRecord = Partial<RecordKey> & {
  eventType?:string; className?:string; snapshotPath?:string; timeBasis?:string;
  timeAnchorUtcMs?:number; timeAnchorPtsMs?:number;
};

export type OpsLiveEvent = {
  event:ClientEventItem; camera:string; time?:number; href:string; photo?:RecordKey & {eventChannel:string};
};

function absoluteTime(record:EventRecord,updateTime:number):number|undefined {
  let time=updateTime;
  if (record.timeBasis==='media-pts-ms') {
    const {timeAnchorUtcMs=0,timeAnchorPtsMs=0}=record;
    if (!Number.isSafeInteger(timeAnchorUtcMs) || timeAnchorUtcMs<=0 ||
        !Number.isSafeInteger(timeAnchorPtsMs) || timeAnchorPtsMs<0) return undefined;
    time=timeAnchorUtcMs+(updateTime-timeAnchorPtsMs);
  } else if (record.timeBasis && record.timeBasis!=='utc-ms') return undefined;
  return Number.isSafeInteger(time) && time>1_000_000_000_000 && time<=8_640_000_000_000_000 ? time : undefined;
}

export function recentOpsEvents(previous:OpsLiveEvent[],records:EventRecord[],cameras:OpsCamera[],limit=12):OpsLiveEvent[] {
  const byChannel=new Map<string,OpsCamera|null>();
  for(const camera of cameras) {
    for(const channel of new Set([camera.sourceId,camera.canonicalSourceKey])) {
      if(channel) byChannel.set(channel,byChannel.has(channel)?null:camera);
    }
  }
  // 페이지 사이에 새 기록이 추가돼도 앞에서 본 정확한 키는 한 번만 보인다.
  const latest=new Map(previous.map(item=>[item.href,item]));
  for(const record of records) {
    if(latest.size>=limit) break;
    const {channelId,eventId,updateTime}=record ?? {};
    if (typeof channelId!=='string' || typeof eventId!=='string' || !eventId ||
        typeof updateTime!=='number' || !Number.isSafeInteger(updateTime)) continue;
    const camera=byChannel.get(channelId);
    if (!camera) continue;
    const target=new URLSearchParams({channel:camera.sourceId,eventId,updateTime:String(updateTime)});
    if(channelId!==camera.sourceId) target.set('recordChannel','canonical');
    const href='/ops/events#'+target;
    if (latest.has(href)) continue;
    const event={
      eventId,
      eventType:typeof record.eventType==='string'?record.eventType:'',
      className:typeof record.className==='string'?record.className:'',
    };
    latest.set(href,{event,camera:camera.name,time:absoluteTime(record,updateTime),href,
      photo:record.snapshotPath?{channelId:camera.sourceId,eventChannel:channelId,eventId,updateTime}:undefined});
  }
  return [...latest.values()];
}
