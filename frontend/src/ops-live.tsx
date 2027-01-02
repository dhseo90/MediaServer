// 파일 용도: 운영 문서에 공유 라이브 세션을 직접 올리고 운영 범위에만 사진·녹화 표시를 연결한다.
import {useEffect,useMemo,useState} from 'react';
import {mountLiveScreen} from './client-live/live-access';
import {useEnglish} from './skip-link';
import {LiveWorkspace} from './client-live/LiveWorkspace';
import {safeViewerText,type ClientView} from './client-live/live-types';
import {recentOpsEvents,type OpsCamera,type OpsLiveEvent} from './client-live/ops-events';
import {SceneThumbnail} from './ops-scene-thumbnail';
import {LiveRecordingStrip} from './ops-live-recordings';
import {opsGet} from './ops-scene-media';

type Binding = {viewId:string; sourceId:string; enabled:boolean; eventChannel?:string};
type ViewState = 'loading'|'ready'|'error';

function OpsLive({read}:{read:typeof fetch}) {
  const en=useEnglish();
  const [views,setViews]=useState<ClientView[]>([]);
  const [bindings,setBindings]=useState<Binding[]>([]);
  const [bindingState,setBindingState]=useState<ViewState>('loading');
  const [phase,setPhase]=useState<ViewState>('loading');
  const [events,setEvents]=useState<{cameras:OpsCamera[];state:ViewState|'partial';items:OpsLiveEvent[]}>();
  const [generation,retry]=useState(0);
  useEffect(()=>{
    const owner=new AbortController();
    const {signal}=owner;
    async function load() {
      setPhase('loading');
      try {
        const response=await read('/client/api/views',{credentials:'same-origin',cache:'no-store',redirect:'error',signal});
        if (!response.ok) throw Error('live view list');
        const data=await response.json();
        if (!Array.isArray(data.views) || data.views.some((view:ClientView)=>!view || typeof view.viewId!=='string' || !view.viewId)) {
          throw Error('live view list');
        }
        if (signal.aborted) return;
        setViews(data.views);
        setPhase('ready');
      } catch {
        if (!signal.aborted) setPhase('error');
      }
    }
    void load();
    return ()=>owner.abort();
  },[generation]);

  useEffect(()=>{
    const owner=new AbortController();
    const {signal}=owner;
    let timer=0;
    const clear=()=>{
      owner.abort();
      window.clearTimeout(timer);
    };
    const hide=()=>{
      clear();
      setBindings([]);
      setBindingState('loading');
    };
    const read=async()=>{
      try {
        const response=await opsGet('/ops/api/views',signal);
        if (!response.ok) throw Error('ops view list');
        const data=await response.json();
        if (!Array.isArray(data.views)) throw Error('ops view list');
        const reply=await opsGet('/ops/api/sources',signal);
        if (!reply.ok) throw Error('ops source list');
        const sources:{sourceId:string;canonicalSourceKey:string;enabled:boolean}[]=(await reply.json()).sources;
        if (!Array.isArray(sources)) throw Error('ops source list');
        const projected:Binding[]=data.views.map(({viewId,sourceId,enabled}:Binding)=>{
          const matches=sources.filter(s=>s.enabled && s.sourceId===sourceId);
          const key=matches.length===1 ? matches[0].canonicalSourceKey : '';
          return {viewId,sourceId,enabled:enabled && matches.length===1,
            eventChannel:key && sources.filter(s=>s.enabled && s.canonicalSourceKey===key).length===1 ? key : undefined};
        });
        if (!signal.aborted) {
          setBindings(previous=>JSON.stringify(previous)===JSON.stringify(projected) ? previous : projected);
          setBindingState('ready');
        }
      } catch {
        if (!signal.aborted) {
          setBindings([]);
          setBindingState('error');
        }
      } finally {
        if (!signal.aborted) timer=window.setTimeout(read,15000);
      }
    };
    const restore=(event:PageTransitionEvent)=>{
      if(event.persisted){setPhase('loading');retry(n=>n+1);}
    };
    void read();
    window.addEventListener('pageshow',restore);
    window.addEventListener('pagehide',hide);
    return ()=>{
      clear();
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',restore);
    };
  },[generation]);

  const eventCameras=useMemo(()=>{
    const cameras=new Map<string,OpsCamera>();
    for(const view of views) {
      const matches=bindings.filter(binding=>binding.viewId===view.viewId && binding.enabled);
      if(matches.length!==1) continue;
      const {sourceId,eventChannel}=matches[0];
      if(!cameras.has(sourceId)) cameras.set(sourceId,{
        sourceId,canonicalSourceKey:eventChannel,name:safeViewerText(view.displayName,view.viewId),
      });
    }
    return [...cameras.values()];
  },[views,bindings]);

  useEffect(()=>{
    const owner=new AbortController();
    const {signal}=owner;
    let timer=0;
    const clear=()=>{
      owner.abort();
      window.clearTimeout(timer);
    };
    const hide=()=>{
      clear();
      setEvents(undefined);
    };
    const read=async()=>{
      try {
        let items:OpsLiveEvent[]=[];
        let offset=0;
        let partial=false;
        // 첫 화면은 12건만 읽는다. 허용 채널이 드문 경우에도 두 페이지까지만 더 찾는다.
        for (const limit of ['12','500','500']) {
          const query=new URLSearchParams({order:'newest',limit,includeArchives:'1',offset:String(offset)});
          const response=await opsGet('/ops/api/events/status?'+query,signal);
          if (!response.ok) throw Error('live events');
          const {records:page}=await response.json();
          if (!Array.isArray(page?.records) || typeof page.hasMore!=='boolean') throw Error('live events page');
          items=recentOpsEvents(items,page.records,eventCameras);
          partial=items.length<12 && page.hasMore;
          if (!partial) break;
          if (!Number.isSafeInteger(page.nextOffset) || page.nextOffset<=offset) throw Error('live events offset');
          offset=page.nextOffset;
        }
        if (!signal.aborted) setEvents({cameras:eventCameras,state:partial?'partial':'ready',items});
      } catch {
        if (!signal.aborted) setEvents({cameras:eventCameras,state:'error',items:[]});
      } finally {
        if (!signal.aborted) timer=window.setTimeout(read,15000);
      }
    };
    if (eventCameras.length) void read();
    window.addEventListener('pagehide',hide);
    return ()=>{
      clear();
      window.removeEventListener('pagehide',hide);
    };
  },[eventCameras]);

  if (phase!=='ready') return <p role="status" className="vms-monitor-status">
    {phase==='loading' ? (en?'Loading cameras…':'카메라 불러오는 중…') : (en?'Cameras could not be loaded.':'카메라를 불러오지 못했습니다.')}
    {phase==='error' && <button type="button" onClick={()=>retry(n=>n+1)}>{en?'Retry':'다시 시도'}</button>}
  </p>;

  const feed=events?.cameras===eventCameras ? events : undefined;
  const feedState=bindingState!=='ready' || !eventCameras.length ? bindingState : feed?.state ?? 'loading';
  return <LiveWorkspace read={read} views={views} isPreviewMode embeddedViewId="" ops={{
    preview:(viewId)=>'/client/live#'+new URLSearchParams({view:viewId}),
    events:{state:feedState,items:(feed?.items ?? []).map(item=>({...item,photo:item.photo?<SceneThumbnail match={item.photo}/>:null}))},
    recording:(view)=><LiveRecordingStrip key={view.viewId} viewId={view.viewId} bindings={bindings}
      name={view.displayName || view.viewId} en={en}/>,
  }}/>;
}

export function mountOpsLive() {
  const host=document.querySelector<HTMLElement>('[data-vms-ops-live]');
  if (!host) return;
  document.body.dataset.vmsReactLive='true';
  mountLiveScreen(host,read=><OpsLive read={read}/>);
}
