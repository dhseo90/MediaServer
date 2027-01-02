// 파일 용도: 로그인이 끝난 라이브·검색·녹화 화면에서 같은 안내와 키보드 재로그인을 제공한다.
export function showLogin() {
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
