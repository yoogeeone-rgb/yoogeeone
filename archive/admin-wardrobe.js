/* Admin editor for guide pages built from a JSON file: the wardrobe guide (/costume)
   and the pose ideas (/poses). On publish the page is rebuilt from the data. */
import {buildPage, wardrobeIssue} from '/costume/wardrobe-render.js?v=3';
import {prepareLook} from './image-tools.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const rid = () => crypto.randomUUID().slice(0, 8);
const focusOptions = [['50% 20%','위쪽'],['50% 35%','조금 위'],['50% 50%','가운데'],['50% 70%','아래쪽']];

export function createGuideEditor({data:DATA, page:PAGE, pageUrl:PAGE_URL, photoDir:PHOTO_DIR, name:NAME}) {
let ctx, root, data, dirty = false, tab = 'common', open = '', loading;
const pending = new Map(), urls = new Map();

const wardrobeDirty = () => dirty;
const wardrobeReady = () => Boolean(data);

async function load() {
  loading ??= ctx.store().readText(DATA).then(text => {data = JSON.parse(text); if (tab === 'common' && data.categories[0]) tab = 0;},
    error => {loading = undefined; throw error;});
  return loading;
}

function mountWardrobe(element, context) {
  ctx = context;
  root = element;
  root.onclick = onClick;
  root.oninput = onInput;
  root.onchange = onChange;
  if (data) return draw();
  root.innerHTML = '<p class="note">의상 가이드를 불러오는 중입니다.</p>';
  load().then(() => {draw(); ctx.preview();}, error => {root.innerHTML = `<p class="note">의상 가이드를 불러오지 못했습니다. ${esc(error.message)}</p>`;});
}

const cat = () => typeof tab === 'number' ? data.categories[tab] : null;
const photoUrl = path => urls.get(path) ?? path;
const field = (label, path, value, extra = '') => `<label class="field">${esc(label)}<input data-wf="${path}" value="${esc(value)}" ${extra}></label>`;
const area = (label, path, value, max = 800) => `<label class="field">${esc(label)}<textarea data-wf="${path}" maxlength="${max}">${esc(value)}</textarea></label>`;
const btn = (action, label, attrs = '') => `<button type="button" data-w="${action}" ${attrs}>${esc(label)}</button>`;

function draw() {
  if (!root?.isConnected || !data) return;
  const tabs = data.categories.map((c, i) => `<button type="button" data-w="tab" data-i="${i}" aria-pressed="${tab === i}">${esc(c.name)} <span>${c.groups.reduce((s, g) => s + g.items.length, 0)}</span></button>`).join('');
  root.innerHTML = `<p class="note">고친 내용은 오른쪽 미리보기에 바로 보이고, 홈페이지에 반영을 누르면 <a href="${PAGE_URL}" target="_blank" rel="noopener">${esc(NAME)} 페이지 ↗</a>에 저장됩니다.</p>
    <div class="w-tabs">${btn('tab', '공통 안내', `data-i="common" aria-pressed="${tab === 'common'}"`)}${tabs}${btn('add-cat', '+ 카테고리')}</div>
    ${tab === 'common' ? common() : category()}`;
}

function common() {
  return `<div class="field-grid">${field('페이지 제목', 'title', data.title, 'maxlength="40"')}</div>${area('소개 문구', 'intro', data.intro, 300)}
    <h3>모든 촬영 공통 준비물</h3><ul class="entry-list">${data.common.map((c, i) => `<li class="manage-row"><div class="row-content">${field('제목', `common.${i}.title`, c.title, 'maxlength="40"')}${field('설명', `common.${i}.text`, c.text, 'maxlength="200"')}</div><div class="row-controls">${btn('del-common', '삭제', `data-i="${i}"`)}</div></li>`).join('')}</ul>${btn('add-common', '+ 준비물 추가')}`;
}

function category() {
  const c = cat();
  const index = data.categories.indexOf(c);
  let n = 0;
  const groups = c.groups.map((g, gi) => {
    const header = c.groups.length > 1 || g.title || g.desc
      ? `<div class="w-group-head">${field('묶음 이름', `c.groups.${gi}.title`, g.title, 'maxlength="40"')}${field('묶음 설명', `c.groups.${gi}.desc`, g.desc, 'maxlength="160"')}${c.groups.length > 1 ? btn('del-group', '묶음 삭제', `data-g="${gi}"`) : ''}</div>` : '';
    const cards = g.items.map((item, ii) => {
      n++;
      const card = `<li class="card w-card${open === item.id ? ' is-open' : ''}" data-g="${gi}" data-i="${ii}">
        <div class="w-visual">${item.photo ? `<img src="${esc(photoUrl(item.photo))}" alt="" loading="lazy" style="object-position:${esc(item.focus)}">` : `<span class="w-swatch">${(item.colors || []).map(col => `<i style="background:${esc(col)}"></i>`).join('')}</span>`}</div>
        <span class="card-number">${n}</span>${item.photo ? '' : '<span class="card-badges"><span class="badge muted">사진 없음</span></span>'}
        <span class="w-name">${esc(item.name)}</span>
        <div class="card-actions">${btn('edit-item', open === item.id ? '닫기' : '편집', `data-g="${gi}" data-i="${ii}"`)}${btn('del-item', '삭제', `data-g="${gi}" data-i="${ii}"`)}</div></li>`;
      return card + (open === item.id ? editor(item, gi, ii, g.items.length) : '');
    }).join('');
    return `<section class="w-group">${header}<ul class="card-grid">${cards}</ul>${btn('add-item', '+ 의상 추가', `data-g="${gi}"`)}</section>`;
  }).join('');
  return `<div class="field-grid">${field('카테고리 이름', 'c.name', c.name, 'maxlength="30"')}${field('영문 이름', 'c.en', c.en, 'maxlength="40"')}
    ${field('주소 (영문 소문자, 예: actor)', 'c.id', c.id, 'maxlength="30" autocapitalize="off" spellcheck="false"')}<p class="note">링크: yoogeeone.kr${PAGE_URL}#${esc(c.id)}</p></div>
    ${area('설명', 'c.lead', c.lead, 400)}
    <h3>핵심 포인트</h3><ul class="entry-list">${c.keys.map((k, i) => `<li class="manage-row"><div class="row-content">${field('제목', `c.keys.${i}.label`, k.label, 'maxlength="20"')}${field('내용', `c.keys.${i}.text`, k.text, 'maxlength="80"')}</div><div class="row-controls">${btn('del-key', '삭제', `data-i="${i}"`)}</div></li>`).join('')}</ul>${c.keys.length < 4 ? btn('add-key', '+ 포인트 추가') : ''}
    <h3>의상</h3><p class="note">카드의 편집을 눌러 사진·설명·출처를 바꿀 수 있습니다.</p>${groups}${btn('add-group', '+ 묶음 추가')}
    <h3>피하세요</h3>${area('한 줄에 하나씩', 'c.avoid', c.avoid.join('\n'), 600)}
    <div class="field-grid">${field('팁 제목', 'c.tipTitle', c.tipTitle, 'maxlength="20"')}</div>${area('팁 내용', 'c.tip', c.tip, 500)}
    <div class="editor-actions">${btn('cat-left', '← 앞으로', index ? '' : 'disabled')}${btn('cat-right', '뒤로 →', index < data.categories.length - 1 ? '' : 'disabled')}${btn('del-cat', '이 카테고리 삭제')}</div>`;
}

function editor(item, gi, ii, count) {
  const base = `c.groups.${gi}.items.${ii}`;
  const cr = item.credit || {};
  const own = !cr.text;
  return `<li class="card-editor" data-g="${gi}" data-i="${ii}"><div class="editor-preview">${item.photo ? `<img src="${esc(photoUrl(item.photo))}" alt="" style="aspect-ratio:4/5;object-fit:cover;object-position:${esc(item.focus)}">` : '<p class="note">사진이 없으면 아래 두 색상으로 표시됩니다.</p>'}
    <label class="upload">${item.photo ? '사진 교체' : '사진 올리기'}<input type="file" accept="image/*,.heic,.heif" data-wupload="${gi}.${ii}"></label>
    ${item.photo ? btn('del-photo', '사진 빼기', `data-g="${gi}" data-i="${ii}"`) : ''}</div>
    <div><div class="field-grid">${field('이름', `${base}.name`, item.name, 'maxlength="40"')}${field('용도 (작은 글씨)', `${base}.label`, item.label, 'maxlength="30"')}</div>
    ${area('설명', `${base}.text`, item.text, 300)}
    <div class="field-grid"><label class="field">사진 위치<select data-wf="${base}.focus">${focusOptions.map(([v, l]) => `<option value="${v}"${v === item.focus ? ' selected' : ''}>${l}</option>`).join('')}${focusOptions.some(([v]) => v === item.focus) ? '' : `<option value="${esc(item.focus)}" selected>지금 설정</option>`}</select></label>
    <div class="color-row">${field('색상 1', `${base}.colors.0`, item.colors?.[0] || '#e6e3dc', 'type="color"')}${field('색상 2', `${base}.colors.1`, item.colors?.[1] || '#c9c6bf', 'type="color"')}</div></div>
    <details${own ? '' : ' open'}><summary>사진 출처 ${own ? '(비워 두면 Photo — YOOGEEONE)' : ''}</summary><div class="field-grid">
    ${field('출처 이름 (작가·브랜드)', `${base}.credit.text`, cr.text, 'maxlength="80"')}${field('원본 링크', `${base}.credit.url`, cr.url, 'type="url" maxlength="400"')}
    ${field('라이선스 (예: CC BY 2.0)', `${base}.credit.license`, cr.license, 'maxlength="30"')}${field('라이선스 링크', `${base}.credit.licenseUrl`, cr.licenseUrl, 'type="url" maxlength="200"')}
    ${field('메모', `${base}.credit.note`, cr.note, 'maxlength="60"')}</div></details>
    <div class="editor-actions">${btn('item-left', '← 앞으로', `data-g="${gi}" data-i="${ii}"${ii ? '' : ' disabled'}`)}${btn('item-right', '뒤로 →', `data-g="${gi}" data-i="${ii}"${ii < count - 1 ? '' : ' disabled'}`)}${btn('edit-item', '닫기', `data-g="${gi}" data-i="${ii}"`)}</div></div></li>`;
}

function changed(redraw = false) {
  dirty = true;
  ctx.mark();
  if (redraw) draw();
}

function target(path) {
  const parts = path.split('.');
  let object = data;
  if (parts[0] === 'c') {parts.shift(); object = cat();}
  while (parts.length > 1) {
    const key = parts.shift();
    if (object[key] == null) object[key] = /^\d+$/.test(parts[0]) ? [] : {};
    object = object[key];
  }
  return [object, parts[0]];
}

function onInput(event) {
  const path = event.target.dataset.wf;
  if (!path) return;
  let value = event.target.value;
  const [object, key] = target(path);
  if (path === 'c.avoid') value = value.split('\n').map(line => line.trim()).filter(Boolean);
  if (path === 'c.id') value = value.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30);
  object[key] = value;
  if (path.endsWith('.credit.text') || path.endsWith('.focus')) return changed(true);
  changed();
}

