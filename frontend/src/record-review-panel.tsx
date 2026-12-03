// 파일 용도: A 분석 기록의 사용자 확인, 실행과 저장 결과를 같은 패키지 안에서 표시한다.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { active, RecordReviewSession, type Claim, type Input, type Pack, type Result, type Selection } from './record-review';

export type ReviewSelection = Selection & { version: number; signal: AbortSignal; denied: () => void };
type Labels = Record<string, [string,string]>;
const relations: Labels = {
  'endpoint-right': ['끝 위치가 오른쪽', 'Ends farther right'],
  'endpoint-left': ['끝 위치가 왼쪽', 'Ends farther left'],
  'endpoint-same': ['두 시점의 위치가 같음', 'Same position at both endpoints'],
  'endpoint-different': ['두 시점의 위치가 다름', 'Different positions at the endpoints'],
  'all-same-position': ['전체 샘플의 위치가 같음', 'Same position across samples'],
  'visibility-at': ['한 프레임의 가시성', 'Visibility in one frame'],
  'all-visible': ['전체 샘플의 가시성', 'Visibility across samples'],
  'color-at': ['한 프레임의 색상 (색상 자료 없음)', 'Color in one frame (no color data)'],
  'all-color': ['전체 샘플의 색상 (색상 자료 없음)', 'Color across samples (no color data)'],
  'continuous-motion': ['연속 이동 (미지원)', 'Continuous motion (unsupported)'],
};
// 선택 상자의 한 줄에는 짧은 이름을 쓰고 전체 의미와 제한은 바로 아래에 표시한다.
const choices: Labels = {
  'endpoint-right': ['오른쪽','Ends right'], 'endpoint-left': ['왼쪽','Ends left'],
  'endpoint-same': ['양 끝 위치 같음','Endpoints match'], 'endpoint-different': ['양 끝 위치 다름','Endpoints differ'],
  'all-same-position': ['모든 위치 같음','All positions match'],
  'visibility-at': ['한 장 가시성','Visibility (one)'], 'all-visible': ['전체 가시성','Visibility (all)'],
  'color-at': ['한 장 색상','Color (one)'], 'all-color': ['전체 색상','Color (all)'],
  'continuous-motion': ['연속 이동 미지원','Motion (unsupported)'],
};
const colors: Labels = {
  red: ['빨강','Red'], blue: ['파랑','Blue'], green: ['초록','Green'], yellow: ['노랑','Yellow'],
  black: ['검정','Black'], white: ['흰색','White'], gray: ['회색','Gray'],
};
const visible: Labels = { true: ['보임','Visible'], false: ['보이지 않음','Not visible'] };
const messages: Labels = {
  recovered: ['서버가 접수한 작업을 찾았습니다. 최근 실행에서 상태를 확인하세요.','Found newly accepted jobs. Check their status under My recent jobs.'],
  failed: ['검토에 실패했습니다.','Review failed.'],
  'review-forbidden': ['검토 권한을 확인하지 못했습니다.','Review access denied.'],
  loading: ['확인 중…','Loading…'], ready: ['관계와 프레임을 선택해 명세를 검토하세요.','Choose a relation and frames to review the specification.'],
  readonly: ['읽기 전용입니다. 저장된 결과와 근거를 확인할 수 있습니다.','Read-only access. Inspect saved results and evidence.'],
  edited: ['입력을 변경했습니다. 실행 전에 명세를 다시 확인하세요.','Inputs changed. Review the specification again before running.'],
  prepared: ['명세와 판단 범위를 읽고 확인하세요.','Read and confirm the specification and its limits.'],
  confirmed: ['명세를 확인했습니다. 이제 검토를 실행할 수 있습니다.','Specification confirmed. You can now run the review.'],
  submitting: ['검토를 요청하는 중…','Submitting review…'], queued: ['검토 대기 중…','Review queued…'],
  running: ['분석 기록을 검토하고 저장하는 중…','Reviewing and saving analysis records…'],
  cancelling: ['취소 결과를 확인하는 중…','Checking cancellation…'], cancelled: ['검토가 취소됐습니다.','Review cancelled.'],
  completed: ['A 기록 검토가 완료됐습니다. 저장 결과 목록에서 확인하세요.','A record review completed. See saved results.'],
  empty: ['저장된 결과가 없습니다.','No saved results.'],
  mismatch: ['선택과 응답을 대조하지 못했습니다. 패키지를 다시 여세요.','Could not verify the selection against the response. Reopen the package.'],
  'review-confirmation-expired': ['명세가 만료됐습니다. 다시 확인하세요.','Specification expired. Review it again.'],
  'review-confirmation-required': ['명세를 다시 확인하세요.','Confirm the specification again.'],
  'review-confirmation-changed': ['확인 대상이 변경됐습니다. 명세를 다시 확인하세요.','The specification changed. Review it again.'],
  'review-target-mismatch': ['대상이 변경됐습니다. 패키지를 다시 여세요.','Target changed. Reopen the package.'],
  'review-invalid-input': ['질문과 관계, 프레임 순서를 확인하세요.','Check the question, relation and frame order.'],
  'review-disabled': ['기록 검토 기능이 비활성입니다.','Record review is disabled.'],
  'review-package-unavailable': ['보존 근거가 없습니다. 저장 결과를 조회할 수 있습니다.','Preserved evidence is unavailable. You can still look up saved results.'],
  'review-evidence-invalid': ['근거 무결성 또는 저장 오류입니다.','Evidence integrity or storage error.'],
  'review-store-unavailable': ['검토 저장소를 읽을 수 없습니다.','Cannot read the review store.'],
  'review-write-failed': ['검토 결과 저장에 실패했습니다.','Failed to save the review.'],
  'review-capacity': ['검토 처리 용량이 부족합니다.','Review capacity exhausted.'],
  'review-busy': ['다른 요청을 처리 중입니다. 잠시 후 다시 시도하세요.','Review service busy. Try again shortly.'],
  'review-job-expired': ['작업 조회가 만료됐습니다. 저장 결과를 조회하세요.','Job expired. Check saved results.'],
  'review-job-unavailable': ['작업을 찾지 못했습니다. 저장 결과를 조회하세요.','Job unavailable. Check saved results.'],
  'review-record-unavailable': ['결과를 열 수 없습니다. 목록을 다시 조회하세요.','Result unavailable. Refresh saved results.'],
};
function label(labels: Labels, key: string, en: boolean) {
  return Object.hasOwn(labels,key) ? labels[key][en ? 1 : 0] : (en ? 'Unknown' : '미확인');
}
function status(code: string | undefined, en: boolean) {
  if (!code) return '';
  return Object.hasOwn(messages,code) ? label(messages,code,en) :
    (en ? 'Request failed. Check progress and saved results before retrying.' : '요청 처리에 실패했습니다. 재시도 전 진행 상태와 저장 결과를 조회하세요.');
}
const numbers = (frames: number[]) => frames.map(n => n + 1).join(', ');
const time = (ms: number, en: boolean) => new Date(ms).toLocaleString(en ? 'en' : 'ko');
const options = (labels: Labels, en: boolean) => Object.keys(labels).map(key =>
  <option value={key} key={key}>{label(labels,key,en)}</option>);

