// 파일 용도: 운영 화면의 키보드 본문 이동과 역할별 탐색을 연결한다.
import './styles/tokens.css';
import { createRoot } from 'react-dom/client';
import { mountIntegrations } from './integrations';
import { mountEvidence } from './evidence';
import { mountEvents } from './events';
import { mountChannels } from './channels';
import { mountScenarios } from './scenarios';
import { mountRules } from './rules';
import { mountTimeline } from './timeline';
import { mountUsers } from './users';
import { mountOpsSummary } from './ops-summary';
import { mountOpsLive } from './ops-live';
import { mountSearchWorkspace } from './search-workspace';
import { managementHeader } from './management';
import { mountNavigation } from './navigation';
import { mountSkipLink, useEnglish } from './skip-link';

function NavigationLabel({ ko, en }: { ko: string; en: string }) {
  return useEnglish() ? en : ko;
}

mountSkipLink('ops');
const editorHeader=document.querySelector<HTMLElement>('header.app-chrome');
if (editorHeader && ['/ops/sources','/ops/rules','/ops/users'].includes(location.pathname)) editorHeader.dataset.console=location.pathname;
mountNavigation();
mountOpsSummary();
mountOpsLive();
mountChannels();
mountEvents();
mountIntegrations();
mountUsers();
mountRules();
managementHeader();
mountScenarios();
mountEvidence();
mountSearchWorkspace();
mountTimeline();

// 서버가 이 사용자에게 제공한 실제 링크의 텍스트만 번역한다.
for (const [href, ko, en] of [
  ['/ops/live', '라이브', 'Live'],
  ['/ops/recordings', '녹화·재생', 'Recordings'],
  ['/ops/search', '검색', 'Search'],
]) {
  const label = document.querySelector(`header.app-chrome nav.image-nav-tabs a[href="${href}"] > span`);
  if (label instanceof HTMLElement) {
    label.dataset.i18nSkip = '';
    createRoot(label).render(<NavigationLabel ko={ko} en={en} />);
  }
}
