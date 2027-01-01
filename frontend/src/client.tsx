// 파일 용도: 클라이언트 화면의 키보드 본문 이동, 역할별 탐색과 React 라이브 관제 앱을 연결한다.
import './styles/tokens.css';
import { mountClientDashboard } from './client-dashboard';
import { mountClientLive } from './client-live/LiveWorkspace';
import { mountLiveCameras } from './live-cameras';
import { mountNavigation } from './navigation';
import { mountSkipLink } from './skip-link';

mountSkipLink('client');
mountNavigation();
mountLiveCameras();
mountClientLive();
mountClientDashboard();
