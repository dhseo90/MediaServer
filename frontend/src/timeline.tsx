// 파일 용도: 조회한 구간과 공백을 그리며, 선택 시각을 서버가 검증한 원본에서만 연다.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import { attachVideo } from './search-playback';
import { locate, parseUtc, spans, type Located } from './timeline-time';
import { RecordingControls, type RecordingHost } from './recording-controls';
import './timeline.css';


const messages = new Map<string,[string,string]>([
  ['loading',['원본과 프레임을 확인하고 있습니다.','Checking the original and its frame.']],
  ['exact',['검증한 원본 위치로 이동했습니다.','Moved to the verified position in the original.']],
  ['timeline-gap',['이 시각에 대응하는 원본이 없습니다.','No original covers this time.']],
  ['timeline-ambiguous',['여러 구간이 겹쳐 원본을 고를 수 없습니다.','Overlapping intervals prevent a unique match.']],
  ['timeline-unknown',['시각이나 구간 대응을 알 수 없습니다.','The time mapping is incomplete.']],
  ['timeline-inexact',['원본 시간 단위로 정확히 나타낼 수 없습니다.','The source time base cannot represent this instant.']],
  ['timeline-uncertain',['시각 오차 범위가 한 프레임 안에 들지 않습니다.','The uncertainty interval does not fit in one frame.']],
  ['timeline-frame-unavailable',['파일에서 해당 프레임을 확인할 수 없습니다.','The file has no verified frame for this time.']],
  ['timeline-source-changed',['원본이 바뀌었습니다. 구간을 다시 조회하세요.','The original changed. Reload the intervals.']],
  ['forbidden',['이 채널의 재생 권한을 확인하세요.','Check playback access for this channel.']],
  ['failed',['위치를 확인하지 못했습니다. 파일 상태와 권한을 확인하고 다시 조회하세요.','Position unavailable. Check the file and access, then reload.']],
]);
const iso = (ms:number) => new Date(ms).toISOString();