function Scope({ claim, en }: { claim: Claim; en: boolean }) {
  return <p>{en ? 'Frames' : '프레임'} {numbers(claim.frames)} · PTS {claim.ptsNs.join(' → ')} ns
    {claim.relation.includes('color') && ' · ' + label(colors,claim.requiredColor,en)}
    {claim.relation.includes('visib') && ' · ' + label(visible,String(claim.requiredVisible),en)}</p>;
}

const gaps: Labels = {
  identity: ['대상 연결','Track association'], position: ['위치','Position'], color: ['색상','Color'],
  visibility: ['가시성','Visibility'], 'ordered-time': ['시간 순서','Time order'],
};
const verdicts: Labels = {
  supported: ['지지','Supported'], contradicted: ['반증','Contradicted'],
  insufficient: ['근거 부족','Insufficient evidence'], unsupported: ['미지원','Unsupported'],
};
const guidance: Labels = {
  available: ['다음 자료가 필요합니다.','Additional material requested.'],
  'not-needed': ['현재 판정에는 요청할 자료가 없습니다.','No additional material requested.'],
  'unavailable-limit': ['자료 요청의 표현 한도를 넘었습니다. 전체 판정과 부족 근거를 확인하세요.','Guidance exceeds the display limit. See all decisions and gaps above.'],
  'unavailable-unsupported': ['미지원 관계입니다. 추가 자료만으로 지원이 보장되지 않습니다.','Unsupported relation. Additional material cannot guarantee support.'],
};
function Materials({ data, en }: { data: Result['materialRequests']; en: boolean }) {
  const requests = new Map([
    ['identity','Records linking samples by analysis namespace, track and episode. This association cannot establish physical identity.'],
    ['position','Position in original image coordinates.'], ['color','Independent evidence of target color.'],
    ['visibility','Observations showing whether the target was visible.'],
    ['ordered-time','Timestamps or frame mappings establishing capture order.'],
  ]);
  return <section id="opsAReviewMaterials">
    <h5>{en ? 'Additional material requested by server rules' : '추가로 필요한 자료 — 서버 규칙'}</h5>
    <p>{label(guidance,data.status,en)}</p>
    {data.items.map((item,i) => <div key={i}>
      <p>{en ? <>
        {item.frames.map(f => 'Frame ' + (f.index + 1) + ' (media PTS ' + f.ptsNs + ' ns)').join(', ')} · {
          item.kind === 'ordered-time' && item.timeState === 'single-sample'
            ? 'Position at a second time and evidence of capture order.' : requests.get(item.kind)}
      </> : item.text}</p>
      <small>{en ? 'A analysis record' : 'A 분석 기록'} · {item.targetId} · {item.gapRefs.map(g =>
        g.claimId + (en ? ' / gap ' : ' / 부족 근거 ') + (g.gapIndex + 1)).join(', ')}</small>
    </div>)}
    {!!data.unsupportedClaims.length && <p>{en ? 'Unsupported specifications' : '미지원 명세'} · {data.unsupportedClaims.join(', ')}</p>}
    <p>{en ? 'Generated on read for reference only. Upload, reanalysis and saved result updates are separate operations.'
      : '조회 시 구성한 안내입니다. 자료 업로드, 재분석, 저장 결과 갱신을 수행하지 않습니다.'} · {data.rendererVersion}</p>
  </section>;
}

