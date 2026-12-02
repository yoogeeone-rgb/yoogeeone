/* Opens a private client gallery: decrypts it in the browser and lets the client pick favourites. */
import {unwrapKey,openBytes,openJson} from './sealed.js';

const params = new URLSearchParams(location.search);
const id = params.get('g') ?? '';
const unlockForm = document.querySelector('.unlock');
const passwordInput = document.querySelector('#password');
const message = unlockForm.querySelector('.message');
const gallery = document.querySelector('.gallery');
const grid = document.querySelector('.grid');
const status = document.querySelector('.status');
const bar = document.querySelector('.select-bar');
const lightbox = document.querySelector('.lightbox');
const big = lightbox.querySelector('img');
const download = lightbox.querySelector('[data-download]');
const heart = lightbox.querySelector('[data-heart]');
const storeKey = 'yoogeeone-client-' + id;
let record, key, manifest, contact = {email:'', name:'YOOGEEONE'}, view = 'all', current = 0, shown = [];
const picked = new Set(JSON.parse(localStorage.getItem(storeKey + '-picked') ?? '[]'));
const urls = new Map();

const say = text => {status.textContent = text;};
const create = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
};

async function photoUrl(photo, thumb) {
  const name = photo.n + (thumb ? '-t' : '');
  if (!urls.has(name)) urls.set(name, (async () => {
    const response = await fetch('/client/' + id + '/' + name + '.bin', {cache:'force-cache'});
    if (!response.ok) throw Error('사진을 불러오지 못했습니다.');
    const bytes = await openBytes(key, new Uint8Array(await response.arrayBuffer()));
    return URL.createObjectURL(new Blob([bytes], {type:thumb ? photo.thumbType : photo.type}));
  })());
  return urls.get(name);
}

function savePicks() {
  localStorage.setItem(storeKey + '-picked', JSON.stringify([...picked]));
  const count = picked.size;
  document.querySelector('[data-picked-count]').textContent = String(count);
  bar.hidden = !count;
  const limit = manifest.limit ? ` / 최대 ${manifest.limit}장` : '';
  bar.querySelector('[data-summary]').textContent = `${count}장 고름${limit}`;
  bar.dataset.over = String(Boolean(manifest.limit && count > manifest.limit));
}

function toggle(n) {
  if (picked.has(n)) picked.delete(n);
  else {
    if (manifest.limit && picked.size >= manifest.limit) {
      say(`최대 ${manifest.limit}장까지 고를 수 있습니다. 다른 사진을 빼고 골라 주세요.`);
      return;
    }
    picked.add(n);
  }
  say('');
  savePicks();
  for (const button of document.querySelectorAll(`[data-pick="${n}"]`)) {
    button.setAttribute('aria-pressed', String(picked.has(n)));
    button.textContent = picked.has(n) ? '♥' : '♡';
  }
  if (lightbox.open && shown[current]?.n === n) updateHeart();
  if (view === 'picked') renderGrid();
}

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    observer.unobserve(entry.target);
    const photo = manifest.photos.find(item => item.n === entry.target.dataset.n);
    photoUrl(photo, true).then(url => {entry.target.src = url;}, () => {entry.target.alt = '불러오지 못함';});
  }
}, {rootMargin:'600px'});

function renderGrid() {
  shown = view === 'picked' ? manifest.photos.filter(photo => picked.has(photo.n)) : manifest.photos;
  document.querySelector('.gallery .empty').hidden = Boolean(shown.length);
  grid.replaceChildren(...shown.map((photo, index) => {
    const item = create('li');
    const open = create('button', '', 'open');
    open.type = 'button';
    open.dataset.index = String(index);
    open.setAttribute('aria-label', photo.name + ' 크게 보기');
    const image = create('img');
    image.alt = photo.name;
    image.width = photo.width;
    image.height = photo.height;
    image.dataset.n = photo.n;
    open.append(image);
    const pick = create('button', picked.has(photo.n) ? '♥' : '♡', 'pick');
    pick.type = 'button';
    pick.dataset.pick = photo.n;
    pick.setAttribute('aria-pressed', String(picked.has(photo.n)));
    pick.setAttribute('aria-label', photo.name + ' 고르기');
    item.append(open, pick, create('span', photo.name, 'name'));
    observer.observe(image);
    return item;
  }));
}

function updateHeart() {
  const on = picked.has(shown[current].n);
  heart.setAttribute('aria-pressed', String(on));
  heart.textContent = on ? '♥ 골랐어요' : '♡ 고르기';
}

async function show(index) {
  if (!shown.length) return;
  current = (shown.length + index) % shown.length;
  const photo = shown[current];
  lightbox.querySelector('[data-name]').textContent = photo.name;
  lightbox.querySelector('[data-position]').textContent = `${current + 1} / ${shown.length}`;
  updateHeart();
  big.removeAttribute('src');
  big.alt = photo.name;
  try {
    const url = await photoUrl(photo, false);
    if (shown[current] !== photo) return;
    big.src = url;
    download.hidden = !manifest.download;
    if (manifest.download) {
      download.href = url;
      download.download = photo.name + (photo.type === 'image/webp' ? '.webp' : '.jpg');
    }
  } catch (error) {
    say(error.message);
  }
  const next = shown[(current + 1) % shown.length];
  if (next) photoUrl(next, false).catch(() => {});
}