function Timeline({host}:{host:RecordingHost}) {
  const en = useEnglish();
  const label = (ko:string,english:string) => en ? english : ko;
  const [range,setRange] = useState(host.range);
  const [time,setTime] = useState(host.range ? iso(host.range.start) : '');
  const [phase,setPhase] = useState('');
  const [located,setLocated] = useState<Located|null>(null);
  const owner = useRef<AbortController|null>(null);
  const video = useRef<HTMLVideoElement>(null);
  function stop() {
    owner.current?.abort();
    owner.current = null;
    setLocated(null);
    setPhase('');
  }
  useEffect(() => {
    const refresh = () => { stop(); setRange(host.range); setTime(host.range ? iso(host.range.start) : ''); };
    host.addEventListener('timeline-range',refresh);
    host.addEventListener('timeline-file',stop);
    window.addEventListener('pagehide',stop);
    refresh();
    return () => {
      host.removeEventListener('timeline-range',refresh);
      host.removeEventListener('timeline-file',stop);
      window.removeEventListener('pagehide',stop);
      owner.current?.abort();
    };
  },[host]);
  useLayoutEffect(() => {
    const signal = owner.current?.signal;
    if (!located || !video.current || !signal || signal.aborted) return;
    const release = attachVideo(video.current,located.target,next => {
      if (signal.aborted) return;
      setPhase(next);
      if (next === 'failed') setLocated(null);
    });
    signal.addEventListener('abort',release,{once:true});
    return () => { signal.removeEventListener('abort',release); if (!signal.aborted) release(); };
  },[located]);
  const controls=<RecordingControls host={host} range={range} exact={phase==='exact'?video.current:null}/>;
  if (!range) return controls;
  const ns = parseUtc(time,range);
  const cursor = ns ? 100*(Number(BigInt(ns)/1000000n)-range.start)/(range.end-range.start) : null;
  const update = (value:string) => {stop(); setTime(value);};
  const instant=ns ? Number(BigInt(ns)/1000000n) : range.start;
  const clamp=(ms:number)=>Math.max(range.start,Math.min(range.end-1,ms));
  async function seek(ns:string|null) {
    if (!range || range !== host.range || !ns) return;
    stop();
    host.dispatchEvent(new Event('timeline-original'));
    const controller = new AbortController();
    owner.current = controller;
    setPhase('loading');
    try {
      const params = new URLSearchParams({channelId:range.channelId,utcNs:ns});
      const response = await fetch('/ops/api/recordings/timeline/seek?'+params,{signal:controller.signal,cache:'no-store',redirect:'error'});
      if (!response.ok) throw Error([401,403].includes(response.status) ? 'forbidden' : 'failed');
      const result = locate(range.channelId,ns,await response.json());
      if (controller.signal.aborted) return;
      if (typeof result === 'string') setPhase(result);
      else setLocated(result);
    } catch (error) {
      if (!controller.signal.aborted) setPhase(error instanceof Error && error.message === 'forbidden' ? 'forbidden' : 'failed');
    }
  }
  return <>{controls}<section className="recording-clock">
    <h4>{label('시각으로 원본 찾기','Find the original by time')}</h4>
    <div className="recording-axis">{[0,1,2,3,4].map(step=>{
      const ms=range.start+(range.end-range.start)*step/4;
      return <time key={step} dateTime={iso(ms)} title={iso(ms)}>{new Date(ms).toLocaleTimeString('en-GB',{hour12:false})}</time>;
    })}</div>
    {(['continuous','event'] as const).map(kind => <div className="recording-track" key={kind}>
      <strong>{kind === 'event' ? label('이벤트','Events') : label('원본','Originals')}</strong>
      <div className={'recording-band '+kind} role="slider" tabIndex={0}
        aria-label={kind==='event'?label('이벤트 시각','Event time'):label('원본 시각','Original time')}
        aria-valuemin={0} aria-valuemax={range.end-range.start-1} aria-valuenow={instant-range.start}
        aria-valuetext={new Date(instant).toLocaleString(en?'en-GB':'ko-KR',{fractionalSecondDigits:3,
          hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})}
        aria-describedby="recording-band-keys" onKeyDown={event=>{
          const step=event.shiftKey?1:1000;
          const positions:Record<string,number>={ArrowLeft:instant-step,ArrowRight:instant+step,
            ArrowDown:instant-step,ArrowUp:instant+step,Home:range.start,End:range.end-1};
          if (event.key==='Enter' || event.key===' ') {
            event.preventDefault();
            if(!event.repeat)void seek(ns);
          } else if (Object.hasOwn(positions,event.key)) {
            event.preventDefault();
            update(iso(clamp(positions[event.key])));
          }
        }} onClick={event=>{
          const rect=event.currentTarget.getBoundingClientRect();
          const fraction=(event.clientX-rect.left)/rect.width;
          const value=iso(clamp(range.start+Math.floor(fraction*(range.end-range.start))));
          setTime(value);
          void seek(parseUtc(value,range));
        }}>
        {spans(range,kind).map((part,i) => <i key={i} className={part.available ? '' : 'uncertain'}
          style={{left:part.left+'%',width:part.width+'%'}} />)}
        {cursor !== null && <b style={{left:cursor+'%'}} />}
      </div>
    </div>)}
    <div className="recording-key">
      <span><i/>{label('상시 녹화','Continuous')}</span>
      <span><i className="event"/>{label('이벤트','Event')}</span>
      <span><i className="uncertain"/>{label('재생 불가 또는 요청 구간','Unavailable or requested')}</span>
    </div>
    <p id="recording-band-keys">{label('방향키로 1초, Shift와 방향키로 1밀리초 이동 후 Enter로 확인',
      'Use arrows for seconds or Shift and arrows for milliseconds, then Enter to check.')}</p>
    <details id="recordingPrecision">
      <summary>{label('정확한 시각으로 이동','Go to exact time')} · UTC</summary>
      {(range.total > range.items.length || range.unplaced > 0) && <p>{label('다른 페이지 또는 시간 미확인 자료가 있어 빈 곳에도 녹화가 있을 수 있습니다.',
        'Other pages or undated files may contain recordings in blank areas.')}</p>}
      <form onSubmit={e=>{e.preventDefault(); void seek(ns);}}>
        <label>{label('선택 시각','Selected time')} · UTC
          <input id="opsRecordingUtc" value={time} onChange={e=>update(e.target.value)} spellCheck={false}
            aria-invalid={!ns} aria-describedby="recording-clock-help" />
        </label>
        <button id="opsRecordingSeek" className="button-primary" disabled={!ns || phase === 'loading'}>{label('원본 위치 확인','Find frame')}</button>
      </form>
      <p id="recording-clock-help">{ns ? label('원본 프레임만 확인합니다. 목록에서는 파일 처음부터 재생합니다.',
        'Only verified original frames open here. Listed files play from the start.') :
        label('조회 범위 안의 UTC를 입력하세요. 종료 시각은 제외합니다.','Enter UTC within the query range, excluding the end.')+' YYYY-MM-DDTHH:mm:ss.sssZ'}</p>
    </details>
    <div className="recording-result">
      {phase && <button type="button" className="button-secondary" onClick={stop}>{label('닫기','Close')}</button>}
      <p role="status" data-timeline-phase={phase}>{phase && (messages.get(phase) || messages.get('failed')!)[en?1:0]}</p>
    </div>
    {located && <>
      <p>{located.provenance === 'source-capture' ? label('원본 촬영 시각','Source capture time') :
        located.provenance === 'estimated' ? label('추정 시각','Estimated time') : label('서버 관측 시각','Server observation time')}
        {' ± '+located.uncertainty+' ns · '+label('파일 위치','File position')+' '+located.target.seconds?.toFixed(6)+' s'}</p>
      <video ref={video} controls={phase==='exact'} preload="auto" playsInline aria-label={label('시각으로 찾은 원본','Original at selected time')} />
    </>}
  </section></>;
}

export function mountTimeline() {
  const host = document.getElementById('opsRecordingClock');
  if (!host || location.pathname!=='/ops/recordings') return;
  const root=createRoot(host);
  // 접근 종료 시 본문과 포털 대상이 함께 제거되기 전에 재생과 상태 갱신을 끝낸다.
  window.addEventListener('events-access-ended',()=>root.unmount(),{once:true});
  root.render(<Timeline host={host}/>);
}