function Saved({ result: r, en, pack, reveal }: {
  result: Result; en: boolean; pack?: Pack; reveal: (index: number) => void;
}) {
  const available = r.evidenceAvailability === 'available' && !!pack;
  const availability = available ? (en ? 'Available' : '열람 가능') :
    r.evidenceAvailability === 'error' ? (en ? 'Integrity or storage error' : '무결성 또는 저장 오류') :
      (en ? 'Unavailable' : '자료 없음 (unavailable)');
  return <>
    <h5>{en ? 'Saved A record review' : '저장된 A 기록 검토 결과'}</h5>
    <p>{r.question}</p>
    <p>{r.id}</p>
    <p>{r.targetLabel} · {r.analysisNamespace} · {en ? 'Engine episodes' : '엔진 구간'} {r.engineEpisodes.join(', ') || '—'}</p>
    <p>{en ? 'Confirmed by' : '확인자'} {r.confirmedBy} · {time(r.confirmedAtMs,en)}</p>
    <p>{en ? 'Evidence access' : '현재 근거 열람'} · {availability}</p>
    <p>{en ? 'Legacy display' : '구형 표시'} · {r.projectionStatus} · {en ? 'Model questions not generated. Model quality unevaluated.' : '모델 질문: 미생성 · 모델 품질: 미평가'}</p>
    {r.claims.map((c,i) => {
      const decision = r.decisions[i];
      return <section key={c.id}>
        <h5>{c.id} · {label(relations,c.relation,en)} — {label(verdicts,decision.verdict,en)}</h5>
        <p>{en ? 'Scope · Relationships in the analysis record' : '판정 범위 · 분석 기록상의 관계'}</p>
        <Scope claim={c} en={en} />
        {!!decision.gaps.length && <h6>{en ? 'Evidence gaps' : '구조화 부족 근거'}</h6>}
        {decision.gaps.map((g,n) => <p key={n}>{n+1}. {label(gaps,g.kind,en)} · {en ? 'Frames' : '프레임'} {numbers(g.frames)}</p>)}
        <div className="review-actions">{decision.evidenceFrames.map(index =>
          <button key={index} type="button" className="button-secondary" disabled={!available || !pack?.frames[index]?.imageUrl}
            onClick={() => reveal(index)}>{en ? 'Evidence frame' : '근거 프레임'} {index + 1}</button>)}</div>
      </section>;
    })}
    <Materials data={r.materialRequests} en={en} />
  </>;
}