function onChange(event) {
  const input = event.target;
  if (input.dataset.wf && input.tagName === 'SELECT') return;
  if (input.dataset.wupload && input.files?.length) upload(input);
}

async function upload(input) {
  const [gi, ii] = input.dataset.wupload.split('.').map(Number);
  const item = cat().groups[gi].items[ii];
  ctx.note('사진을 웹용으로 줄이고 있습니다.');
  try {
    const file = await prepareLook(input.files[0]);
    const path = `${PHOTO_DIR}/${cat().id}-${rid()}.${file.type === 'image/webp' ? 'webp' : 'jpg'}`;
    pending.set(path, file);
    urls.set(path, URL.createObjectURL(file));
    item.photo = path;
    item.focus ||= '50% 35%';
    changed(true);
    ctx.note('사진을 넣었습니다. 홈페이지에 반영하면 저장됩니다.');
  } catch (error) {
    ctx.note(error.message, true);
  } finally {
    input.value = '';
  }
}

function onClick(event) {
  const button = event.target.closest('[data-w]');
  if (!button || button.disabled) return;
  const action = button.dataset.w, c = cat();
  const g = Number(button.dataset.g), i = Number(button.dataset.i);
  const items = c?.groups[g]?.items;
  if (action === 'tab') {tab = button.dataset.i === 'common' ? 'common' : i; open = ''; draw(); return ctx.preview();}
  if (action === 'add-cat') {
    const id = 'new-' + rid().slice(0, 4);
    data.categories.push({id, en:'New Shoot', name:'새 카테고리', lead:'', keys:[], groups:[{title:'', desc:'', items:[]}], avoid:[], tipTitle:'현장 팁', tip:''});
    tab = data.categories.length - 1;
    return changed(true);
  }
  if (action === 'del-cat') {
    if (!confirm(`${c.name} 카테고리와 의상 ${c.groups.reduce((s, x) => s + x.items.length, 0)}벌을 삭제할까요?`)) return;
    data.categories.splice(tab, 1);
    tab = data.categories.length ? 0 : 'common';
    return changed(true);
  }
  if (action === 'cat-left' || action === 'cat-right') {
    const to = tab + (action === 'cat-left' ? -1 : 1);
    [data.categories[tab], data.categories[to]] = [data.categories[to], data.categories[tab]];
    tab = to;
    return changed(true);
  }
  if (action === 'add-common') {data.common.push({title:'', text:''}); return changed(true);}
  if (action === 'del-common') {data.common.splice(i, 1); return changed(true);}
  if (action === 'add-key') {c.keys.push({label:'', text:''}); return changed(true);}
  if (action === 'del-key') {c.keys.splice(i, 1); return changed(true);}
  if (action === 'add-group') {c.groups.push({title:'새 묶음', desc:'', items:[]}); return changed(true);}
  if (action === 'del-group') {
    if (c.groups[g].items.length && !confirm('이 묶음과 안의 의상을 삭제할까요?')) return;
    c.groups.splice(g, 1);
    return changed(true);
  }
  if (action === 'add-item') {
    const item = {id:`${c.id}-${rid()}`, name:'새 의상', label:'', text:'', colors:['#e6e3dc', '#c9c6bf'], photo:'', focus:'50% 35%', credit:null};
    items.push(item);
    open = item.id;
    return changed(true);
  }
  if (action === 'edit-item') {open = open === items[i].id ? '' : items[i].id; return draw();}
  if (action === 'del-item') {
    if (!confirm(`${items[i].name}을(를) 삭제할까요?`)) return;
    items.splice(i, 1);
    return changed(true);
  }
  if (action === 'item-left' || action === 'item-right') {
    const to = i + (action === 'item-left' ? -1 : 1);
    [items[i], items[to]] = [items[to], items[i]];
    return changed(true);
  }
  if (action === 'del-photo') {items[i].photo = ''; items[i].credit = null; return changed(true);}
}

