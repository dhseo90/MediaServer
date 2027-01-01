// 파일 용도: 현재 재생기 하나에만 조작을 연결하고, 조회한 카메라의 이벤트를 기존 파일 선택에 연결한다.
import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEnglish } from './skip-link';
import {eventLabel} from './event-names';
import {checkChannel,SceneThumbnail} from './ops-scene-thumbnail';
import {opsGet} from './ops-scene-media';
import type { Span, WindowData } from './timeline-time';

export type RecordingItem = Span & {
  itemId:string; channelId:string; eventId?:string; segmentId?:string;
  utcRange?:{mappingProvenance:string; uncertaintyNs?:string};
};
export type RecordingHost = HTMLElement & {range?:WindowData; selection?:RecordingItem|null};
const byId = (name:string) => document.getElementById(name)!;
const localTime = (ms:string) => new Date(Number(ms)).toLocaleTimeString('en-GB',{hour12:false});

// 십진수 문자열을 그대로 나눠 나노초 정밀도를 잃지 않는다.
function uncertainty(item:RecordingItem,en:boolean) {
  const ns=item.utcRange?.uncertaintyNs;
  if (!ns || !/^\d+$/.test(ns)) return en?'Uncertainty unknown':'오차 미확인';
  const value=ns.padStart(7,'0');
  const fraction=value.slice(-6).replace(/0+$/,'');
  return '± '+value.slice(0,-6)+(fraction?'.'+fraction:'')+' ms';
}

function Transport({movie,item}:{movie:HTMLVideoElement;item?:RecordingItem|null}) {
  const en = useEnglish();
  const label = (ko:string,english:string) => en ? english : ko;
  const [ready,setReady] = useState(false);
  const [playing,setPlaying] = useState(false);
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    const refresh = () => {
      setReady(!movie.error && movie.readyState>=1 && movie.controls);
      setPlaying(!movie.paused);
      setFailed(Boolean(movie.error));
    };
    const events=['emptied','loadedmetadata','canplay','play','pause','error','ended','seeked'];
    events.forEach(name=>movie.addEventListener(name,refresh));
    refresh();
    return ()=>events.forEach(name=>movie.removeEventListener(name,refresh));
  },[movie,item]);
  function skip(delta:number) {
    if (ready && Number.isFinite(movie.duration)) movie.currentTime=Math.min(movie.duration,Math.max(0,movie.currentTime+delta));
  }
  const mapping=item?.utcRange;
  const estimated=mapping?.mappingProvenance==='estimated';
  return <>
    <button className="button-primary" disabled={!ready} onClick={()=>{
      if (movie.paused) void movie.play().catch(()=>{if(movie.error)setFailed(true);});
      else movie.pause();
    }}>{playing?label('일시 정지','Pause'):label('재생','Play')}</button>
    <button disabled={!ready} onClick={()=>skip(-10)}>{label('10초 전','−10 s')}</button>
    <button disabled={!ready} onClick={()=>skip(10)}>{label('10초 후','+10 s')}</button>
    {item && <span className="recording-time">
      {item.startTimeMs && <>{label('구간 시작','Interval start')} <strong>{localTime(item.startTimeMs)}</strong></>}
      {item.rangeBasis==='requested-fallback' ? label('요청 구간 · 실제 범위 미확인','Requested interval · coverage unknown') :
        estimated ? label('추정 시각','Estimated time') : mapping?.mappingProvenance==='source-capture' ?
          label('원본 시각','Source time') : mapping ? label('서버 관측 시각','Server observation') : label('시간 미확인','Time unknown')}
      {(estimated || mapping?.uncertaintyNs) && ' '+uncertainty(item,en)}
    </span>}
    {(failed || item && !item.playable) && <span role="alert">{label('파일을 재생할 수 없습니다.','Cannot play this recording.')}</span>}
  </>;
}

type StoredEvent = {eventType:string; updateTime:number; snapshotPath?:string};

async function readStoredEvent(channelId:string,eventId:string,signal:AbortSignal):Promise<StoredEvent|null> {
  const params=new URLSearchParams({channelId,eventId,includeArchives:'1',limit:'2'});
  const response=await opsGet('/ops/api/events/status?'+params,signal);
  if (!response.ok) return null;
  const {records:page}=await response.json();
  if (page?.hasMore!==false || page.truncated!==false || !Array.isArray(page.records) || page.records.length!==1) return null;
  const [record]=page.records;
  if (record?.channelId!==channelId || record.eventId!==eventId || typeof record.eventType!=='string' ||
      !record.eventType.trim() || !Number.isSafeInteger(record.updateTime)) return null;
  return record;
}

