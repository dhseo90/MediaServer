// 파일 용도: 화면 안의 운영 행에만 기존 이벤트 사진을 표시하고 이탈·권한 회수 시 바이트와 요청을 폐기한다.
import {useLayoutEffect,useRef,useState} from 'react';
import {createSnapshotRequests,eventMediaPath,eventPhotoChannels,eventSnapshotRecord,opsGet} from './ops-scene-media';

const requests=createSnapshotRequests(3);
type Observer=(allowed:boolean)=>void;
type Lease={users:number; owner:AbortController; timer:number; allowed:boolean; observers:Set<Observer>};
const access=new Map<string,Lease>();
const lifetime=4000;

async function photoAllowed(channelId:string,signal:AbortSignal,automatic=false) {
  const response=await opsGet(eventMediaPath+new URLSearchParams({kind:'access',channelId}),signal,
    automatic ? {'X-VMS-Playback-Probe':'1'} : undefined);
  if([401,403].includes(response.status))return false;
  if(!response.ok)throw Error('event media unavailable');
  return (await response.json()).allowed===true;
}

function revoke(channel:string,denied=true) {
  const source=access.get(JSON.stringify([channel,channel]));
  if(source) {
    source.allowed=false;
    source.observers.forEach(observer=>observer(false));
  }
  requests.revoke(channel);
  window.dispatchEvent(new CustomEvent('ops-camera-access-ended',{detail:denied}));
}

// 녹화의 이름과 사진은 같은 채널의 권한 확인을 공유한다. 최초 확인 전에는 이름도 표시하지 않는다.
export function checkChannel(channel:string,ownerChannel=channel,observe?:Observer) {
  const key=JSON.stringify([channel,ownerChannel]);
  const current=access.get(key);
  if (current) {
    current.users++;
  } else {
    const lease:Lease={users:1,owner:new AbortController(),timer:0,allowed:false,observers:new Set()};
    const check=async()=>{
      try {
        const signal=AbortSignal.any([lease.owner.signal,AbortSignal.timeout(lifetime)]);
        const automatic=lease.allowed && ['/ops/search','/ops/recordings'].includes(location.pathname);
        if (!await photoAllowed(channel,signal,automatic)) {
          if (!lease.owner.signal.aborted) revoke(ownerChannel);
          return;
        }
        if (lease.owner.signal.aborted) return;
        if (!lease.allowed) {
          lease.allowed=true;
          lease.observers.forEach(observer=>observer(true));
        }
        lease.timer=window.setTimeout(check,lifetime);
      } catch {
        if (!lease.owner.signal.aborted) revoke(ownerChannel,false);
      }
    };
    access.set(key,lease);
    void check();
  }
  const lease=access.get(key)!;
  if (observe) {
    lease.observers.add(observe);
    if (lease.allowed) observe(true);
  }
  return ()=>{
    if (observe) lease.observers.delete(observe);
    if (--lease.users>0) return;
    lease.owner.abort();
    window.clearTimeout(lease.timer);
    access.delete(key);
  };
}

type Match = {channelId:string;eventChannel?:string;eventId:string;updateTime?:number;photoKey?:ReturnType<typeof eventSnapshotRecord>};

// 목록은 EventRecord와 정확히 결합한 JPEG만 요청한다. 검색 관측의 이벤트 ID가 하나로 확정되지 않으면 조회하지 않는다.
async function readPhoto({eventId,channelId,eventChannel,updateTime,photoKey}:Match,signal:AbortSignal,scope:(channel:string)=>void,overview:boolean) {
  const candidates=eventPhotoChannels(channelId,eventChannel);
  if (!candidates.length) return null;
  const allowed=await photoAllowed(channelId,signal).catch(()=>{
    if(!overview && !signal.aborted)revoke(channelId,false);
    if(overview)throw Error('event media unavailable');
    return null;
  });
  if(allowed===null || signal.aborted)return null;
  if (!allowed) {
    revoke(channelId);
    return null;
  }
  for(const candidate of candidates) {
    // 운영 행은 권한을 원본에 묶되 사진은 선택한 저장 채널에서만 읽는다.
    if(eventChannel!==undefined && candidate!==eventChannel) continue;
    let record=photoKey;
    if(!record || record.channelId!==candidate || record.eventId!==eventId || record.updateTime!==updateTime){
      const result=await opsGet('/ops/api/events/status?'+new URLSearchParams({channelId:candidate,eventId,includeArchives:'1',limit:'30'}),signal);
      if ([401,403].includes(result.status)) revoke(channelId);
      if (overview && result.status>=500)throw Error('event lookup unavailable');
      if (!result.ok) return null;
      record=eventSnapshotRecord(await result.json(),candidate,eventId,updateTime);
    }
    if (!record) continue;
    if(candidate!==channelId && !await photoAllowed(candidate,signal)){
      if(overview)revoke(channelId);
      return null;
    }
    scope(candidate);
    const data=await opsGet(eventMediaPath+new URLSearchParams({...record,updateTime:String(record.updateTime),kind:'snapshot'}),signal);
    if ([401,403].includes(data.status)) revoke(channelId);
    if (overview && data.status>=500)throw Error('snapshot unavailable');
    if (!data.ok) return null;
    const blob=await data.blob();
    return blob.type==='image/jpeg' && blob.size ? blob : null;
  }
  return null;
}

