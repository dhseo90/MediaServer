// 파일 용도: 클라이언트 화면의 키보드 본문 이동과 역할별 탐색을 연결한다.
import { mountClientDashboard } from './client-dashboard';
import { mountLiveCameras } from './live-cameras';
import { mountNavigation } from './navigation';
import { mountSkipLink } from './skip-link';

mountSkipLink('client');
mountNavigation();
mountLiveCameras();
mountClientDashboard();