function selectionText() {
  const names = manifest.photos.filter(photo => picked.has(photo.n)).map(photo => photo.name);
  return `[${manifest.title}] 고른 사진 ${names.length}장\n\n${names.join('\n')}\n\n갤러리: ${location.origin}/client/?g=${id}`;
}

async function open(password) {
  try {
    ({key} = await unwrapKey(record.client, password));
  } catch {
    message.textContent = '비밀번호가 맞지 않습니다.';
    unlockForm.hidden = false;
    return;
  }
  sessionStorage.setItem(storeKey, password);
  manifest = await openJson(key, record.manifest);
  manifest.limit ??= 0;
  for (const n of [...picked]) if (!manifest.photos.some(photo => photo.n === n)) picked.delete(n);
  unlockForm.hidden = true;
  document.title = manifest.title + ' — Client Gallery';
  if (manifest.expires && new Date().toISOString().slice(0, 10) > manifest.expires) {
    say(`이 갤러리는 ${manifest.expires}에 공개 기간이 끝났습니다. 다시 보시려면 작가에게 문의해 주세요.`);
    return;
  }
  gallery.hidden = false;
  gallery.querySelector('h1').textContent = manifest.title;
  gallery.querySelector('.count').textContent = `${manifest.photos.length}장${manifest.expires ? ' · ' + manifest.expires + '까지 열람 가능' : ''}${manifest.limit ? ' · 최대 ' + manifest.limit + '장 선택' : ''}`;
  gallery.querySelector('.welcome').textContent = manifest.message;
  if (!manifest.download) document.body.dataset.protected = 'true';
  savePicks();
  renderGrid();
  say('');
}

document.addEventListener('click', event => {
  const target = event.target.closest('button');
  if (!target || !manifest) return;
  if (target.dataset.pick) toggle(target.dataset.pick);
  if (target.dataset.index) {show(Number(target.dataset.index)); lightbox.showModal();}
  if (target.dataset.view) {
    view = target.dataset.view;
    document.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button === target)));
    renderGrid();
  }
  if (target.matches('.prev')) show(current - 1);
  if (target.matches('.next')) show(current + 1);
  if (target.matches('.close')) lightbox.close();
  if ('heart' in target.dataset) toggle(shown[current].n);
  if ('copy' in target.dataset) navigator.clipboard?.writeText(selectionText()).then(() => say('고른 사진 목록을 복사했습니다. 카카오톡이나 문자에 붙여 넣어 보내 주세요.'), () => say(selectionText()));
  if ('send' in target.dataset) {
    if (manifest.limit && picked.size > manifest.limit) return say(`최대 ${manifest.limit}장까지 보낼 수 있습니다.`);
    if (!contact.email) return say('목록 복사를 눌러 작가에게 보내 주세요.');
    location.href = 'mailto:' + contact.email + '?subject=' + encodeURIComponent(`[셀렉] ${manifest.title}`) + '&body=' + encodeURIComponent(selectionText());
  }
});
document.addEventListener('keydown', event => {
  if (!lightbox.open) return;
  if (event.key === 'ArrowLeft') show(current - 1);
  if (event.key === 'ArrowRight') show(current + 1);
  if (event.key === ' ' || event.key.toLowerCase() === 'h') {event.preventDefault(); toggle(shown[current].n);}
});
let touch;
lightbox.addEventListener('touchstart', event => {touch = event.touches.length === 1 ? event.touches[0] : null;}, {passive:true});
lightbox.addEventListener('touchend', event => {
  if (!touch) return;
  const dx = event.changedTouches[0].clientX - touch.clientX;
  if (Math.abs(dx) > 48) show(current + (dx < 0 ? 1 : -1));
  touch = null;
}, {passive:true});
document.addEventListener('contextmenu', event => {
  if (document.body.dataset.protected === 'true' && event.target.tagName === 'IMG') event.preventDefault();
});
unlockForm.addEventListener('submit', event => {
  event.preventDefault();
  message.textContent = '여는 중입니다.';
  open(passwordInput.value).then(() => {passwordInput.value = '';});
});

async function start() {
  if (!/^[a-f0-9]{16,32}$/.test(id)) return say('갤러리 주소가 올바르지 않습니다. 받은 링크를 다시 확인해 주세요.');
  fetch('/archive/public.json').then(response => response.json()).then(data => {contact = {email:data.contact.email, name:data.contact.name};}).catch(() => {});
  const response = await fetch('/client/' + id + '/gallery.json', {cache:'no-store'});
  if (!response.ok) return say('갤러리를 찾을 수 없습니다. 기간이 끝났거나 주소가 바뀌었을 수 있습니다.');
  record = await response.json();
  const fromLink = decodeURIComponent(location.hash.slice(1));
  if (fromLink) history.replaceState(null, '', location.pathname + location.search);
  const saved = fromLink || sessionStorage.getItem(storeKey);
  if (saved) {
    say('갤러리를 여는 중입니다.');
    await open(saved);
    if (manifest) return;
    say('');
  }
  unlockForm.hidden = false;
  passwordInput.focus();
}
start().catch(() => say('갤러리를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'));