export function SceneThumbnail({match,loading,refreshed}:{match:Match;loading?:string;refreshed?:Date}) {
  const {channelId,eventChannel,eventId,updateTime,photoKey}=match;
  const marker=useRef<HTMLSpanElement>(null);
  const [url,setUrl]=useState<string|null>(null);
  const [missing,setMissing]=useState(false);
  const reserve=!!loading;
  const overview=!!refreshed;
  const retry=useRef<(()=>void)|null>(null);
  useLayoutEffect(()=>{retry.current?.();},[refreshed]);
  useLayoutEffect(()=>{
    const row=marker.current?.parentElement;
    if (!row) return;
    if(reserve)setMissing(false);
    let stop:(()=>void)|null=null;
    let release:(()=>void)|null=null;
    let failed=false;
    let initialKey=photoKey;
    const hide=()=>{
      stop?.();
      stop=null;
      release?.();
      release=null;
      failed=false;
      setUrl(null);
    };
    const observer=new IntersectionObserver(entries=>{
      if (!entries.some(entry=>entry.isIntersecting)) return hide();
      if (stop || document.hidden) return;
      let mediaChannel=channelId;
      // 홈 첫 장면의 크기가 뒤늦게 커져 아래 행의 요청을 취소하지 않도록 확인 중에도 자리를 둔다.
      stop=requests.observe(channelId,async signal=>{
        let photo:Blob|null=null;
        try{
          const deadline=overview?AbortSignal.any([signal,AbortSignal.timeout(lifetime)]):signal;
          // 첫 조회만 같은 응답을 공유하고, 다시 보일 때는 기존처럼 재조회한다.
          const key=initialKey;
          initialKey=null;
          photo=await readPhoto({channelId,eventChannel,eventId,updateTime,photoKey:key},deadline,c=>{mediaChannel=c;},overview);
          return photo;
        }catch{
          if(overview && !signal.aborted)revoke(channelId,false);
          return null;
        }finally{
          if(!signal.aborted)failed=!photo;
          if(reserve && !signal.aborted)setMissing(!photo);
        }
      },next=>{
        if(overview && !next){
          failed=true;
          if(reserve)setMissing(true);
        }
        setUrl(next);
        release?.();
        release=null;
        if(next){
          const sourceLease=checkChannel(channelId);
          const mediaLease=mediaChannel===channelId ? null : checkChannel(mediaChannel,channelId);
          release=()=>{sourceLease();mediaLease?.();};
        }
      });
    });
    // 자동 갱신 때 실패한 행만 다시 관찰한다. 다른 카메라의 사진과 접근 확인은 유지한다.
    retry.current=()=>{
      if(!failed || document.hidden)return;
      observer.unobserve(row);
      hide();
      if(reserve)setMissing(false);
      observer.observe(row);
    };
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
      retry.current=null;
      close();
      window.removeEventListener('search-access-denied',close);
      window.removeEventListener('events-access-ended',close);
      window.removeEventListener('pagehide',close);
      window.removeEventListener('pageshow',restore);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[channelId,eventChannel,eventId,updateTime,photoKey,reserve,overview]);
  return <span ref={marker} className="ops-scene-slot" hidden={!url && (!reserve || missing)}>
    {url?<img data-ops-scene-photo="" src={url} alt="" onError={()=>{setUrl(null);if(reserve)setMissing(true);}} />:!missing && loading}
  </span>;
}