function Frames({ session, pack, en }: { session: RecordReviewSession; pack: Pack; en: boolean }) {
  const [urls,setUrls] = useState<Record<number,string>>({});
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    const urls: string[] = [];
    setUrls({});
    async function load() {
      for (const f of pack.frames) {
        let url = '';
        try {
          const blob = await session.image(f.index);
          if (!live) return;
          url = URL.createObjectURL(blob);
          urls.push(url);
        } catch { if (!live) return; }
        setUrls(old => ({ ...old, [f.index]: url }));
      }
    }
    void load();
    return () => { live = false; urls.forEach(url => URL.revokeObjectURL(url)); };
  },[session,pack,retry]);
  return <>
    {pack.frames.map(f => {
      const name = (en ? 'Evidence frame ' : '근거 프레임 ') + (f.index + 1);
      return <figure key={f.index} id={'opsAFrame' + f.index} tabIndex={-1}>
        <figcaption>{name} · PTS {f.ptsNs} ns</figcaption>
        {urls[f.index] ? <img alt={name} src={urls[f.index]} onError={() => setUrls(old => ({ ...old, [f.index]: '' }))} /> :
          <p role="status">{urls[f.index] === undefined ? status('loading',en) : (en ? 'Could not display this frame.' : '프레임을 열 수 없습니다.')}</p>}
      </figure>;
    })}
    <button type="button" className="button-secondary" onClick={() => setRetry(n => n+1)}>{en ? 'Reload frames' : '프레임 다시 읽기'}</button>
  </>;
}

