// 파일 용도: 검색과 이벤트에서 같은 보존 목록, 원본 출처와 현재 가용 상태를 표시한다.
import { useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import { RecordReview, type ReviewSelection } from './record-review-panel';
import './evidence.css';

type Label = [string, string];
type Source = { kind: string; id: string; state: string; assetIndex?: number | null };
type Detail = {
  id: string;
  manifest: {
    channelId: string; hitId: string; queryKind: string; status: string; createdAtMs: number;
    startNs: number | null; endNs: number | null; timeProvenance: string; uncertaintyNs: number | null;
    analysisNamespace: string; mediaEpochId: string; references: Source[]; frames: unknown[];
  };
  currentSources: Source[];
};
type Row = { id: string; label: Label; open: () => void };
type View = {
  status?: Label; createStatus?: Label; rows: Row[]; selected?: string; detail?: Detail; analysis?: ReviewSelection; writable?: boolean;
};
type Host = HTMLElement & {
  renderEvidence?: (view: View) => void;
  startEvidence?: () => void;
};

const kinds = new Map<string, Label>([
  ['recording', ['원본 녹화', 'Original recording']], ['clip', ['이벤트 영상', 'Event video']],
  ['frame', ['프레임', 'Frame']], ['event', ['이벤트', 'Event']], ['track', ['트랙', 'Track']],
  ['observation', ['관측', 'Observation']],
]);
const states = new Map<string, Label>([
  ['preserved', ['보존됨', 'Preserved']], ['referenced', ['참조', 'Referenced']],
  ['missing', ['자료 없음', 'Missing']], ['deleted', ['삭제됨', 'Deleted']],
  ['unsupported', ['추출 미지원', 'Extraction unsupported']], ['not-applicable', ['해당 없음', 'Not applicable']],
  ['catalogued-not-revalidated', ['목록에 있음 · 재생 미확인', 'Catalogued · playback unverified']],
]);
const timeBasis = new Map<string, Label>([
  ['source-capture', ['원본 시각', 'Source capture']], ['server-observed', ['서버 관측', 'Server observation']],
  ['estimated', ['추정 시각', 'Estimated']],
  ['visual-source-mapping', ['장면과 원본의 시간 대응', 'Scene-to-original time mapping']],
]);

function Provenance({ detail, en }: { detail: Detail; en: boolean }) {
  const { manifest: m } = detail;
  const i = en ? 1 : 0;
  const unknown = en ? 'Unknown' : '미확인';
  const time = (ns: number | null) => Number.isFinite(ns) ? new Date(Number(ns) / 1e6).toISOString() : unknown;
  // API가 숫자로 반환한 ns는 브라우저에서 반올림될 수 있다.
  const start = time(m.startNs), end = time(m.endNs);
  const range = start === end ? start : start + ' – ' + end;
  const complete = m.status === 'complete';
  const fields = [
    [en ? 'Package' : '패키지', detail.id],
    [en ? 'Search' : '검색', m.queryKind === 'visual' ? (en ? 'Scene' : '장면') : (en ? 'Metadata' : '구조화')],
    [en ? 'Result ID' : '결과 ID', m.hitId],
    [en ? 'Approx. UTC (ms)' : '대략적인 UTC 시각 (ms)', range],
    [en ? 'Time basis' : '시간 근거', timeBasis.get(m.timeProvenance)?.[i] ?? unknown],
    [en ? 'Uncertainty' : '시간 오차', m.uncertaintyNs == null ? unknown : (Number.isSafeInteger(m.uncertaintyNs) ? '' : '≈ ') + m.uncertaintyNs + ' ns'],
    [en ? 'Analysis namespace' : '분석 범위', m.analysisNamespace],
    [en ? 'Media epoch' : '미디어 구간 ID', m.mediaEpochId],
  ];
  return <section id="opsEvidenceProvenance">
    <h4>{m.channelId} · {complete ? (en ? 'Complete' : '보존 완료') : (en ? 'Partial' : '부분 보존')}</h4>
    <p>{new Date(m.createdAtMs).toLocaleString(en ? 'en' : 'ko')} · {en ? 'Frames' : '프레임'} {m.frames.length}</p>
    <dl>{fields.map(([key, value]) => value && <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    <div id="opsEvidenceSources">{[m.references, detail.currentSources].map((sources, index) =>
      <section key={index}><h5>{index ? (en ? 'Originals now' : '현재 원본 상태') : (en ? 'At preservation' : '보존 당시 출처')}</h5>
        <ul>{sources.map(ref => <li key={ref.kind + ':' + ref.id}>
          <strong>{kinds.get(ref.kind)?.[i] ?? unknown}</strong> · {states.get(ref.state)?.[i] ?? unknown}
          {ref.assetIndex != null && ' · ' + (en ? 'File ' : '파일 ') + (ref.assetIndex + 1)}
          <br />{ref.id}
        </li>)}</ul>
      </section>)}</div>
  </section>;
}

function Evidence({ host }: { host: Host }) {
  const en = useEnglish();
  const i = en ? 1 : 0;
  const [view, setView] = useState<View>({ rows: [] });
  useLayoutEffect(() => {
    host.renderEvidence = setView;
    host.startEvidence?.();
    return () => { delete host.renderEvidence; };
  }, [host]);
  useLayoutEffect(() => {
    document.querySelectorAll<HTMLElement & { translateLabel?: (english: boolean) => void }>(
      '[data-evidence-create], #opsEvidenceMedia figure, #opsEvidenceMedia [data-review-history]')
      .forEach(node => node.translateLabel?.(en));
  }, [host, en]);
  return <>
    <h3>{en ? 'Preserved evidence packages' : '보존한 증거 패키지'}</h3>
    <p>{en ? 'Choose Preserve evidence on a search result to keep representative frames and linked event video after the original rotates out. Partial packages identify missing material.'
      : '검색 결과에서 증거 보존을 누르면 대표 프레임과 연결된 이벤트 영상을 원본 순환 삭제 이후에도 보관합니다. 부분 보존된 패키지에서 빠진 자료를 확인할 수 있습니다.'}</p>
    {view.writable === false && <p>{en ? 'Read-only access. You can inspect existing packages.' : '읽기 전용입니다. 기존 패키지를 조회할 수 있습니다.'}</p>}
    <div className="evidence-tools">
      <label>{en ? 'Camera' : '카메라'}<select id="opsEvidenceChannel" aria-label={en ? 'Evidence camera' : '보존 증거 카메라'} /></label>
      <button type="button" className="button-secondary" id="opsEvidenceRefreshChannels">{en ? 'Refresh cameras' : '카메라 새로고침'}</button>
      <label>{en ? 'Review path' : '검토 경로'}<select id="opsEvidenceKind" defaultValue="v1">
        <option value="v1">{en ? 'Evidence and model history' : '기존 증거·모델 결과'}</option>
        <option value="A">{en ? 'A record review' : 'A 기록 검토'}</option>
      </select></label>
      <button type="button" id="opsEvidenceRefresh">{en ? 'List packages' : '보존 목록 조회'}</button>
      <button type="button" className="button-secondary" id="opsEvidenceNext">{en ? 'Next page' : '다음 목록'}</button>
    </div>
    <p id="opsEvidenceCreateStatus" role="status" tabIndex={-1}>{view.createStatus && <><strong>{en ? 'Last preservation request' : '최근 보존 요청'}</strong> · {view.createStatus[i]}</>}</p>
    <p id="opsEvidenceStatus" role="status" tabIndex={-1}>{view.status?.[i]}</p>
    <div className="evidence-browser">
      <div id="opsEvidenceRows" role="group" aria-label={en ? 'Preserved packages' : '보존 패키지 목록'}>
        {view.rows.map(row => <button key={row.id} type="button" className="button-secondary" data-package-id={row.id}
          aria-pressed={view.selected === row.id} onClick={row.open}>{row.label[i]} · {row.id.slice(3, 15)}</button>)}
      </div>
      <div id="opsEvidenceDetail" aria-label={en ? 'Evidence package details' : '증거 패키지 상세'} role="region">
        {view.detail && <Provenance detail={view.detail} en={en} />}
        {view.analysis && <RecordReview key={view.analysis.version} selection={view.analysis} en={en} />}
        <div id="opsEvidenceMedia" />
      </div>
    </div>
  </>;
}

export function mountEvidence() {
  const host = document.getElementById('opsEvidenceWorkspace');
  if (!host || !['/ops/search', '/ops/events'].includes(location.pathname)) return;
  const root = createRoot(host);
  root.render(<Evidence host={host} />);
  window.addEventListener('events-access-ended', () => root.unmount(), { once: true });
}
