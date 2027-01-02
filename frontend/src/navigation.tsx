// 파일 용도: 서버에서 허용한 탐색 링크와 계정 컨트롤을 유지하고 좁은 화면의 메뉴와 포커스를 관리한다.
import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import './navigation.css';

function focusDestination(nav: HTMLElement) {
  const current = nav.querySelector<HTMLAnchorElement>('a[aria-current="page"]');
  (current ?? nav.querySelector<HTMLAnchorElement>('a[href]'))?.focus();
}

function NavigationToggle({ header, nav, breakpoint }: {
  header: HTMLElement;
  nav: HTMLElement;
  breakpoint: MediaQueryList;
}) {
  const english = useEnglish();
  useLayoutEffect(() => {
    const preview = nav.closest('body.ops-shell') && nav.querySelector<HTMLAnchorElement>('a[href="/client/live"]');
    const caption = preview?.querySelector('span');
    if (!preview || !caption) return;
    const admin = !!nav.querySelector('a[href="/ops/users"][data-admin-only]');
    const full = admin ? (english ? 'Client Preview as admin' : '관리자 클라이언트 미리보기')
      : (english ? 'Client Preview' : '클라이언트 미리보기');
    preview.dataset.i18nSkip = '';
    preview.title = full;
    preview.setAttribute('aria-label', full);
    caption.textContent = english ? 'Preview' : '미리보기';
  }, [nav, english]);
  const button = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<'button' | 'link' | undefined>(undefined);
  const [compact, setCompact] = useState(breakpoint.matches);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const resize = () => {
      if (breakpoint.matches && nav.contains(document.activeElement)) pendingFocus.current = 'button';
      if (!breakpoint.matches && button.current === document.activeElement) pendingFocus.current = 'link';
      setOpen(false);
      setCompact(breakpoint.matches);
    };
    breakpoint.addEventListener('change', resize);
    return () => breakpoint.removeEventListener('change', resize);
  }, [breakpoint, nav]);

  useLayoutEffect(() => {
    header.dataset.vmsShell = compact ? 'compact' : 'wide';
    nav.hidden = compact && !open;
    header.dataset.menuOpen = String(compact && open);
    if (pendingFocus.current === 'link') focusDestination(nav);
    if (pendingFocus.current === 'button') button.current?.focus();
    pendingFocus.current = undefined;
  }, [header, nav, compact, open]);

  useLayoutEffect(() => {
    if (!compact || !open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      pendingFocus.current = 'button';
      setOpen(false);
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !header.contains(event.target)) {
        if (nav.contains(document.activeElement)) pendingFocus.current = 'button';
        setOpen(false);
      }
    };
    header.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside);
    return () => {
      header.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside);
    };
  }, [compact, open, header, nav]);

  const label = english
    ? (open ? 'Close navigation menu' : 'Open navigation menu')
    : (open ? '탐색 메뉴 닫기' : '탐색 메뉴 열기');
  return <button ref={button} className="vms-nav-toggle" type="button" hidden={!compact}
    aria-label={label} aria-expanded={open} aria-controls={nav.id}
    onClick={() => {
      pendingFocus.current = open ? 'button' : 'link';
      setOpen(!open);
    }}>
    <span aria-hidden="true" className="vms-menu-icon" />
    <span>{english ? 'Menu' : '메뉴'}</span>
  </button>;
}

export function mountNavigation() {
  const header = document.querySelector<HTMLElement>('header.app-chrome');
  const nav = header?.querySelector<HTMLElement>('nav.image-nav-tabs');
  if (!header || !nav?.querySelector('a[href]')) return;
  if (['/ops/live','/ops/search','/ops/recordings','/ops/events','/ops/dashboard','/ops/vlm','/ops/home','/ops','/client/live','/client/dashboard','/client/events'].includes(location.pathname)) {
    header.dataset.console = location.pathname;
    const tools = document.createElement('div');
    tools.id = 'console-toolbar-host';
    header.querySelector('.app-header-top')?.append(tools);
  }
  const current = nav.querySelector('a[aria-current="page"]') ?? nav.querySelector('a.active[href]');
  current?.setAttribute('aria-current', 'page');
  if (!nav.id) nav.id = 'vms-primary-navigation';
  const host = document.createElement('div');
  host.className = 'vms-navigation-control';
  host.dataset.i18nSkip = '';
  nav.before(host);
  createRoot(host).render(<NavigationToggle header={header} nav={nav} breakpoint={matchMedia('(max-width: 860px)')} />);
}
