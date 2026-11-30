import {adminServer} from './admin-config.js';

let session = '';
const signIn = document.querySelector('#sign-in');
const password = document.querySelector('#archive-password');
const message = document.querySelector('#login-message');
const workspace = document.querySelector('#workspace');
const signOut = document.querySelector('#sign-out');

function origin() {
  const url = new URL(adminServer);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('관리자 서버 주소를 확인해 주세요.');
  }
  return url.origin;
}

export async function api(endpoint, options = {}) {
  if (!adminServer) throw new Error('독립 관리자 서버 연결을 설정해야 합니다.');
  const headers = new Headers(options.headers);
  if (session) headers.set('Authorization', 'Bearer ' + session);
  const path = endpoint === '/login' ? '/api/login' : '/api/admin' + endpoint;
  const response = await fetch(origin() + path, {...options, cache:'no-store', headers, redirect:'error'});
  const result = await response.json().catch(() => ({}));
  if (response.status === 401 && endpoint !== '/login') {
    session = '';
    workspace.hidden = true;
    signOut.hidden = true;
    signIn.hidden = false;
    message.textContent = '비밀번호를 입력해 다시 로그인해 주세요.';
    password.focus();
    throw new Error(message.textContent);
  }
  if (!response.ok) throw new Error(result.error || '요청을 완료하지 못했습니다.');
  return result;
}

export function bindLogin(onAuthenticated) {
  signOut.addEventListener('click', () => {
    if (window.confirm('저장하지 않은 변경은 사라집니다. 로그아웃할까요?')) {
      session = '';
      window.location.reload();
    }
  });

  signIn.addEventListener('submit', async event => {
    event.preventDefault();
    const button = signIn.querySelector('button');
    button.disabled = true;
    message.textContent = '확인 중입니다.';
    try {
      const result = await api('/login', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({password:password.value}),
      });
      session = result.session;
      await onAuthenticated();
      signIn.hidden = true;
      password.value = '';
      signOut.hidden = false;
    } catch(error) {
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

export function photoUrl(path, fallbackOrigin) {
  if (!path.startsWith('/api/media/')) return fallbackOrigin + path;
  return origin() + path;
}
