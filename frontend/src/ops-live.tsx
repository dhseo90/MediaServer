// 파일 용도: 운영 홈의 허용 채널을 조회하고 선택한 공개 뷰를 관제실형 라이브 모니터에 연결한다.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import './live-workspace.css';

type View = { viewId: string; displayName: string };

function camera(value: unknown): value is View {
  return (
    typeof value === 'object' &&
    value !== null &&
    'viewId' in value &&
    typeof value.viewId === 'string' &&
    value.viewId.length > 0 &&
    'displayName' in value &&
    typeof value.displayName === 'string'
  );
}

function retireMonitor(frame: HTMLIFrameElement | null) {
  // 자식 문서가 생성 중인 세션의 응답과 DELETE까지 소유한다.
  const cleanup: Promise<unknown>[] = [];
  frame?.contentDocument?.dispatchEvent(
    new CustomEvent('vms-monitor-close', {
      detail: {
        waitUntil: (work: Promise<unknown>) => cleanup.push(work),
      },
    }),
  );
  return cleanup.length ? Promise.all(cleanup) : null;
}

function OpsLive() {
  const english = useEnglish();
  const [views, setViews] = useState<View[]>([]);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selected, setSelected] = useState('');
  const frame = useRef<HTMLIFrameElement>(null);
  const selection = useRef(0);
  const desiredView = useRef('');
  const [frameKey, setFrameKey] = useState(0);
  const [generation, reload] = useState(0);

  async function select(next: string) {
    if (desiredView.current === next) return;
    desiredView.current = next;
    const revision = ++selection.current;
    await retireMonitor(frame.current);
    if (selection.current === revision) {
      setSelected(next);
      setFrameKey(revision);
    }
  }

  useEffect(() => {
    function leave(event: Event, navigate: () => void) {
      const cleanup = retireMonitor(frame.current);
      if (!cleanup) return;
      event.preventDefault();
      const revision = ++selection.current;
      void cleanup.then(() => {
        if (selection.current === revision) navigate();
      });
    }
    function click(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (
        !link ||
        link.origin !== location.origin ||
        (link.target && link.target !== '_self') ||
        link.hasAttribute('download') ||
        (link.pathname === location.pathname && link.hash)
      ) {
        return;
      }
      leave(event, () => location.assign(link.href));
    }
    function logout(event: SubmitEvent) {
      const form = event.target;
      if (
        !event.defaultPrevented &&
        form instanceof HTMLFormElement &&
        form.matches('form[method="post" i][action="/logout"]')
      ) {
        leave(event, () => HTMLFormElement.prototype.submit.call(form));
      }
    }
    document.addEventListener('click', click);
    document.addEventListener('submit', logout);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('submit', logout);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setPhase('loading');
      try {
        const response = await fetch('/client/api/views', { credentials: 'same-origin', signal: controller.signal });
        if (!response.ok) throw new Error();
        const { views: items } = await response.json();
        if (!Array.isArray(items) || !items.every(camera)) throw new Error();
        if (!controller.signal.aborted) {
          setViews(items);
          setPhase('ready');
        }
      } catch {
        if (!controller.signal.aborted) {
          setViews([]);
          setSelected('');
          setPhase('error');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [generation]);

  const view = views.find(v => v.viewId === selected);
  const hash = view ? '#' + new URLSearchParams({ view: view.viewId }).toString() : '';

  return (
    <section className="vms-monitor" aria-labelledby="vms-monitor-title" data-i18n-skip="">
      <div className="vms-monitor-head">
        <div className="vms-monitor-heading">
          <h2 id="vms-monitor-title">{english ? 'Live monitor' : '라이브 관제'}</h2>
          <span className="vms-monitor-badge" data-active={view ? 'true' : 'false'}>
            {view
              ? english
                ? 'Active stream'
                : '모니터 활성'
              : english
                ? `${views.length} channels`
                : `채널 ${views.length}대`}
          </span>
        </div>
        <div className="vms-monitor-actions">
          {view && (
            <button type="button" className="vms-monitor-close-btn" onClick={() => void select('')}>
              {english ? 'Close monitor' : '모니터 닫기'}
            </button>
          )}
          <a href={'/client/live' + hash}>
            {english ? 'Open Client Preview' : '클라이언트 미리보기 열기'}
          </a>
        </div>
      </div>

      {phase === 'ready' && views.length > 0 ? (
        <div className="vms-monitor-channels" aria-label={english ? 'Channels' : '채널'}>
          {views.map(v => (
            <button
              type="button"
              key={v.viewId}
              data-monitor-view={v.viewId}
              aria-pressed={selected === v.viewId}
              onClick={() => void select(v.viewId)}
            >
              {v.displayName || v.viewId}
            </button>
          ))}
        </div>
      ) : (
        <p role="status" className="vms-monitor-status">
          {phase === 'loading'
            ? english
              ? 'Loading channels…'
              : '채널 불러오는 중…'
            : phase === 'error'
              ? english
                ? 'Channels could not be loaded.'
                : '채널을 불러오지 못했습니다.'
              : english
                ? 'No channels are available.'
                : '시청할 수 있는 채널이 없습니다.'}
          {phase === 'error' && (
            <button type="button" onClick={() => reload(n => n + 1)}>
              {english ? 'Retry' : '다시 시도'}
            </button>
          )}
        </p>
      )}

      {view && (
        <div className="vms-monitor-stage">
          <iframe
            key={frameKey}
            ref={frame}
            data-vms-live-frame=""
            title={(english ? 'Live monitor · ' : '라이브 관제 · ') + (view.displayName || view.viewId)}
            allow="autoplay; fullscreen"
            src={'/client/live?monitor=1' + hash}
          />
        </div>
      )}
    </section>
  );
}

export function mountOpsLive() {
  const host = document.querySelector('[data-vms-ops-live]');
  if (host) createRoot(host).render(<OpsLive />);
}