function Editor({ session, pack, en }: { session: RecordReviewSession; pack: Pack; en: boolean }) {
  const { draft, confirmed, busy, job, status: stage } = session.state;
  const [question,setQuestion] = useState('');
  const [claim,setClaim] = useState<Input>({ relation: 'endpoint-right', requiredColor: 'red', requiredVisible: true,
    frames: pack.frames.filter(f => f.index === 0 || f.index === pack.frames.length-1).map(f => f.index) });
  const bytes = new TextEncoder().encode(question).length;
  const single = claim.relation.endsWith('-at');
  const max = single ? 1 : claim.relation.startsWith('endpoint-') ? 2 : 8;
  const locked = active(job) || stage === 'submitting';
  const singleLine = !/[\u0000-\u001f\u007f]/.test(question);
  const valid = question.trim() && singleLine && bytes <= 512 && claim.frames.length > 0 && claim.frames.length <= max;
  function edit(change: Partial<Input>) {
    session.edit();
    setClaim({ ...claim,...change });
  }
  const observations: Labels = { matched: ['관측 연결됨','Matched observation'], missing: ['관측 없음','No observation'], unverified: ['연결 미확인','Unverified association'] };
  return <>
    <label>{en ? 'Question as written (kept verbatim)' : '원래 질문 (자동 해석 없이 보관)'}
      <textarea id="opsAReviewQuestion" rows={2} value={question} disabled={locked} aria-describedby="opsAReviewBytes"
        onChange={e => { session.edit(); setQuestion(e.target.value); }} /></label>
    <small id="opsAReviewBytes">{bytes} / 512 {en ? 'bytes · Use one line' : '바이트 · 한 줄로 입력하세요'}</small>
    <div className="review-options">
      <label>{en ? 'Relation' : '검토 관계'}<select id="opsAReviewRelation" aria-describedby="opsAReviewRelationText" disabled={locked} value={claim.relation}
        onChange={e => edit({ relation: e.target.value, frames: e.target.value.endsWith('-at') ? [claim.frames[0] ?? 0] : claim.frames })}>
        {options(choices,en)}</select>
        <small id="opsAReviewRelationText">{label(relations,claim.relation,en)}</small>
      </label>
      {claim.relation.includes('color') && <label>{en ? 'Required color' : '요구 색상'}
        <select id="opsAReviewColor" disabled={locked} value={claim.requiredColor} onChange={e => edit({ requiredColor: e.target.value })}>{options(colors,en)}</select></label>}
      {claim.relation.includes('visib') && <label>{en ? 'Required visibility' : '요구 가시성'}
        <select id="opsAReviewVisible" disabled={locked} value={String(claim.requiredVisible)} onChange={e => edit({ requiredVisible: e.target.value === 'true' })}>{options(visible,en)}</select></label>}
    </div>
    <fieldset disabled={locked}>
      <legend>{en ? 'Frames in sample order' : '샘플 순서로 적용할 프레임'} · {claim.frames.length} / {max}</legend>
      <small>{en ? 'PTS measures media time. A missing observation leaves presence unknown.' : 'PTS는 미디어 시점입니다. 관측이 없으면 대상 존재 여부는 미확인입니다.'}</small>
      {pack.frames.map(f => <label key={f.index}>
        <input type="checkbox" value={f.index} checked={claim.frames.includes(f.index)} onChange={e => {
          const checked = e.target.checked;
          const frames = single && checked ? [f.index] : pack.frames.map(frame => frame.index)
            .filter(n => n === f.index ? checked : claim.frames.includes(n));
          edit({ frames });
        }} />
        {f.index+1} · PTS {f.ptsNs} ns · {label(observations,f.observationState,en)}
      </label>)}
    </fieldset>
    <button type="button" id="opsAReviewPrepare" disabled={!pack.canExecute || !valid || busy || locked || !session.canStart}
      onClick={() => session.prepare(question,claim)}>{en ? 'Review specification' : '명세 검토'}</button>
    <div id="opsAReviewConfirmation">{draft && <>
      <h5>{en ? 'Specification to confirm' : '확인할 명세'}</h5>
      <p>{draft.question}</p><p>{draft.targetLabel} · {draft.analysisNamespace} · {en ? 'Engine episodes' : '엔진 구간'} {draft.engineEpisodes.join(', ') || '—'}</p>
      <strong>{label(relations,draft.claims[0].relation,en)}</strong><Scope claim={draft.claims[0]} en={en} />
      <p>{en ? 'This compares analysis records only. Physical identity, visual facts, continuous motion and hidden paths remain unverified.' : draft.limitation}</p>
      <p>{en ? 'Expires' : '만료'} · {time(draft.expiresAtMs,en)}</p>
    </>}</div>
    <div className="review-actions">
      <button type="button" className="button-secondary" id="opsAReviewConfirm" disabled={!draft || confirmed || busy || !session.canStart}
        onClick={() => session.confirm()}>{en ? 'Confirm specification and limits' : '이 명세와 제한을 확인'}</button>
      <button type="button" id="opsAReviewExecute" disabled={!confirmed || busy || locked || !session.canStart}
        onClick={() => session.execute()}>{en ? 'Run confirmed review' : '확인한 A 기록 검토 실행'}</button>
    </div>
  </>;
}

