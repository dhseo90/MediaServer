// 파일 용도: Ops 보조 설정의 조건, 요청 수명, 쓰기 후 재조회와 복구를 관리한다.
import { useLayoutEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { connectVlm, choiceText, type VlmHost } from './vlm-settings';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import './integrations.css';

type Action = 'save' | 'delete' | 'preview' | 'fixture';
type Outcome = boolean | 'empty' | { id: string; removed?: boolean; selectedOptionId?: string };
type Host = VlmHost & {
  load: (signal: AbortSignal, expected: Outcome) => Promise<void>;
  clear: () => void;
  write: (action: Action, id: string, signal: AbortSignal) => Promise<Outcome>;
  resetSelection?: () => void;
  filter?: () => void;
  reload?: () => void;
  preview?: () => Promise<void>;
};
type Choice = { id: string; initial: string; options: string[] };
const labels: Record<string, [string, string]> = {
  opsVlmHardwareClass: ['장비 사양', 'Hardware class'],
  opsVlmRuntimeReadiness: ['실행 환경', 'Local setup'],
  opsVlmPrivacyMode: ['개인정보 보호', 'Privacy mode'],
  opsVlmCloudOptIn: ['클라우드 사용 동의', 'Cloud opt-in'],
};
const messages = {
  loading: ['설정을 조회하고 있습니다.', 'Loading settings.'],
  ready: ['설정을 확인했습니다.', 'Settings loaded.'],
  saving: ['요청을 처리하고 있습니다.', 'Processing request.'],
  failed: ['조회에 실패했습니다. 새로고침으로 다시 시도하세요.', 'Could not load settings. Refresh to retry.'],
  denied: ['접근 권한을 확인하고 다시 조회하세요.', 'Check your access and refresh.'],
  invalid: ['서버가 요청을 거부했습니다. 입력값과 선택한 후보의 평가·활성 조건을 확인하세요.', 'The server rejected the request. Check the inputs and any evaluation or activation requirements.'],
  uncertain: ['처리 결과를 확인할 수 없습니다. 다시 실행하기 전에 새로고침으로 목록을 확인하세요.', 'Outcome unknown. Refresh the list before repeating the action.'],
  readback: ['서버가 요청을 처리했지만 목록을 확인하지 못했습니다. 새로고침으로 다시 조회하세요.', 'The server processed the request. Refresh to check the list.'],
  save: ['저장 후 목록을 갱신했습니다.', 'Saved and refreshed the list.'],
  delete: ['삭제 후 목록을 갱신했습니다.', 'Deleted and refreshed the list.'],
  preview: ['모의 전송 결과를 확인하세요.', 'Review the dry-run result.'],
  empty: ['시험 전송 기록이 없습니다. 저장된 ID와 활성 상태를 확인하세요.', 'No fixture attempts. Check the saved ID and enabled status.'],
  fixture: ['시험 전송 결과를 최근 시도에서 확인하세요.', 'Check the fixture result under latest attempt.'],
};

function Settings({ host, choices }: { host: Host; choices: Choice[] }) {
  const vlm = host.dataset.vmsIntegrations === 'vlm';
  const en = useEnglish();
  const lang = en ? 1 : 0;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(choices.map(c => [c.id, c.initial])));
  const [message, setMessage] = useState<keyof typeof messages>('loading');
  useLayoutEffect(() => {
    let owner: AbortController | undefined;
    const area = host.closest<HTMLElement>(vlm ? '[data-ops-panel="vlm"]' : '[data-testid="ops-alert-delivery-integrations"]')!;
    const refresh = document.getElementById(vlm ? 'opsVlmRefresh' : 'alertDeliveryRefresh') as HTMLButtonElement;
    const results = area.querySelectorAll<HTMLElement>('[data-integration-results]');
    const editor=vlm?connectVlm(host,profile=>{
      flushSync(()=>setValues({
        opsVlmHardwareClass:profile?.selectedOptionId==='local-qwen3-vl-30b'?'local-high':'local-standard',
        opsVlmRuntimeReadiness:profile&&['ollama','vllm'].includes(profile.runtime)?'ready':'missing',
        opsVlmPrivacyMode:profile?.privacyMode??'local-only',opsVlmCloudOptIn:'not-acknowledged',
      }));
      host.resetSelection?.();
      void run();
    }):null;
    function state(phase: 'loading' | 'ready' | 'saving' | 'failed' | 'denied', notice: keyof typeof messages = phase) {
      host.dataset.state = phase;
      setMessage(notice);
      refresh.disabled = phase === 'saving';
      results.forEach(node => {
        node.hidden = phase !== 'ready' && phase !== 'saving';
        node.inert = phase !== 'ready';
      });
    }
    async function run(action?: Action, id = '') {
      if (host.dataset.state === 'saving' || (action && host.dataset.state !== 'ready')) return;
      owner?.abort();
      owner = new AbortController();
      const { signal } = owner;
      let accepted: Outcome = false;
      state(action ? 'saving' : 'loading');
      try {
        if (action) {
          accepted = await host.write(action, id, signal);
          if (signal.aborted) return;
          if (!accepted) { state('ready'); editor?.afterDelete(); return; } // 첫 삭제 클릭은 확인만 요청한다.
        }
        await host.load(signal, accepted);
        if (!signal.aborted) {
          state('ready', accepted === 'empty' ? 'empty' : action ?? 'ready');
          editor?.ready(accepted);
        }
      } catch (error) {
        if (signal.aborted) return;
        owner?.abort();
        const status = (error as { status?: number })?.status;
        if (action && !accepted && status === 400) {
          state('ready', 'invalid');
        } else {
          host.clear();editor?.clear();
          if (status === 401 || status === 403) state('denied', accepted ? 'readback' : 'denied');
          else state('failed', accepted ? 'readback' : action ? 'uncertain' : 'failed');
        }
        host.querySelector<HTMLElement>('[role="status"]')?.focus();
      }
    }
    const reload = () => { void run(); };
    const refreshClick = () => {
      if(editor&&!editor.discard())return;
      editor?.refresh();
      reload();
    };
    function click(event: MouseEvent) {
      const button = (event.target as Element).closest('button');
      if (!button || button.disabled) return;
      const data = button.dataset;
      if (button.id === 'opsVlmSaveProfile' || button.id === 'alertDeliverySave') void run('save');
      else if (data.deleteVlmProfile&&(!editor||editor.discard())) void run('delete', data.deleteVlmProfile);
      else if (button.id === 'alertDeliveryDryRun' || data.alertDeliveryDryRun) void run('preview', data.alertDeliveryDryRun);
      else if (button.id === 'alertDeliveryTest' || data.alertDeliveryTest) void run('fixture', data.alertDeliveryTest);
    }
    const leave = () => {
      owner?.abort();
      host.clear();editor?.clear();
      state('loading');
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) reload(); };
    host.reload = reload;
    host.preview = () => run('preview');
    refresh.addEventListener('click', refreshClick);
    area.addEventListener('click', click);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', restore);
    reload();
    return () => {
      owner?.abort();
      editor?.dispose();
      delete host.reload;
      delete host.preview;
      refresh.removeEventListener('click', refreshClick);
      area.removeEventListener('click', click);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', restore);
    };
  }, [host, vlm]);
  useLayoutEffect(() => { host.filter?.(); }, [host, values]);
  function change(id: string, value: string) {
    if (vlm && host.beforeCondition?.() === false) return;
    setValues(previous => ({ ...previous, [id]: value }));
    if (vlm) {
      host.resetSelection?.();
      // 브라우저가 반영한 선택값을 같은 이벤트에서 읽어 이전 요청을 즉시 취소한다.
      host.reload?.();
    }
  }
  const choice=({id,options}:Choice)=><label key={id}>{labels[id][lang]}
    <select id={id} value={values[id]} disabled={message==='saving'} onChange={e=>change(id,e.target.value)}>
      {options.map(value=><option key={value} value={value}>{choiceText(value)}</option>)}
    </select>
  </label>;
  return <>
    <p role="status" tabIndex={-1}>{vlm&&message==='ready'?(en?'Device requirements':'장비 조건'):messages[message][lang]}</p>
    <div className="integration-fields">
      {vlm ? <>
        {choices.slice(0,2).map(choice)}
        {createPortal(<>
          <h4>{en?'Privacy':'개인정보'}</h4>
          <div className="integration-fields">{choices.slice(2).map(choice)}</div>
        </>,document.getElementById('vlm-transfer')!)}
      </> : <>
        <label>{en ? 'Search' : '검색'}<input id="alertDeliveryFilter" value={values.query ?? ''}
          placeholder={en ? 'ID, label, masked target' : 'ID, 라벨, 가려진 대상'} onChange={e => change('query', e.target.value)} /></label>
        <label>{en ? 'Kind' : '종류'}<select id="alertDeliveryKindFilter" value={values.kind ?? ''} onChange={e => change('kind', e.target.value)}>
          <option value="">{en ? 'All' : '전체'}</option><option value="webhook">Webhook</option><option value="email">Email</option><option value="slack">Slack</option>
        </select></label>
        <label>{en ? 'Status' : '상태'}<select id="alertDeliveryEnabledFilter" value={values.enabled ?? ''} onChange={e => change('enabled', e.target.value)}>
          <option value="">{en ? 'All' : '전체'}</option><option value="enabled">{en ? 'Enabled' : '활성'}</option><option value="disabled">{en ? 'Disabled' : '비활성'}</option>
        </select></label>
      </>}
    </div>
  </>;
}

export function mountIntegrations() {
  document.querySelectorAll<Host>('[data-vms-integrations]').forEach(host => {
    // 서버와 기존 직접 진입 계약에서 제공하는 옵션 순서와 기본값을 그대로 쓴다.
    const choices = Array.from(host.querySelectorAll('select'), select => ({
      id: select.id, initial: select.value, options: Array.from(select.options, option => option.value),
    }));
    const root = createRoot(host);
    root.render(<Settings host={host} choices={choices} />);
    window.addEventListener('events-access-ended', () => root.unmount(), { once: true });
  });
}
