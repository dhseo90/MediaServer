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
export function overview(sources:Row,health:Row,events:Row,recording:Row,at:Date,allows:(sourceId:string)=>boolean,bindings?:Row) {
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
  const hourly=Array<number>(24).fill(0);
  const today=new Map<string,number>();
  const start=new Date(at.getFullYear(),at.getMonth(),at.getDate()).getTime();
  const end=new Date(at.getFullYear(),at.getMonth(),at.getDate()+1).getTime();
  // 최신 저장 순서는 발생 시각 순서를 보장하지 않는다. 중간에 어제 기록이 있어도 끝까지 확인한다.
  let complete=!!records && recent.length===records.length && page.hasMore===false && page.truncated===false &&
    page.skippedCorruptLines===0 && page.partialLineCount===0 && object(page.storage).enabled!==false;
  for(const row of recent){
    if(row.time===undefined){complete=false;continue;}
    if(row.time<start || row.time>=end)continue;
    hourly[new Date(row.time).getHours()]++;
    const id=new URLSearchParams(row.href.split('#')[1]).get('channel')!;
    today.set(id,(today.get(id)??0)+1);
  }
  const cameraError=!rows || cameras.length!==rows.length;
  const eventError=!records || object(page.storage).enabled===false;
  const viewError=bindings!==undefined && !views;
  const partial=viewError || cameraError || !states || states.length!==cameras.length || cameras.some(c=>c.status==='unknown') ||
    eventError || Number(page.skippedCorruptLines)>0 || Number(page.partialLineCount)>0 || !channels || typeof recording.enabled!=='boolean' ||
    (recording.enabled && (typeof recording.degraded!=='boolean'||channels.some(c=>typeof c.storageBlocked!=='boolean')));
  return {at,cameras,registered:rows?.length,cameraError,viewError,issues,partial,eventError,recent,hourly:complete?hourly:null,today:complete?today:null};
}
export type Overview=ReturnType<typeof overview>;
