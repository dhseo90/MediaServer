// 파일 용도: 운영 첫 화면에 필요한 카메라 상태와 저장 이벤트만 남기고 불완전한 집계를 구분한다.
import {recentOpsEvents,type OpsCamera} from './client-live/ops-events';
import {object} from './ops-summary-data';

type Row=Record<string,unknown>;
function list(input:unknown):Row[]|undefined {
  if(Array.isArray(input) && input.every(row=>row && typeof row==='object' && !Array.isArray(row))) return input;
}
function statusOf(health:Row|undefined) {
  switch(health?.status+'/'+health?.reason){
    case 'live/receiving':return 'live';
    case 'offline/no-subscriber':
    case 'connecting/no-egress-session':
    case 'connecting/initializing':return 'waiting';
    case 'offline/disabled':return 'disabled';
    case 'offline/unreachable':return 'lost';
    case 'stale/last-frame-aged':
    case 'stale/metadata-aged':return 'late';
    default:return 'unknown';
  }
}
export type Camera=OpsCamera & {status:ReturnType<typeof statusOf>;fps?:number;live?:string};
export type Issue={kind:'lost'|'late'|'blocked'|'storage';camera?:string};
type DayRead={events:Row;early:Row;start:number;end:number};
function usable(page:Row) {
  return object(page.storage).enabled!==false && Number.isSafeInteger(page.skippedCorruptLines) &&
    Number(page.skippedCorruptLines)>=0 && page.partialLineCount===0;
}
function dayCounts(day:DayRead,latest:Row[],cameras:Camera[],at:Date){
  const page=object(day.events.records),early=object(day.early.records);
  const records=list(page.records),prior=list(early.records);
  // 시각 필터는 원본의 시작·종료 시각에 적용된다. 영상 시각이 섞이면 UTC 하루로 단정하지 않는다.
  if(!records || !prior || !usable(page) || !usable(early) ||
      page.hasMore!==false || page.truncated!==false || prior.some(r=>r.timeBasis!=='utc-ms') ||
      at.getTime()<day.start || at.getTime()>=day.end ||
      records.some(r=>r.timeBasis!=='utc-ms') || latest.some(r=>r.timeBasis!=='utc-ms'))return null;
  const events=recentOpsEvents([],records,cameras,500);
  if(events.length!==records.length)return null;
  const hourly=Array<number>(24).fill(0);
  const today=new Map<string,number>();
  for(const row of events){
    if(row.time===undefined)return null;
    if(row.time<day.start || row.time>=day.end)continue;
    hourly[new Date(row.time).getHours()]++;
    const id=new URLSearchParams(row.href.split('#')[1]).get('channel')!;
    today.set(id,(today.get(id)??0)+1);
  }
  return {hourly,today};
}
export function overview(sources:Row,health:Row,events:Row,recording:Row,at:Date,allows:(sourceId:string)=>boolean,bindings?:Row,day?:DayRead) {
  const rows=list(sources.sources);
  const views=list(bindings?.views);
  const states=list(health.sourceHealth);
  const channels=list(recording.channels);
  const cameras:Camera[]=[],issues:Issue[]=[];
  const seen=new Set<string>();
  for(const {sourceId,canonicalSourceKey,displayName,enabled} of rows??[]){
    if(typeof sourceId!=='string'||!sourceId||seen.has(sourceId)||!allows(sourceId))continue;
    seen.add(sourceId);
    const matches=states?.filter(item=>item.sourceId===sourceId);
    const item=matches?.length===1?matches[0]:undefined;
    const status=statusOf(item);
    const name=typeof displayName==='string' && displayName.trim()?displayName:sourceId;
    const {fps}=object(item?.codec);
    // 라이브와 같은 서버 허용 목록에서만 고른다. 운영자에 대한 서버 판정을 별도로 추정하지 않는다.
    const candidates=views?.filter(v=>enabled && v.sourceId===sourceId && typeof v.viewId==='string' && v.viewId);
    const selected=candidates?.find(v=>v.viewId===sourceId)??candidates?.[0];
    const live=selected?'/ops/live#'+new URLSearchParams({view:String(selected.viewId),start:'1'}):undefined;
    cameras.push({sourceId,name,status,live,canonicalSourceKey:typeof canonicalSourceKey==='string'?canonicalSourceKey:undefined,
      fps:status==='live' && typeof fps==='number' && fps>0?fps:undefined});
    if(status==='lost'||status==='late')issues.push({kind:status,camera:name});
  }
  if(recording.enabled===true){
    if(recording.degraded===true)issues.push({kind:'storage'});
    for(const channel of channels??[])if(channel.storageBlocked===true && typeof channel.channelId==='string' && allows(channel.channelId)){
      issues.push({kind:'blocked',camera:cameras.find(c=>c.sourceId===channel.channelId)?.name});
    }
  }
  const page=object(events.records);
  const records=list(page.records);
  const recent=recentOpsEvents([],records??[],cameras,500);
  const counts=day && records?dayCounts(day,records,cameras,at):null;
  // API에 시간 기준별 필터가 없어 최신 목록 밖의 UTC 숫자와 비슷한 영상 시각은 배제할 수 없다.
  const lowerBound=page.hasMore!==false || page.truncated!==false;
  const recentEmpty=records?.length===0 && !lowerBound && usable(page) && page.skippedCorruptLines===0;
  const daily=object(day?.events.records);
  // 같은 손상 줄이 최신순과 날짜 조회 양쪽에서 관측될 수 있으므로 합산하지 않는다.
  const skipped=Math.max(...[page,daily,object(day?.early.records)].map(p=>
    Number.isSafeInteger(p.skippedCorruptLines)?Number(p.skippedCorruptLines):0));
  const dayError=!!day && (!list(daily.records) || !list(object(day.early.records).records) || object(daily.storage).enabled===false);
  const cameraError=!rows || cameras.length!==rows.length;
  const eventError=!records || object(page.storage).enabled===false;
  const viewError=bindings!==undefined && !views;
  const partial=viewError || cameraError || !states || states.length!==cameras.length || cameras.some(c=>c.status==='unknown') ||
    eventError || dayError || Number(page.partialLineCount)>0 || !channels || typeof recording.enabled!=='boolean' ||
    (recording.enabled && (typeof recording.degraded!=='boolean'||channels.some(c=>typeof c.storageBlocked!=='boolean')));
  return {at,cameras,registered:rows?.length,cameraError,viewError,issues,partial,eventError,dayError,skipped,recent,recentEmpty,lowerBound,hourly:counts?.hourly??null,today:counts?.today??null};
}
export type Overview=ReturnType<typeof overview>;