// 한 파일의 여러 구간은 동일한 조회를 공유한다. 화면을 바꾼 뒤 도착한 응답은 재사용하지 않는다.
function useStoredEvents(host:RecordingHost,range?:WindowData) {
  const [result,setResult]=useState<{range:WindowData;rows:Map<string,StoredEvent|null>}>();
  useLayoutEffect(()=>{
    if (!range) {setResult(undefined);return;}
    const owner=new AbortController();
    const {channelId}=range;
    const ids=new Set<string>();
    for (const item of range.items as RecordingItem[]) {
      if (item.kind==='event' && item.channelId===channelId && item.eventId) ids.add(item.eventId);
    }
    if(!ids.size)return;
    const current=range;
    const queue=ids.values();
    const rows=new Map<string,StoredEvent|null>();
    async function next() {
      for (const id of queue) {
        if (owner.signal.aborted || host.range!==range) return;
        const record=await readStoredEvent(channelId,id,owner.signal).catch(()=>null);
        if (owner.signal.aborted || host.range!==range) return;
        rows.set(id,record);
        setResult({range:current,rows:new Map(rows)});
      }
    }
    const release=checkChannel(channelId,channelId,allowed=>{
      if (host.range!==current || owner.signal.aborted) return;
      if (!allowed) {
        owner.abort();
        setResult({range:current,rows:new Map(Array.from(ids,id=>[id,null]))});
        return;
      }
      for(let i=0;i<Math.min(3,ids.size);i++)void next();
    });
    return ()=>{owner.abort();release();};
  },[host,range]);
  return result && result.range===range ? result.rows : undefined;
}

export function RecordingControls({host,range,exact}:{host:RecordingHost;range?:WindowData;exact:HTMLVideoElement|null}) {
  const en=useEnglish();
  const label=(ko:string,english:string)=>en?english:ko;
  const events=useStoredEvents(host,range);
  const channel=byId('opsRecordingChannelFilter') as HTMLSelectElement;
  const [selection,select]=useState(host.selection);
  const [camera,setCamera]=useState('');
  useEffect(()=>{
    const update=()=>select(host.selection);
    const sync=()=>setCamera(channel.selectedOptions[0]?.text || '');
    const resize=()=>{channel.size=window.innerWidth>860?4:1;};
    const observer=new MutationObserver(sync);
    observer.observe(channel,{childList:true});
    channel.addEventListener('change',sync);
    window.addEventListener('resize',resize);
    host.addEventListener('timeline-selection',update);
    resize(); sync(); update();
    return ()=>{
      observer.disconnect();
      channel.removeEventListener('change',sync);
      window.removeEventListener('resize',resize);
      host.removeEventListener('timeline-selection',update);
    };
  },[channel,host]);
  // 같은 이벤트 파일에 대응하는 구간이 여러 개여도 파일 시작 재생은 한 번만 제공한다.
  const clips=new Map<string,RecordingItem>();
  for (const item of (range?.items ?? []) as RecordingItem[]) {
    if (item.kind!=='event') continue;
    const key=JSON.stringify([item.eventId,item.segmentId || item.itemId]);
    if(!clips.has(key))clips.set(key,item);
  }
  const header=byId('console-toolbar-host');
  return <>
    {header && createPortal(<div className="recording-title"><h2>{label('녹화','Recordings')}</h2>
      <span>{camera}</span>{range && <time>{new Date(range.start).toLocaleDateString(en?'en-GB':'ko-KR')}</time>}</div>,header)}
    {createPortal(<>
      <h3>{label('이 카메라의 이벤트','Camera events')}</h3>
      {range && Array.from(clips.values(),item=>{
        const id=item.channelId===range.channelId ? item.eventId : undefined;
        const record=id ? events?.get(id) : null;
        return <button key={item.itemId} type="button" aria-busy={record===undefined}
          aria-pressed={selection?.itemId===item.itemId} onClick={()=>{
          if(range!==host.range) return;
          byId('opsRecordingTimelineRows').querySelectorAll('button').forEach(button=>{
            if(button.dataset.recordingItem===item.itemId)button.click();
          });
        }}>
        {record?.snapshotPath && id && <SceneThumbnail match={{
          channelId:range.channelId,eventChannel:range.channelId,eventId:id,updateTime:record.updateTime,
        }}/>}
        <span>{record ? eventLabel(record.eventType,en) : label('이벤트 녹화','Event recording')}
          {!item.playable && <small>{label('재생 불가','Unavailable')}</small>}
        </span>
        <span className="recording-event-stamp"><time>{localTime(item.startTimeMs)}</time>
          {item.utcRange?.mappingProvenance==='estimated' &&
            <small>{label('추정','Est.')} {uncertainty(item,en)}</small>}
        </span>
      </button>;})}
      {range && !clips.size && <p>{label('이 페이지에 이벤트 녹화가 없습니다.','No event recordings on this page.')}</p>}
    </>,byId('recordingEvents'))}
    {createPortal(<Transport movie={exact ?? byId('opsRecordingPlayer') as HTMLVideoElement} item={selection}/>,byId('recordingTransport'))}
  </>;
}
