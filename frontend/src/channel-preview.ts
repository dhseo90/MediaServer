// 파일 용도: 운영 채널 상세에서 선택한 카메라 한 대의 미리보기와 종료를 관리한다.
import { allowedOverlayModes, type ClientView } from './client-live/live-types';
import { LiveSessionController, sessionUrl } from './client-live/webrtc-session';

const messages = {
  release: ['이전 영상의 종료를 확인하지 못했습니다.', 'Could not verify the previous video stopped.'],
  connecting: ['영상을 연결하고 있습니다.', 'Connecting to the camera…'],
  disabled: ['채널이 비활성 상태입니다.', 'The channel is disabled.'],
  unavailable: ['재생 가능한 공개 연결이 없습니다.', 'No active viewing connection is available.'],
  denied: ['영상에 접근할 권한을 확인할 수 없습니다.', 'Access to the camera could not be verified.'],
  failed: ['영상에 연결하지 못했습니다.', 'Could not connect to the camera.'],
  noFrames: ['카메라 영상이 제때 도착하지 않았습니다.', 'Timed out waiting for camera video.'],
} as const;

type Message = keyof typeof messages;
type Selection = { sourceId: string; viewId: string; enabled: boolean };

const START_TIMEOUT_MS = 15_000;

export function channelPreview(host: HTMLElement, denied: () => void) {
  const video = document.createElement('video');
  video.autoplay = true;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('data-i18n-skip', '');

  const status = document.createElement('p');
  status.className = 'channel-preview-status';
  status.setAttribute('role', 'status');
  status.setAttribute('data-i18n-skip', '');
  host.replaceChildren(video, status);

  let selected: Selection | null = null;
  let request: AbortController | null = null;
  let controller: LiveSessionController | null = null;
  let release: Promise<void> | null = null;
  let outstanding = '';
  // 기존 제어기는 네트워크 단절 시에도 로컬 종료를 마친다. 서버에서 사라진 주소만 반환 처리한다.
  async function verifyRelease(url:string) {
    const options:RequestInit={credentials:'same-origin',redirect:'manual',cache:'no-store'};
    const retired=await fetch(url+'/ice',options).then(r=>r.status===404,()=>false);
    if (retired) return true;
    return fetch(url,{...options,method:'DELETE',keepalive:true}).then(r=>r.ok || r.status===404,()=>false);
  }
  function finish(previous:LiveSessionController|null) {
    const verify=async()=>{
      await previous?.leaveLivePage();
      if(outstanding && await verifyRelease(outstanding))outstanding='';
    };
    const closing=verify();
    release=closing;
    const finished=()=>{if(release===closing)release=null;};
    void closing.then(finished,finished);
  }
  let deadline: number | undefined;
  let starting: number | undefined;
  let message: Message | null = null;
  let leaving = false;

  const isEnglish = () => document.documentElement.lang.toLowerCase().startsWith('en');
  function translate() {
    const english = isEnglish();
    video.setAttribute('aria-label', english ? 'Camera preview' : '카메라 미리보기');
    status.textContent = message ? messages[message][english ? 1 : 0] : '';
    status.hidden = message === null;
  }
  function show(next: Message | null) {
    message = next;
    translate();
  }

  function stop() {
    request?.abort();
    request = null;
    window.clearTimeout(deadline);
    window.clearTimeout(starting);

    const previous = controller;
    controller = null;
    video.srcObject = null;
    if (previous || (outstanding && !release)) finish(previous);
  }

  function fail(reason: Message) {
    stop();
    show(reason);
  }

  async function open(sourceId: string, viewId: string, signal: AbortSignal) {
    try {
      await release;
      if (signal.aborted) return;
      if (outstanding) { fail('release'); return; }
      const response = await fetch(`/client/api/views/${encodeURIComponent(viewId)}`, {
        cache: 'no-store', credentials: 'same-origin', redirect: 'manual', signal,
      });
      if (signal.aborted) return;
      if (response.status === 401 || response.status === 403 || response.type === 'opaqueredirect') {
        fail('denied');
        denied();
        return;
      }
      if (response.status === 404) {
        fail('unavailable');
        return;
      }
      if (!response.ok) {
        fail('failed');
        return;
      }
      const { view } = await response.json() as { view?: ClientView & { sourceId: string } };
      if (signal.aborted) return;
      if (view?.viewId !== viewId || view.sourceId !== sourceId) {
        fail('unavailable');
        return;
      }

      const preview: LiveSessionController = new LiveSessionController(1, [viewId], {
        isEnglish,
        getVideo: () => video,
        onSessionCreated: (view,session) => {outstanding=sessionUrl(view,session);},
        onMetadata: () => {},
        onChange: () => {
          if (signal.aborted) return;
          const { status, connectionStatus } = preview.tiles[0];
          if (status === 'error' || connectionStatus === 'failed' || connectionStatus === 'closed') {
            fail('failed');
          }
        },
      });
      controller = preview;
      if (allowedOverlayModes(view).includes('raw')) preview.tiles[0].overlayMode = 'raw';
      await preview.startTile(0, view, 1);
    } catch {
      if (!signal.aborted) fail('failed');
    }
  }

  function close() {
    selected = null;
    stop();
    show(null);
  }

  function select(sourceId: string, viewId: string, enabled: boolean) {
    if (leaving) return;
    if (selected?.sourceId === sourceId && selected.viewId === viewId && selected.enabled === enabled &&
        (request || !enabled || !viewId)) return;
    close();
    if (!sourceId) return;
    selected = { sourceId, viewId, enabled };
    if (!enabled || !viewId) {
      show(enabled ? 'unavailable' : 'disabled');
      return;
    }
    request = new AbortController();
    show('connecting');
    deadline = window.setTimeout(() => fail('noFrames'), START_TIMEOUT_MS);
    // 연속 선택과 문서 복원 중 바로 지나간 항목에는 세션을 만들지 않는다.
    const {signal} = request;
    starting = window.setTimeout(() => void open(sourceId, viewId, signal), 220);
  }

  video.addEventListener('playing', () => {
    if (!controller || !video.srcObject) return;
    window.clearTimeout(deadline);
    show(null);
  });
  video.addEventListener('error', () => {
    if (controller && video.srcObject) fail('failed');
  });

  const hasActiveWork = () => Boolean(outstanding || release || request || controller?.hasActiveWork());
  function leave(afterClose: () => void,logout=false) {
    if (leaving) return;
    leaving = true;
    close();
    const complete=()=>{
      if (!outstanding || logout) {afterClose();return;}
      leaving=false;
      show('release');
    };
    // 로그아웃 후에도 서버가 이 로그인에 속한 영상만 반환한다.
    const deadline = logout ? window.setTimeout(finish, 2000) : undefined;
    let finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      window.clearTimeout(deadline);
      complete();
    }
    void Promise.resolve(release).then(finish,finish);
  }

  document.addEventListener('click', event => {
    if (!hasActiveWork()) return;
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || link.origin !== location.origin || link.hasAttribute('download') ||
        (link.target && link.target !== '_self') ||
        (link.pathname === location.pathname && link.search === location.search)) return;
    event.preventDefault();
    const destination = link.href;
    leave(() => location.assign(destination));
  });
  document.querySelectorAll<HTMLFormElement>('form[action="/logout"]').forEach(form => {
    form.addEventListener('submit', event => {
      if (!hasActiveWork() || event.defaultPrevented) return;
      event.preventDefault();
      leave(() => HTMLFormElement.prototype.submit.call(form),true);
    });
  });
  window.addEventListener('pagehide', close);
  window.addEventListener('mediaServer.languagechange', translate);
  translate();

  return { select, close, leave };
}
