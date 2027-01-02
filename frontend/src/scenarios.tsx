// 파일 용도: 서버 편집기가 만든 초안에서 실제 적용할 조건과 다음 작업을 표시한다.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import {eventLabel} from './event-names';
import './scenarios.css';

const fields = {
  minConfidence: ['최소 신뢰도', 'Minimum confidence'],
  candidateTimeMs: ['후보 시간', 'Candidate time'],
  dwellTimeMs: ['체류 시간', 'Dwell time'],
  minDwellTimeMs: ['최소 체류', 'Minimum dwell'],
  occupancyThreshold: ['점유 임계값', 'Occupancy threshold'],
  reEntryWindowMs: ['재진입 허용 시간', 'Re-entry window'],
  maxDelayAfterCrossingMs: ['통과 후 최대 지연', 'Maximum delay after crossing'],
  maxMovementRadius: ['이동 반경', 'Movement radius'],
  minTrajectoryPoints: ['최소 경로 점 수', 'Minimum trajectory points'],
  allowedDirection: ['허용 방향', 'Allowed direction'],
  cooldownMs: ['재알림 대기', 'Cooldown'],
};

type Draft = {
  analysis: {classes: string[]};
  event: {region: {type:string}};
  scenario: {type:string; presetId:string};
};
function targetLabel(value:string,en:boolean) {
  if(en)return value;
  return value==='person'?'사람':value==='vehicle'?'차량':value;
}

function Summary({ host }: {host: HTMLElement}) {
  const en = useEnglish();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const sync = () => {
      const raw = document.getElementById('opsScenarioBuilderDraft')?.textContent;
      setError(host.dataset.error || '');
      setDraft(raw ? JSON.parse(raw) : null);
    };
    host.addEventListener('scenario-change', sync);
    sync();
    return () => host.removeEventListener('scenario-change', sync);
  }, [host]);
  if (error) return <p data-scenario-error="" role="alert">{error === 'editing'
    ? (en ? 'Finish or close the open editor before applying a draft.' : '열려 있는 편집을 마치거나 닫은 뒤 초안을 적용하세요.')
    : (en ? 'Enter supported object classes separated by commas. Choose from ' : '지원하는 대상을 쉼표로 구분해 입력하세요. 선택 가능 항목은 ') + host.dataset.choices?.split(', ').map(v=>targetLabel(v,en)).join(', ')}</p>;
  if (!draft) return null;
  const type=draft.scenario.type;
  const presets:Record<string,[string,string]>={
    default:['기본','Default'],road:['도로','Road'],retail:['매장 통로','Store aisle'],park:['공원','Park'],
    indoor:['실내','Indoor'],lobby:['로비','Lobby'],platform:['승강장','Platform'],entrance:['출입구','Entrance'],
    doorway:['문 앞 정체','Doorway congestion'],parking:['주차장 가장자리','Parking edge'],
    elevator:['승강기 홀','Elevator hall'],custom:['직접 설정','Custom']
  };
  const preset=presets[draft.scenario.presetId]?.[en?1:0];
  const values: Record<string, unknown> = {...draft.event,...draft.scenario};
  return <section data-scenario-summary="" aria-label={en ? 'Draft settings' : '초안 설정'}>
    <strong>{eventLabel(type==='intrusion-after-line-crossing'?'linecrossingthenintrusion':type,en)} · {preset}</strong>
    <p>{draft.analysis.classes.map(v=>targetLabel(v,en)).join(', ')} · {draft.event.region.type === 'line'
      ? (en ? 'Line' : '선') : (en ? 'Zone' : '영역')}</p>
    <dl>{Object.entries(fields).map(([key, labels]) => {
      const value = values[key];
      if (typeof value !== 'number' && typeof value !== 'string') return null;
      return <div key={key}><dt>{labels[en ? 1 : 0]}</dt><dd>{key.endsWith('Ms') ? String(Number(value)/1000)+(en?' s':'초') :
        value==='forward'?(en?'Forward':'정방향'):value==='reverse'?(en?'Reverse':'역방향'):String(value)}</dd></div>;
    })}</dl>
  </section>;
}

export function mountScenarios() {
  const host = document.getElementById('opsScenarioSummary');
  if (host) createRoot(host).render(<Summary host={host} />);
}
