import {githubStore} from './github-store.js';
import {hasCredentials,rememberCredentials,unlockCredentials,resetCredentials} from './admin-vault.js';
import {readDraft,writeDraft} from './admin-drafts.js';
import {publicState,stateIssue,normalize} from './model.js?v=12';
import {seoFiles} from './seo.js';

const signIn = document.querySelector('#sign-in');
const password = document.querySelector('#archive-password');
const tokenInput = document.querySelector('#github-token');
const setup = document.querySelector('#github-setup');
const reset = document.querySelector('#reset-login');
const message = document.querySelector('#login-message');
const signOut = document.querySelector('#sign-out');
const files = new Map();
const previews = new Map();
const mime = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif'};
let client, secret;

/* The admin password, kept in memory only, unlocks the private schedule. */
export const adminSecret = () => secret;

function addPendingFile(path,file) {
  files.set(path,file);
  previews.set(path,URL.createObjectURL(file));
}

const withFlags = items => items.map(item => ({...item,hidden:false}));
const photosOf = state => [...state.photos,...state.projects.flatMap(project => project.photos)];
const pathsOf = state => new Set(photosOf(state).flatMap(photo => [photo.full,photo.thumb]));

function restoreDraft(original, currentVersion, saved) {
  const current = normalize(original);
  const state = {...current,packages:withFlags(current.packages),photos:withFlags(current.photos),projects:current.projects.map(project => ({
    ...project,hidden:false,photos:withFlags(project.photos),
    cover:project.photos.some(photo => photo.id === project.cover) ? project.cover : '',
  }))};
  if (!saved) return state;
  saved = {...saved,state:normalize(saved.state)};
  if (stateIssue(saved.state)) return state;
  if (saved.version === currentVersion) return saved.state;
  const packages = new Set(state.packages.map(item => item.id));
  state.packages.push(...saved.state.packages.filter(item => item.hidden && !packages.has(item.id)));

  const categories = new Set(state.categories.map(item => item.id));
  const restorePhoto = photo => ({...photo,category:categories.has(photo.category) ? photo.category : ''});
  const mergePhotos = (visible,previous) => {
    const ids = new Set(visible.map(photo => photo.id));
    return [...visible,...previous.filter(photo => photo.hidden && !ids.has(photo.id)).map(restorePhoto)];
  };
  state.photos = mergePhotos(state.photos,saved.state.photos);
  const previous = new Map(saved.state.projects.map(project => [project.id,project]));
  for (const project of state.projects) {
    const old = previous.get(project.id);
    if (old) project.photos = mergePhotos(project.photos,old.photos);
    previous.delete(project.id);
  }
  state.projects.push(...[...previous.values()].filter(project => project.hidden)
    .map(project => ({...project,photos:project.photos.map(restorePhoto)})));
  return state;
}

export async function loadArchive() {
  const latest = await client.read();
  const saved = await readDraft().catch(() => undefined);
  const state = restoreDraft(latest.state,latest.version,saved);
  const paths = pathsOf(state);
  for (const [path,file] of saved?.files ?? []) if (paths.has(path)) addPendingFile(path,file);
  return {state,version:latest.version};
}

export function stagePhoto(file, id = crypto.randomUUID(), suffix = '') {
  const extension = mime[file.type];
  if (!extension) throw Error('지원하지 않는 사진 형식입니다.');
  const path = '/assets/photos/uploads/' + id + suffix + '.' + extension;
  addPendingFile(path,file);
  return {id,src:path};
}

export const store = () => client;

export async function publishArchive(state, version, progress, more = []) {
  const visible = publicState(state);
  const publishedPaths = pathsOf(visible);
  const usedPaths = pathsOf(state);
  const publishedFiles = [...files].filter(([path]) => publishedPaths.has(path));
  const privateFiles = [...files].filter(([path]) => usedPaths.has(path) && !publishedPaths.has(path));
  let extra = [], seoWarning = '';
  try {
    const [template,existing] = await Promise.all([client.readText('index.html'),client.list('series')]);
    extra = seoFiles(visible,template,existing);
    if (!extra.length) seoWarning = 'index.html에 검색 설정 표시가 없어 공유 미리보기는 바꾸지 않았습니다.';
  } catch { seoWarning = '검색·공유 파일을 만들지 못해 사진 목록만 저장했습니다.'; }
  const result = await client.publish(visible,version,publishedFiles,[...extra,...more],progress);
  const warning = await writeDraft({version:result.version,state,files:privateFiles}).then(
    () => '',
    () => '숨긴 항목을 이 브라우저에 저장하지 못했습니다.',
  );
  for (const [path] of files) if (publishedPaths.has(path) || !usedPaths.has(path)) files.delete(path);
  return {...result,warning:[seoWarning,warning].filter(Boolean).join(' ')};
}

function showLogin() {
  const connected = hasCredentials();
  setup.hidden = connected;
  reset.hidden = !connected;
  tokenInput.required = !connected;
  signIn.querySelector('button[type=submit]').textContent = connected ? '로그인' : 'GitHub 연결하고 로그인';
}

export function bindLogin(onAuthenticated) {
  showLogin();
  reset.addEventListener('click', () => {
    resetCredentials();
    message.textContent = 'GitHub 토큰과 관리자 비밀번호를 다시 입력해 주세요.';
    showLogin();
    tokenInput.focus();
  });
  signOut.addEventListener('click', () => {
    window.location.reload();
  });

  signIn.addEventListener('submit', async event => {
    event.preventDefault();
    const button = signIn.querySelector('button[type=submit]');
    button.disabled = true;
    message.textContent = 'GitHub 연결을 확인하고 있습니다.';
    try {
      const connected = hasCredentials();
      const token = connected ? await unlockCredentials(password.value) : tokenInput.value.trim();
      if (!/^github_pat_[a-zA-Z0-9_]+$/.test(token)) {
        throw Error('GitHub에서 발급한 fine-grained 토큰을 입력해 주세요.');
      }
      client = githubStore(token);
      const latest = await loadArchive();
      if (!connected) await rememberCredentials(password.value,token);
      secret = password.value;
      await onAuthenticated(latest);
      signIn.hidden = true;
      tokenInput.value = '';
      password.value = '';
      signOut.hidden = false;
    } catch(error) {
      client = undefined;
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

export const photoUrl = path => previews.get(path) ?? path;

export async function readCalendar(url) {
  const entered = new URL(url);
  if (entered.origin !== 'https://docs.google.com' ||
      !/^\/spreadsheets\/d\/(?:e\/)?[a-zA-Z\d_-]+\/pub$/.test(entered.pathname) ||
      entered.searchParams.get('output') !== 'csv') {
    throw Error('Google Sheets에서 웹에 게시한 CSV 링크를 넣어 주세요.');
  }
  try {
    const response = await fetch(entered.href,{credentials:'omit',signal:AbortSignal.timeout(8500)});
    if (!response.ok || !response.headers.get('content-type')?.includes('text/csv')) throw Error();
    const csv = await response.blob();
    if (csv.size <= 256 * 1024) return csv.text();
  } catch {}
  throw Error('링크를 읽지 못했습니다. CSV 파일을 내려받아 이 화면에서 선택해 주세요.');
}
