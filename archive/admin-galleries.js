/* Private client galleries: create, edit and remove password-protected sets of photos.
   Saving commits straight to GitHub, separately from the public archive. */
import {galleryImages} from './image-tools.js';
import {newGalleryKey,wrapKey,unwrapKey,sealBytes,openBytes,sealJson,openJson} from './sealed.js';
import {live} from './config.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const hexId = bytes => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2,'0')).join('');
const folder = id => 'client/' + id;
const linkFor = (id, password) => live + '/client/?g=' + id + (password ? '#' + encodeURIComponent(password) : '');
const MAX_PHOTOS = 400;

let ctx, root, master = '', galleries, editing, busy = false, notice = '';
const thumbs = new Map();

export function mountGalleries(element, context) {
  ctx = context;
  root = element;
  root.onclick = onClick;
  root.onchange = onChange;
  root.oninput = onInput;
  root.onkeydown = event => {
    if (event.key === 'Enter' && event.target.id === 'g-master') {event.preventDefault(); unlock();}
  };
  draw();
}

function say(text, error = false) {ctx.note(text, error);}

function draw() {
  if (!root?.isConnected) return;
  if (!master) {
    root.innerHTML = `<p class="note">고객별 비밀번호로 잠긴 사진 페이지를 만듭니다. 사진은 업로드 전에 이 브라우저에서 암호화되므로 공개 저장소에서도 비밀번호 없이는 볼 수 없습니다.</p>
      <div class="gallery-master"><label class="field">갤러리 마스터 비밀번호<input type="password" id="g-master" minlength="10" maxlength="256" autocomplete="off"></label>
      <button type="button" class="primary" data-g="unlock">갤러리 열기</button></div>
      <p class="note">처음 사용할 때 정한 비밀번호가 마스터 비밀번호가 됩니다. 모든 기기에서 같은 비밀번호로 갤러리를 편집하니 따로 잘 보관하세요. 잃어버려도 고객 비밀번호로 여는 고객 페이지는 계속 열립니다.</p>`;
    return;
  }
  if (editing) return drawEditor();
  if (!galleries) {
    root.innerHTML = '<p class="note">고객 갤러리를 불러오는 중입니다.</p>';
    loadList();
    return;
  }
  const date = value => value ? new Date(value).toLocaleDateString('ko-KR') : '';
  root.innerHTML = notice + `<div class="section-head"><p class="note">갤러리 사진은 원본이 아니라 긴 변 2560px로 줄여 올라갑니다. 사이트 전체 용량은 1GB를 넘지 않게 관리해 주세요.</p>
    <button type="button" data-g="new">새 고객 갤러리</button></div>
    <ul class="entry-list">${galleries.map(item => `<li class="manage-row" data-gid="${esc(item.id)}"><div class="row-content">
      ${item.locked ? `<span>잠긴 갤러리 · ${esc(item.id)}</span><span class="note">다른 마스터 비밀번호로 만든 갤러리입니다.</span>`
      : `<strong>${esc(item.manifest.title)}</strong><span class="note">${item.manifest.photos.length}장 · ${date(item.manifest.created)} 생성${item.manifest.expires ? ' · ' + esc(item.manifest.expires) + '까지' : ''}</span>`}
      </div><div class="row-controls">${item.locked ? '' : '<button type="button" data-g="edit">편집</button><button type="button" data-g="copy">링크 복사</button>'}<button type="button" data-g="delete">삭제</button></div></li>`).join('')
      || '<li class="note">아직 만든 고객 갤러리가 없습니다.</li>'}</ul>`;
}

async function loadList() {
  try {
    const folders = (await ctx.store().list('client')).filter(item => item.type === 'dir' && /^[a-f0-9]{16,32}$/.test(item.name));
    const list = [];
    for (const item of folders) {
      try {
        const record = JSON.parse(await ctx.store().readText(folder(item.name) + '/gallery.json'));
        try {
          const {raw,key} = await unwrapKey(record.owner, master);
          list.push({id:item.name, record, raw, key, manifest:await openJson(key, record.manifest)});
        } catch { list.push({id:item.name, record, locked:true}); }
      } catch { /* folder without a gallery file */ }
    }
    galleries = list.sort((a,b) => (b.manifest?.created ?? '').localeCompare(a.manifest?.created ?? ''));
    if (list.length && list.every(item => item.locked)) {
      say('마스터 비밀번호가 기존 갤러리와 다릅니다. 비밀번호를 다시 확인해 주세요.', true);
    }
  } catch (error) {
    galleries = [];
    say(error.message, true);
  }
  draw();
}

