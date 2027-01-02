// 파일 용도: 라이브 조회와 로그인 상태를 함께 관찰하고 종료된 로그인에 속한 화면 전체를 내린다.
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

function showLogin() {
  const en = document.documentElement.lang.startsWith('en');
  const main = document.createElement('main');
  main.className = 'live-login-ended';
  main.dataset.i18nSkip = '';
  const message = document.createElement('h1');
  message.id = 'live-login-message';
  message.setAttribute('role', 'alert');
  message.textContent = en ? 'Your session has ended.' : '로그인이 끝났습니다.';
  const login = document.createElement('button');
  login.type = 'button';
  login.textContent = en ? 'Sign in again' : '다시 로그인';
  login.setAttribute('aria-describedby', message.id);
  login.addEventListener('click', () => location.replace('/login'));
  main.append(message, login);
  document.body.replaceChildren(main);
  login.focus();
}

export function mountLiveScreen(host: HTMLElement, render: (read: typeof fetch) => ReactNode) {
  const root = createRoot(host);
  const role = document.querySelector('.account-meta')?.textContent?.split(':').at(-1)?.trim();
  const name = document.querySelector<HTMLElement>('.account-name');
  const copy = document.querySelector<HTMLElement>('.account-copy');
  if (copy) copy.style.visibility = 'hidden';
  name?.replaceChildren();
  const en = document.documentElement.lang.startsWith('en');
  root.render(<p role="status" data-live-checking="">{en ? 'Checking access…' : '접근 권한을 확인하고 있습니다.'}</p>);
  let account: string | undefined;
  let mounted = false;
  let checking = false;
  let ended = false;

  // 다른 창이 바로 새 계정으로 로그인하면 공통 카메라의 응답은 계속 200일 수 있다.
  // 계정명은 이 문서가 유지되는 동안에만 비교한다. 저장하거나 화면에 추가하지 않는다.
  async function inspect() {
    const response = await fetch('/auth/whoami', {
      cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(3500),
    });
    if (response.status === 401) return 'ended';
    if (!response.ok) return;
    const who = await response.json();
    if (!who.authenticated || typeof who.username !== 'string' || typeof who.displayName !== 'string') return;
    if (account !== undefined && who.username !== account) return 'ended';
    if (mounted) return;
    if (role && who.role !== role) return 'ended';
    account = who.username;

    // 계정 확인 직전에 같은 역할·표시 이름을 쓰는 다른 계정으로 바뀌었을 수 있다.
    // 시청자 HTML의 카메라 목록을 대조하지 못한 동안에는 이전 목록을 올리지 않는다.
    const bootstrap = document.getElementById('views-data');
    if (bootstrap) {
      const list = await fetch('/client/api/views', {
        cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(3000),
      });
      if (!list.ok) return;
      const current = (await list.json()).views;
      if (!Array.isArray(current)) return;
      const original = JSON.parse(bootstrap.textContent || '{}').views;
      if (JSON.stringify(current) !== JSON.stringify(original)) return 'refresh';
    }
    if (name) name.textContent = who.displayName;
    if (copy) copy.style.removeProperty('visibility');
    return 'ready';
  }

  async function check() {
    if (ended || checking) return;
    checking = true;
    let result;
    try {
      result = await inspect();
    } catch {
      // 통신 장애나 해석할 수 없는 응답은 다음 확인 때 재시도한다.
      return;
    } finally {
      checking = false;
    }
    if (!result) return;
    if (result === 'ready') {
      mounted = true;
      root.render(render(read));
      return;
    }
    ended = true;
    window.clearInterval(timer);
    window.removeEventListener('pageshow', restore);
    // 영상뿐 아니라 상단 도구, 이벤트, 녹화와 사진 조회도 기존 정리 경로를 거친다.
    try {
      root.unmount();
    } finally {
      if (result === 'refresh') {
        document.body.replaceChildren();
        location.reload();
      } else showLogin();
    }
  }

  const read: typeof fetch = async (input, init) => {
    const response = await fetch(input, init);
    if (response.status === 401 && !init?.signal?.aborted) void check();
    return response;
  };
  const restore = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
  window.addEventListener('pageshow', restore);
  // 기존 조회가 없거나 응답이 지연될 때도 확인한다. 다른 화면의 유휴 시간은 연장하지 않는다.
  const timer = window.setInterval(() => void check(), 8000);
  void check();
}
