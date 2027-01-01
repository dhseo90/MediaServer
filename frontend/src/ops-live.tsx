// 파일 용도: 운영 문서에 공유 라이브 세션을 직접 올리고 운영 범위에만 사진·녹화 표시를 연결한다.
import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {useEnglish} from './skip-link';
import {LiveWorkspace} from './client-live/LiveWorkspace';
import type {ClientView} from './client-live/live-types';
import {SceneThumbnail} from './ops-scene-thumbnail';
import {LiveRecordingStrip} from './ops-live-recordings';
import {opsGet} from './ops-scene-media';

type Binding = {viewId:string; sourceId:string; enabled:boolean; eventChannel?:string};
type ViewState = 'loading'|'ready'|'error';

function OpsLive() {
  const en=useEnglish();
  const [views,setViews]=useState<ClientView[]>([]);
  const [bindings,setBindings]=useState<Binding[]>([]);
  const [phase,setPhase]=useState<ViewState>('loading');
  const [generation,retry]=useState(0);
  useEffect(()=>{
    const owner=new AbortController();
    const {signal}=owner;
    async function load() {
      setPhase('loading');
      try {
        const response=await opsGet('/client/api/views',signal);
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
      setBindings([]);
    };
    const read=async()=>{
      try {
        const response=await opsGet('/ops/api/views',signal);
        if (!response.ok) throw Error('ops view list');
        const data=await response.json();
        if (!Array.isArray(data.views)) throw Error('ops view list');
        const reply=await opsGet('/ops/api/sources',signal);
        const sources:{sourceId:string;canonicalSourceKey:string;enabled:boolean}[]=reply.ok ? (await reply.json()).sources ?? [] : [];
        const projected:Binding[]=data.views.map(({viewId,sourceId,enabled}:Binding)=>{
          const matches=sources.filter(s=>s.enabled && s.sourceId===sourceId);
          const key=matches.length===1 ? matches[0].canonicalSourceKey : '';
          return {viewId,sourceId,enabled,eventChannel:key && sources.filter(s=>s.enabled && s.canonicalSourceKey===key).length===1 ? key : undefined};
        });
        if (!signal.aborted) setBindings(previous=>JSON.stringify(previous)===JSON.stringify(projected) ? previous : projected);
      } catch {
        if (!signal.aborted) setBindings([]);
      } finally {
        if (!signal.aborted) timer=window.setTimeout(read,15000);
      }
    };
    const restore=(event:PageTransitionEvent)=>{
      if(event.persisted){setPhase('loading');retry(n=>n+1);}
    };
    void read();
    window.addEventListener('pageshow',restore);
    window.addEventListener('pagehide',clear);
    return ()=>{
      clear();
      window.removeEventListener('pagehide',clear);
      window.removeEventListener('pageshow',restore);
    };
  },[generation]);

  if (phase!=='ready') return <p role="status" className="vms-monitor-status">
    {phase==='loading' ? (en?'Loading cameras…':'카메라 불러오는 중…') : (en?'Cameras could not be loaded.':'카메라를 불러오지 못했습니다.')}
    {phase==='error' && <button type="button" onClick={()=>retry(n=>n+1)}>{en?'Retry':'다시 시도'}</button>}
  </p>;

  const sourceFor=(viewId:string)=>{
    const matches=bindings.filter(binding=>binding.viewId===viewId && binding.enabled);
    return matches.length===1 ? matches[0] : undefined;
  };
  return <LiveWorkspace views={views} isPreviewMode embeddedViewId="" ops={{
    preview:(viewId)=>'/client/live#'+new URLSearchParams({view:viewId}),
    eventPhoto:(viewId,event)=>{
      const source=sourceFor(viewId);
      const updateTime=event.updateTime==null?undefined:Number(event.updateTime);
      return source && event.eventId && Number.isSafeInteger(updateTime)
        ? <SceneThumbnail match={{channelId:source.sourceId,eventChannel:source.eventChannel,eventId:event.eventId,updateTime}}/> : null;
    },
    recording:(view)=><LiveRecordingStrip key={view.viewId} viewId={view.viewId} bindings={bindings}
      name={view.displayName || view.viewId} en={en}/>,
  }}/>;
}

export function mountOpsLive() {
  const host=document.querySelector<HTMLElement>('[data-vms-ops-live]');
  if (!host) return;
  document.body.dataset.vmsReactLive='true';
  createRoot(host).render(<OpsLive/>);
}