export function RecordReview({ selection, en }: { selection: ReviewSelection; en: boolean }) {
  const [state,setState] = useState<RecordReviewSession['state']>();
  const [session] = useState(() => new RecordReviewSession(selection,setState,selection.denied));
  const { pack, missing, rows, selected, result, listStatus, resultStatus, status: stage, job, jobs, busy } = state ?? session.state;
  const frames = useRef<HTMLDetailsElement>(null);
  const [opened,setOpened] = useState(false);
  useLayoutEffect(() => {
    if (selection.signal.aborted) return;
    const stop = () => session.dispose();
    selection.signal.addEventListener('abort',stop);
    void session.start();
    return () => { selection.signal.removeEventListener('abort',stop); stop(); };
  },[selection,session]);
  function reveal(index: number) {
    if (frames.current) frames.current.open = true;
    setOpened(true);
    requestAnimationFrame(() => {
      if (selection.signal.aborted) return;
      const frame = document.getElementById('opsAFrame' + index);
      frame?.focus();
      frame?.scrollIntoView({ block: 'center' });
    });
  }
  return <section id="opsAReviewPanel" aria-label={en ? 'A record review' : 'A 기록 검토'} data-i18n-skip="">
    <h4>{en ? 'Camera' : '카메라'} {selection.channel} · {pack?.targetLabel ?? selection.target}</h4>
    <p>{en ? 'Package' : '패키지'} · {selection.id}</p>
    {selection.expected && <p>{en ? 'Selected search result' : '보존 요청한 검색 결과'} · {selection.expected.hit}
      {selection.expected.segment && ' · ' + (en ? 'Original segment ' : '원본 구간 ') + selection.expected.segment}</p>}
    {pack && <>
      <dl id="opsAReviewTarget">
        <dt>{en ? 'Analysis target' : '패키지의 분석 대상'}</dt><dd>{pack.targetLabel}</dd>
        <dt>{en ? 'Analysis namespace' : '분석 이름공간'}</dt><dd>{pack.analysisNamespace}</dd>
      </dl>
      <p>{en ? 'Compare recorded observations for this track. Choose the relation explicitly. The question is stored as context.'
        : '선택한 트랙의 분석 기록을 비교합니다. 질문은 원문으로 저장하며 비교할 관계는 직접 지정합니다.'}</p>
      {!!pack.frames.length && <details ref={frames} onToggle={e => { if (e.currentTarget.open) setOpened(true); }}>
        <summary>{en ? 'Inspect preserved frames' : '보존 근거 프레임 열람'} ({pack.frames.length})</summary>
        {opened && <Frames pack={pack} session={session} en={en} />}
      </details>}
      <Editor session={session} pack={pack} en={en} />
    </>}
    <p id="opsAReviewStatus" role="status">{status(stage,en)}</p>
    {(pack || missing) && <>
      <h4>{en ? 'My recent jobs' : '내 최근 실행'}</h4>
      <p>{en ? 'Jobs continue after leaving this page. Reopen the package to check jobs retained by the server.'
        : '화면을 떠나도 접수된 작업은 계속됩니다. 패키지를 다시 열면 서버가 보관 중인 작업을 확인할 수 있습니다.'}</p>
      <div className="review-actions">
      <button type="button" className="button-secondary" id="opsAReviewRefresh" onClick={() => session.refresh()}>
        {en ? 'Refresh progress and results' : '진행 상태와 결과 조회'}</button>
      <button type="button" className="button-secondary" id="opsAReviewCancel" disabled={!active(job) || !job?.canCancel || busy}
        onClick={() => session.cancel()}>{en ? 'Cancel selected job' : '선택한 실행 취소'}</button>
      </div>
      <ul id="opsAReviewJobs">{jobs.map(item => <li key={item.id}>
        <span>{item.id} · {status(item.state,en)} {item.state === 'failed' && item.error && status(item.error,en)}</span>
        {active(item) && <button type="button" className="button-secondary" data-job-id={item.id}
          disabled={busy} aria-pressed={item.id === job?.id} onClick={() => session.watch(item.id)}>
          {item.id === job?.id ? (en ? 'Selected job' : '선택된 작업') : (en ? 'Track this job' : '이 작업 선택')}</button>}
        {item.state === 'completed' && <button type="button" className="button-secondary" data-job-id={item.id}
          onClick={() => session.watch(item.id)}>{en ? 'Open result' : '결과 열기'}</button>}
      </li>)}</ul>
      <h4>{en ? 'Saved reviews' : '저장된 검토 결과'}</h4>
      <p role="status">{status(listStatus,en)}</p>
      <div id="opsAReviewRows">{rows.map(row => <button key={row.id} type="button" className="button-secondary"
        aria-pressed={selected === row.id} data-review-id={row.id} onClick={() => session.show(row.id)}>
        {time(row.createdAtMs,en)} · {row.question} · {row.id.slice(3,15)}</button>)}</div>
      <p role="status">{status(resultStatus,en)}</p>
      <div id="opsAReviewResult">{result && <Saved key={result.id} result={result} pack={pack} en={en} reveal={reveal} />}</div>
    </>}
  </section>;
}