function drawEditor() {
  const g = editing, m = g.manifest;
  const isNew = !g.record;
  root.innerHTML = `<div class="section-head"><h3>${isNew ? '새 고객 갤러리' : esc(m.title)}</h3><button type="button" data-g="back">목록으로</button></div>
    <div class="field-grid">
      <label class="field">갤러리 이름 (고객에게 보입니다)<input data-gf="title" maxlength="120" value="${esc(m.title)}"></label>
      <label class="field">${isNew ? '고객 비밀번호' : '고객 비밀번호 바꾸기 (비워 두면 유지)'}<input data-gf="password" type="text" minlength="6" maxlength="120" autocomplete="off" value="${esc(g.password ?? '')}"></label>
      <label class="field">공개 마감일 (선택)<input data-gf="expires" type="date" value="${esc(m.expires)}"></label>
      <label class="field">셀렉 최대 장수 (0이면 제한 없음)<input data-gf="limit" type="number" min="0" max="999" value="${m.limit}"></label>
    </div>
    <label class="field">고객에게 남길 말<textarea data-gf="message" maxlength="1500">${esc(m.message)}</textarea></label>
    <label class="field inline"><input type="checkbox" data-gf="download"${m.download ? ' checked' : ''}>고객이 사진을 내려받을 수 있게 허용</label>
    <div class="section-head"><span class="note">${m.photos.length}장${g.pending.size ? ` · 새 사진 ${g.pending.size}장은 저장해야 올라갑니다` : ''}</span>
      <label class="upload">사진 추가<input type="file" accept="image/*,.heic,.heif" multiple data-g="upload"></label></div>
    <ul class="gallery-grid">${m.photos.map((photo,i) => `<li data-index="${i}"><img alt="" data-thumb="${esc(photo.n)}"><span>${esc(photo.name)}</span><button type="button" data-g="remove-photo" aria-label="${esc(photo.name)} 빼기">빼기</button></li>`).join('')}</ul>
    <div class="gallery-save"><button type="button" class="primary" data-g="save">${isNew ? '갤러리 만들기' : '갤러리 저장'}</button>
    ${isNew ? '' : `<span class="note">고객 링크: <a href="${esc(linkFor(g.id))}" target="_blank" rel="noopener">${esc(linkFor(g.id))}</a></span>`}</div>`;
  showThumbs();
}

async function showThumbs() {
  for (const img of root.querySelectorAll('img[data-thumb]')) {
    const n = img.dataset.thumb;
    if (!thumbs.has(n)) {
      const pending = editing.pending.get(n);
      thumbs.set(n, (async () => {
        const bytes = pending ? pending.thumbPlain : await openBytes(editing.key, await ctx.store().readBytes(folder(editing.id) + '/' + n + '-t.bin'));
        return URL.createObjectURL(new Blob([bytes], {type:pending?.thumbType ?? editing.manifest.photos.find(p => p.n === n)?.thumbType ?? 'image/webp'}));
      })().catch(() => ''));
    }
    thumbs.get(n).then(url => {if (url) img.src = url;});
  }
}

async function unlock() {
  const value = root.querySelector('#g-master').value;
  if (value.length < 10) return say('마스터 비밀번호는 10자 이상으로 정해 주세요.', true);
  master = value;
  galleries = undefined;
  draw();
}

async function startNew() {
  const {raw,key} = await newGalleryKey();
  editing = {id:hexId(10), raw, key, record:null, password:hexId(3), pending:new Map(), removed:[],
    manifest:{title:'', message:'', created:new Date().toISOString(), expires:'', download:true, limit:0, photos:[]}};
  draw();
}

function startEdit(item) {
  editing = {...item, manifest:structuredClone(item.manifest), password:'', pending:new Map(), removed:[]};
  editing.manifest.limit ??= 0;
  draw();
}

async function upload(input) {
  const files = [...input.files];
  input.value = '';
  if (editing.manifest.photos.length + files.length > MAX_PHOTOS) return say(`갤러리 하나에는 ${MAX_PHOTOS}장까지 넣을 수 있습니다.`, true);
  busy = true;
  const failures = [];
  for (const [index,file] of files.entries()) {
    say(`사진을 암호화하는 중입니다. ${index + 1} / ${files.length}`);
    try {
      const prepared = await galleryImages(file);
      const n = hexId(5);
      const fullPlain = new Uint8Array(await prepared.full.arrayBuffer());
      const thumbPlain = new Uint8Array(await prepared.thumb.arrayBuffer());
      editing.pending.set(n, {
        full:await sealBytes(editing.key, fullPlain), thumb:await sealBytes(editing.key, thumbPlain),
        thumbPlain, thumbType:prepared.thumb.type,
      });
      editing.manifest.photos.push({n, name:file.name.replace(/\.[^.]+$/, '').slice(0, 100) || 'photo-' + n,
        width:prepared.width, height:prepared.height, type:prepared.full.type, thumbType:prepared.thumb.type});
    } catch (error) {
      failures.push(file.name + ' · ' + error.message);
    }
  }
  busy = false;
  say(failures.length ? failures.join(' / ') : '사진을 암호화했습니다. 갤러리를 저장하면 올라갑니다.', Boolean(failures.length));
  draw();
}