/* Drag-and-drop reorder from the admin's card grid. */
function moveWardrobeItem(g, from, to) {
  const items = cat()?.groups[g]?.items;
  if (!items || from === to || to < 0 || to >= items.length) return draw();
  const [item] = items.splice(from, 1);
  items.splice(to, 0, item);
  changed(true);
}

/* What the live preview shows: draft data plus temporary addresses for new photos. */
function wardrobePreviewMessage() {
  if (!data) return null;
  return {kind:'yoogeeone-wardrobe-preview', data, photos:Object.fromEntries(urls), focus:typeof tab === 'number' ? cat()?.id ?? '' : ''};
}

const wardrobeProblem = () => data && dirty ? wardrobeIssue(data) : '';

/* Files to commit with the next publish. */
async function wardrobeChanges() {
  if (!data || !dirty) return [];
  const clean = structuredClone(data);
  for (const c of clean.categories) {
    for (const g of c.groups) for (const item of g.items) {
      if (item.credit && !Object.values(item.credit).some(Boolean)) item.credit = null;
    }
  }
  const template = await ctx.store().readText(PAGE);
  const used = new Set(clean.categories.flatMap(c => c.groups.flatMap(g => g.items.map(item => item.photo))));
  return [
    {path:DATA, content:JSON.stringify(clean, null, 1) + '\n'},
    {path:PAGE, content:buildPage(template, clean)},
    ...[...pending].filter(([path]) => used.has(path)).map(([path, file]) => ({path, content:file})),
  ];
}

function wardrobeSaved() {
  dirty = false;
  pending.clear();
}

  return {mount:mountWardrobe, previewMessage:wardrobePreviewMessage, changes:wardrobeChanges, saved:wardrobeSaved,
    problem:wardrobeProblem, moveItem:moveWardrobeItem, dirty:wardrobeDirty};
}
