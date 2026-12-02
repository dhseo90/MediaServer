// 파일 용도: 문서 언어에 맞는 키보드 본문 이동 링크를 제공한다.
import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import './skip-link.css';

function subscribeLanguage(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  return () => observer.disconnect();
}

function language() {
  return document.documentElement.lang.toLowerCase().split('-')[0];
}

export function useEnglish() {
  return useSyncExternalStore(subscribeLanguage, language) === 'en';
}

function SkipLink() {
  const english = useEnglish();
  return (
    <a className="vms-skip-link" href="#vms-main-content" onClick={(event) => {
      if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        document.getElementById('vms-main-content')?.focus();
      }
    }}>
      {english ? 'Skip to main content' : '본문으로 건너뛰기'}
    </a>
  );
}

export function mountSkipLink(role: 'ops' | 'client') {
  const mount = document.querySelector(`[data-vms-entry="${role}"]`);
  if (mount) createRoot(mount).render(<SkipLink />);
}