async function save() {
  const g = editing, m = g.manifest;
  m.title = m.title.trim();
  if (!m.title) return say('갤러리 이름을 입력해 주세요.', true);
  if (!g.record && (g.password ?? '').length < 6) return say('고객 비밀번호를 6자 이상 입력해 주세요.', true);
  if (g.password && g.password.length < 6) return say('고객 비밀번호를 6자 이상 입력해 주세요.', true);
  if (!m.photos.length) return say('사진을 한 장 이상 넣어 주세요.', true);
  busy = true;
  try {
    const record = {
      v:1,
      client:g.password ? await wrapKey(g.raw, g.password) : g.record.client,
      owner:g.record?.owner ?? await wrapKey(g.raw, master),
      manifest:await sealJson(g.key, m),
    };
    const base = folder(g.id) + '/';
    const changes = [{path:base + 'gallery.json', content:JSON.stringify(record) + '\n'}];
    for (const [n,item] of g.pending) {
      if (!m.photos.some(photo => photo.n === n)) continue;
      changes.push({path:base + n + '.bin', content:item.full}, {path:base + n + '-t.bin', content:item.thumb});
    }
    for (const n of g.removed) changes.push({path:base + n + '.bin', remove:true}, {path:base + n + '-t.bin', remove:true});
    await ctx.store().commit(changes, (g.record ? 'Update' : 'Add') + ' a private client gallery', undefined,
      (done,total) => say(`고객 갤러리를 저장하고 있습니다. 파일 ${done + 1} / ${total}`));
    const password = g.password;
    const created = !g.record;
    editing = undefined;
    galleries = undefined;
    notice = '';
    if (password) {
      const link = linkFor(g.id, password);
      notice = `<div class="gallery-share"><strong>${created ? '갤러리를 만들었습니다.' : '비밀번호를 바꿨습니다.'}</strong>
        <p>고객 링크 <a href="${esc(linkFor(g.id))}" target="_blank" rel="noopener">${esc(linkFor(g.id))}</a> · 비밀번호 <code>${esc(password)}</code></p>
        <p class="note">비밀번호가 들어간 링크(바로 열림): <a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a></p>
        <button type="button" data-g="copy-text" data-text="${esc(`${m.title}\n${linkFor(g.id)}\n비밀번호: ${password}`)}">링크와 비밀번호 복사</button></div>`;
    }
    draw();
    say('고객 갤러리를 GitHub에 저장했습니다. 배포가 끝나는 1~2분 뒤부터 링크가 열립니다.');
  } catch (error) {
    say(error.message, true);
  } finally {
    busy = false;
  }
}

async function remove(item) {
  if (!confirm('이 고객 갤러리와 사진을 모두 삭제할까요? 고객 링크도 더 이상 열리지 않습니다.')) return;
  busy = true;
  try {
    const files = await ctx.store().list(folder(item.id));
    await ctx.store().commit(files.filter(file => file.type === 'file').map(file => ({path:file.path, remove:true})), 'Remove a private client gallery');
    galleries = galleries.filter(entry => entry.id !== item.id);
    say('고객 갤러리를 삭제했습니다.');
    draw();
  } catch (error) {
    say(error.message, true);
  } finally {
    busy = false;
  }
}

function copy(text) {
  navigator.clipboard?.writeText(text).then(() => say('복사했습니다.'), () => say(text));
}

function onClick(event) {
  const button = event.target.closest('[data-g]');
  if (!button || busy || button.tagName === 'INPUT') return;
  const action = button.dataset.g;
  if (!['copy','copy-text'].includes(action)) notice = '';
  const item = galleries?.find(entry => entry.id === button.closest('[data-gid]')?.dataset.gid);
  if (action === 'unlock') unlock();
  if (action === 'new') startNew();
  if (action === 'edit') startEdit(item);
  if (action === 'copy') copy(linkFor(item.id));
  if (action === 'copy-text') copy(button.dataset.text);
  if (action === 'delete') remove(item);
  if (action === 'save') save();
  if (action === 'back' && (!editing.pending.size || confirm('저장하지 않은 사진이 있습니다. 목록으로 돌아갈까요?'))) {editing = undefined; draw();}
  if (action === 'remove-photo') {
    const index = Number(button.closest('[data-index]').dataset.index);
    const [photo] = editing.manifest.photos.splice(index, 1);
    if (editing.pending.has(photo.n)) editing.pending.delete(photo.n);
    else editing.removed.push(photo.n);
    draw();
  }
}

function onInput(event) {
  const field = event.target.dataset.gf;
  if (!field || !editing) return;
  const value = event.target.type === 'checkbox' ? event.target.checked : event.target.type === 'number' ? Math.max(0, Math.min(999, event.target.valueAsNumber || 0)) : event.target.value;
  if (field === 'password') editing.password = value;
  else editing.manifest[field] = value;
}

function onChange(event) {
  if (event.target.dataset.g === 'upload' && event.target.files?.length && !busy) upload(event.target);
}
