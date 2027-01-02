// 파일 용도: 기존 Rule 저장 계약과 영상 좌표 편집기를 운영자의 단계별 작업에 연결한다.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import { videoFrame } from './rule-frame';
import './rules.css';

const messages = {
  idle: ['', ''],
  saving: ['설정을 저장하고 있습니다.', 'Saving settings…'],
  linking: ['설정 저장 완료. 채널 연결을 확인하고 있습니다.', 'Settings saved. Checking the channel link…'],
  checking: ['저장된 내용을 다시 읽고 있습니다.', 'Reading back the saved settings…'],
  retry: ['저장과 연결 상태를 다시 확인하세요. 확인된 단계는 반복하지 않습니다.', 'Check the saved settings and channel link again. Confirmed steps will be skipped.'],
  complete: ['저장 결과를 확인했습니다.', 'Saved settings verified.'],
  error: ['입력과 저장 상태를 확인하세요.', 'Check the form and the saved settings.'],
};
type Stage = keyof typeof messages;

function explanation(detail: string, en: boolean) {
  if (!en) return detail;
  const translations: Record<string, string> = {
    '분석 FPS는 1 이상이어야 합니다.': 'Enter an analysis frame rate of at least 1.',
    '목록이 변경됐습니다. 다시 열어 확인하세요.': 'The list changed. Reopen the item before saving.',
    '채널 연결 대상이 변경됐습니다.': 'The channel target changed. Close the editor and check the channel.',
    '저장된 설정이 달라 연결을 중단했습니다. 닫고 다시 확인하세요.': 'The saved settings changed. Close the editor and review them before linking.',
    '저장이 반영되지 않았습니다. 입력을 확인하고 다시 저장하세요.': 'No change was saved. Check the form and save again.',
    '채널 연결을 다시 확인하세요.': 'The channel link could not be verified.',
  };
  return translations[detail] || (/[가-힣]/.test(detail) ? 'Review the validation and connection status before continuing.' : detail);
}

function Progress({ host }: { host: HTMLElement }) {
  const en = useEnglish();
  const read = () => ({ stage: (host.dataset.stage || 'idle') as Stage, detail: host.dataset.message });
  const [{ stage, detail }, setStage] = useState(read);
  useEffect(() => {
    const sync = () => setStage(read());
    host.addEventListener('rule-progress', sync);
    sync();
    return () => host.removeEventListener('rule-progress', sync);
  }, [host]);
  if (stage === 'idle') return <div data-rule-save-progress="" data-state="idle" hidden />;
  return <div data-rule-save-progress="" data-state={stage}>
    <span role="status">{messages[stage][en ? 1 : 0]}</span>
    {detail && <span role="alert">{explanation(detail, en)}</span>}
    {stage === 'retry' && <button type="button" className="button-primary" data-rule-retry=""
      onClick={() => host.dispatchEvent(new Event('rule-retry'))}>
      {en ? 'Check and retry' : '재조회 후 재시도'}
    </button>}
  </div>;
}

type Point = { x: number; y: number };

function Coordinates({ input }: { input: HTMLTextAreaElement }) {
  const en = useEnglish();
  const [points, setPoints] = useState<Point[]>([]);
  const [editable, setEditable] = useState(false);
  useEffect(() => {
    const sync = () => {
      setPoints(JSON.parse(input.dataset.points || '[]'));
      setEditable(!input.disabled);
    };
    const observer = new MutationObserver(sync);
    observer.observe(input, { attributes: true, attributeFilter: ['data-points', 'disabled'] });
    sync();
    return () => observer.disconnect();
  }, [input]);
  if (!points.length) return null;
  return <details className="rule-coordinates">
    <summary>{en ? 'Edit points by percentage' : '비율로 좌표 편집'} ({points.length})</summary>
    <p>{en ? 'Measured from the top left of the video. Use the arrow keys for fine adjustments.' :
      '영상 왼쪽 위가 기준입니다. 방향키로 미세 조정할 수 있습니다.'}</p>
    {points.map((point, index) => <div key={index}>
      <strong>{index + 1}</strong>
      {(['x', 'y'] as const).map(axis => <label key={axis}>
        {axis.toUpperCase()} · {Number((point[axis] * 100).toFixed(2))}%
        <input type="range" min="0" max="100" step="1" disabled={!editable}
          aria-label={String(index + 1) + ' ' + axis.toUpperCase() + ' (%)'} value={point[axis] * 100}
          onChange={event => input.dispatchEvent(new CustomEvent('rule-point', {
            detail: { index, axis, value: event.currentTarget.valueAsNumber / 100 },
          }))} />
      </label>)}
    </div>)}
  </details>;
}

import { ruleWorkspace } from './rule-workspace';

export function mountRules() {
  const host = document.getElementById('opsRuleSaveProgress');
  const coordinates = document.getElementById('opsRuleCoordinates');
  const input = document.querySelector<HTMLTextAreaElement>('#opsVaRuleGeometryPointsInput');
  const video = document.querySelector<HTMLVideoElement>('#opsVaRulePreviewVideo');
  const overlay = document.querySelector<SVGSVGElement>('#opsVaRuleGeometryPreview');
  if (!host || !coordinates || !input || !video || !overlay) return;
  createRoot(host).render(<Progress host={host} />);
  createRoot(coordinates).render(<Coordinates input={input} />);
  const fit = () => {
    const box = videoFrame(video.clientWidth, video.clientHeight, video.videoWidth, video.videoHeight);
    for (const [key, value] of Object.entries(box)) overlay.style.setProperty(key, value + 'px');
  };
  new ResizeObserver(fit).observe(video);
  video.addEventListener('resize', fit);
  video.addEventListener('emptied', fit);
  fit();
  ruleWorkspace();
}
