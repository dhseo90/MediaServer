// 파일 용도: 화면 안의 운영 행에만 기존 이벤트 사진을 표시하고 이탈·권한 회수 시 바이트와 요청을 폐기한다.
import {useLayoutEffect,useRef,useState} from 'react';
import {createSnapshotRequests,eventMediaPath,eventSnapshotRecord,opsGet} from './ops-scene-media';

const requests=createSnapshotRequests(3);
const access=new Map<string,{users:number; owner:AbortController; timer:number}>();
const lifetime=4000;

async function photoAllowed(channelId:string,signal:AbortSignal) {
  const response=await opsGet(eventMediaPath+new URLSearchParams({kind:'access',channelId}),signal);
  return response.ok && (await response.json()).allowed===true;
}

function checkChannel(channel:string) {
  const current=access.get(channel);
  if (current) {
    current.users++;
  } else {
    const lease={users:1,owner:new AbortController(),timer:0};
    const check=async()=>{
      try {
        const signal=AbortSignal.any([lease.owner.signal,AbortSignal.timeout(lifetime)]);
        if (!await photoAllowed(channel,signal)) throw Error('event access');
        if (!lease.owner.signal.aborted) lease.timer=window.setTimeout(check,lifetime);
      } catch {
        if (!lease.owner.signal.aborted) requests.revoke(channel);
      }
    };
    access.set(channel,lease);
    void check();
  }
  return ()=>{
    const lease=access.get(channel);
    if (!lease || --lease.users>0) return;
    lease.owner.abort();
    window.clearTimeout(lease.timer);
    access.delete(channel);
  };
}

type Match = {channelId:string;eventId:string;updateTime?:number};

// 목록은 EventRecord와 정확히 결합한 JPEG만 요청한다. 검색 관측의 이벤트 ID가 하나로 확정되지 않으면 조회하지 않는다.
async function readPhoto({eventId,channelId,updateTime}:Match,signal:AbortSignal) {
  if (!await photoAllowed(channelId,signal)) {
    requests.revoke(channelId);
    return null;
  }
  const result=await opsGet('/ops/api/events/status?'+new URLSearchParams({channelId,eventId,includeArchives:'1',limit:'30'}),signal);
  if ([401,403].includes(result.status)) requests.revoke(channelId);
  if (!result.ok) return null;
  const record=eventSnapshotRecord(await result.json(),channelId,eventId,updateTime);
  if (!record) return null;
  const data=await opsGet(eventMediaPath+new URLSearchParams({...record,updateTime:String(record.updateTime),kind:'snapshot'}),signal);
  if ([401,403].includes(data.status)) requests.revoke(channelId);
  if (!data.ok) return null;
  const blob=await data.blob();
  return blob.type==='image/jpeg' && blob.size ? blob : null;
}

export function SceneThumbnail({match}:{match:Match}) {
  const {channelId,eventId,updateTime}=match;
  const marker=useRef<HTMLSpanElement>(null);
  const [url,setUrl]=useState<string|null>(null);
  useLayoutEffect(()=>{
    const row=marker.current?.parentElement;
    if (!row) return;
    let stop:(()=>void)|null=null;
    let release:(()=>void)|null=null;
    const hide=()=>{
      stop?.();
      stop=null;
      release?.();
      release=null;
      setUrl(null);
    };
    const observer=new IntersectionObserver(entries=>{
      if (!entries.some(entry=>entry.isIntersecting)) return hide();
      if (stop || document.hidden) return;
      stop=requests.observe(channelId,s=>readPhoto({channelId,eventId,updateTime},s),next=>{
        setUrl(next);
        release?.();
        release=next ? checkChannel(channelId) : null;
      });
    });
    const close=()=>{observer.disconnect();hide();};
    const visibility=()=>{
      if (document.hidden) close();
      else observer.observe(row);
    };
    const restore=(event:PageTransitionEvent)=>{if (event.persisted) visibility();};
    observer.observe(row);
    window.addEventListener('search-access-denied',close);
    window.addEventListener('events-access-ended',close);
    window.addEventListener('pagehide',close);
    window.addEventListener('pageshow',restore);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      close();
      window.removeEventListener('search-access-denied',close);
      window.removeEventListener('events-access-ended',close);
      window.removeEventListener('pagehide',close);
      window.removeEventListener('pageshow',restore);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[channelId,eventId,updateTime]);
  return <span ref={marker} className="ops-scene-slot" hidden={!url}>
    {url && <img data-ops-scene-photo="" src={url} alt="" onError={()=>setUrl(null)} />}
  </span>;
}
