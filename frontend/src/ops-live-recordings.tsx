// 파일 용도: 운영 라이브의 선택 공개 뷰를 허용된 실제 녹화 채널의 오늘 구간에 연결한다.
import {useEffect,useState} from 'react';
import {opsGet,recordingBands,recordingChannelForView} from './ops-scene-media';

type Strip = {name:string; start:number; end:number; readUntil:number;
  bands:ReturnType<typeof recordingBands>; partial:boolean};
type Binding = {viewId:string;sourceId:string;enabled:boolean};

export function LiveRecordingStrip({viewId,bindings,name,en}:{viewId:string;bindings:Binding[];name:string;en:boolean}) {
  const [strip,setStrip]=useState<Strip|null>(null);
  useEffect(()=>{
    const owner=new AbortController();
    const {signal}=owner;
    let timer=0;
    const close=()=>{
      owner.abort();
      window.clearTimeout(timer);
      setStrip(null);
    };
    const refresh=async()=>{
      try {
        const response=await opsGet('/ops/api/recordings/status',signal);
        if (!response.ok) throw Error('recordings access');
        const data=await response.json();
        const channel=Array.isArray(data.channels) ? recordingChannelForView(bindings,data.channels,viewId) : null;
        if (!channel) { setStrip(null); return; }
        const now=new Date();
        const start=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
        const end=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
        const readUntil=Math.min(end,now.getTime()+1);
        const params=new URLSearchParams({channelId:channel,startTimeMs:String(start),endTimeMs:String(readUntil),limit:'1000'});
        const timeline=await opsGet('/ops/api/recordings/timeline?'+params,signal);
        if (!timeline.ok) throw Error('recordings timeline');
        const {items,total}=await timeline.json();
        if (!Array.isArray(items) || !Number.isSafeInteger(total) || total<items.length) throw Error('recordings timeline');
        if (!signal.aborted) setStrip({name,start,end,readUntil,bands:recordingBands(items,channel,start,end),partial:total>items.length});
      } catch {
        if (!signal.aborted) setStrip(null);
      } finally {
        if (!signal.aborted) timer=window.setTimeout(refresh,15000);
      }
    };
    void refresh();
    window.addEventListener('pagehide',close);
    return ()=>{
      close();
      window.removeEventListener('pagehide',close);
    };
  },[viewId,bindings,name]);
  if (!strip) return null;
  const label=en?'Today’s recordings':'오늘 녹화';
  const hours=Array.from({length:5},(_,i)=>new Date(strip.start+(strip.end-strip.start)*i/4).toLocaleTimeString(en?'en-GB':'ko',{
    hour:'2-digit',minute:'2-digit',hour12:false,
  }));
  return <section className="ops-live-recording" data-ops-live-recording-strip="" aria-label={label}>
    <header>
      <strong>{strip.name}</strong><span>{label}</span>
      <span className="ops-live-recording-note">
        {strip.partial ? (en?'Partial range':'일부 구간') : !strip.bands.length ? (en?'No time-mapped recordings':'시각이 확인된 녹화 없음') : ''}
      </span>
    </header>
    <div className="ops-live-recording-band" aria-hidden="true">
      {strip.bands.map((band,index)=><i key={index} data-recording-kind={band.event?'event':'continuous'}
        style={{left:band.start+'%',width:band.width+'%'}} />)}
      <i className="ops-live-recording-now" style={{left:(strip.readUntil-strip.start)*100/(strip.end-strip.start)+'%'}} />
    </div>
    <div className="ops-live-recording-hours" aria-hidden="true">{hours.map((hour,i)=><span key={i}>{hour}</span>)}</div>
  </section>;
}
