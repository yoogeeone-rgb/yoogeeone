/* Private schedule: a month calendar inside the admin. Titles, times and notes are
   encrypted with the admin password and stored in archive/schedule.json; the public
   archive only gets the booked dates, which the Contact calendar marks. */
import {newGalleryKey, wrapKey, unwrapKey, sealJson, openJson} from './sealed.js';
import {parseSchedule} from './schedule.js';
import {googleLink, downloadIcs} from './calendar-export.js';

const FILE = 'archive/schedule.json';
const esc = value => String(value ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const pad = n => String(n).padStart(2, '0');
const iso = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const rid = () => crypto.randomUUID();

let ctx, root, events, key, raw, record, dirty = false, status = 'idle', month = new Date(), form = null, loading;
let press = null, drag = null, holdTimer = 0, flipTimer = 0, swallowClick = false, listening = false;

export const scheduleDirty = () => dirty;
export const scheduleCount = () => events?.length ?? null;

/* Booked dates only, for the public Contact calendar. */
export function publicEvents() {
  return [...new Set(events.map(event => event.date))].sort().map(date => ({id:'d-' + date, date}));
}

async function load() {
  try {
    record = JSON.parse(await ctx.store().readText(FILE));
  } catch (error) {
    if (error.status !== 404) throw error;
    // First use: move the old public events (with titles) into the private schedule.
    ({raw, key} = await newGalleryKey());
    events = ctx.legacyEvents().filter(event => event.date).map(event => ({id:rid(), date:event.date, time:'', title:event.title || '', memo:'', ...(event.source ? {source:event.source} : {})}));
    status = 'open';
    if (events.length || ctx.legacyEvents().some(event => event.title)) changed();
    return;
  }
  await unlock(ctx.secret());
}

async function unlock(password) {
  try {
    ({raw, key} = await unwrapKey(record.lock, password));
    events = (await openJson(key, record.data)).events;
    status = 'open';
    if (password !== ctx.secret() && ctx.secret()) changed(); // re-lock with the current admin password
  } catch {
    status = 'locked';
  }
}

/* Starts loading right after login, so old public titles are moved out even if the tab is never opened. */
export function prepareSchedule(context) {
  ctx = context;
  loading ??= load().catch(error => {status = 'error'; loading = undefined; ctx.note('일정을 불러오지 못했습니다. ' + error.message, true);});
  loading.then(() => ctx.loaded?.());
}

export function mountSchedule(element, context) {
  ctx = context;
  root = element;
  root.onclick = onClick;
  root.onchange = onChange;
  root.onpointerdown = event => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    const chip = event.target.closest('.cal-chip');
    if (chip) press = {id:chip.dataset.id, x:event.clientX, y:event.clientY, chip};
  };
  root.addEventListener('touchstart', event => {
    const chip = event.target.closest('.cal-chip');
    if (!chip || event.touches.length !== 1) return;
    const touch = event.touches[0];
    press = {id:chip.dataset.id, x:touch.clientX, y:touch.clientY, chip};
    holdTimer = setTimeout(() => { if (press) beginDrag(press.x, press.y); }, 260);
  }, {passive:true});
  listenOnce();
  root.onkeydown = event => {
    if (event.key === 'Enter' && event.target.id === 's-password') {event.preventDefault(); tryPassword();}
  };
  if (status === 'open' || status === 'locked') return draw();
  root.innerHTML = '<p class="note">일정을 여는 중입니다.</p>';
  loading ??= load().catch(error => {status = 'error'; root.innerHTML = `<p class="note">일정을 불러오지 못했습니다. ${esc(error.message)}</p>`; loading = undefined;});
  loading.then(() => {if (status !== 'error') draw();});
}

function changed() {
  dirty = true;
  ctx.setPublicEvents(publicEvents());
}

function draw() {
  if (!root?.isConnected) return;
  if (status === 'locked') {
    root.innerHTML = `<p class="note">이 일정은 다른 관리자 비밀번호로 잠겨 있습니다. 일정을 처음 만들 때 쓰던 관리자 비밀번호를 입력해 주세요.</p>
      <div class="gallery-master"><label class="field">일정 비밀번호<input type="password" id="s-password" autocomplete="off"></label><button type="button" class="primary" data-s="unlock">열기</button></div>`;
    return;
  }
  const y = month.getFullYear(), m = month.getMonth();
  const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate(), lead = first.getDay();
  const today = iso(new Date());
  const byDate = new Map();
  for (const event of [...events].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))) {
    if (!byDate.has(event.date)) byDate.set(event.date, []);
    byDate.get(event.date).push(event);
  }
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div class="cal-cell is-empty"></div>';
  for (let d = 1; d <= days; d++) {
    const date = `${y}-${pad(m + 1)}-${pad(d)}`;
    const list = byDate.get(date) || [];
    const dow = (lead + d - 1) % 7;
    cells += `<div class="cal-cell${date === today ? ' is-today' : ''}${dow === 0 ? ' is-sun' : dow === 6 ? ' is-sat' : ''}${form?.date === date ? ' is-selected' : ''}" data-s="day" data-date="${date}">
      <span class="cal-day">${d}</span>${list.map(event => `<button type="button" class="cal-chip${event.source === 'sheet' ? ' is-sheet' : ''}" data-s="edit" data-id="${esc(event.id)}" title="${esc(event.title)}">${event.time ? `<b>${esc(event.time)}</b> ` : ''}${esc(event.title || '(제목 없음)')}</button>`).join('')}</div>`;
  }
  const monthEvents = events.filter(event => event.date.startsWith(`${y}-${pad(m + 1)}`)).sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
  root.innerHTML = `<p class="note">일정 내용은 암호화되어 이 Admin에서만 보입니다. 홈페이지 Contact 달력에는 일정이 있는 날짜만 표시돼요.</p>
    <div class="cal-head"><div class="cal-nav">${btn('prev', '←', 'aria-label="지난 달"')}<h3>${y}년 ${m + 1}월</h3>${btn('next', '→', 'aria-label="다음 달"')}${btn('today', '오늘')}</div>${btn('add', '+ 일정 추가', 'class="primary"')}</div>
    <div class="cal-grid" role="grid" aria-label="${y}년 ${m + 1}월 일정"><div class="cal-dow">일</div><div class="cal-dow">월</div><div class="cal-dow">화</div><div class="cal-dow">수</div><div class="cal-dow">목</div><div class="cal-dow">금</div><div class="cal-dow">토</div>${cells}</div>
    ${form ? editor() : '<p class="note">날짜 칸을 누르면 그날 일정을 추가하고, 일정을 누르면 고칠 수 있어요.</p>'}
    <section class="export-bar"><div><strong>구글·맥 캘린더로 보내기</strong><p class="note">일정을 캘린더 파일(.ics)로 한 번에 내려받아요. 파일은 이 브라우저에서만 만들어지고 어디에도 올라가지 않아요. 같은 파일을 다시 가져와도 일정이 겹치지 않고 바뀐 내용으로 갱신돼요.</p></div>
    <div class="export-actions">${btn('export-upcoming', '오늘부터 일정 내보내기', 'class="primary"')}${btn('export-all', '전체 내보내기')}</div>
    <details><summary>가져오는 방법</summary><ol class="steps"><li><b>맥 캘린더</b>: 내려받은 파일을 더블클릭 → 넣을 캘린더 선택 → 확인</li><li><b>구글 캘린더 (PC)</b>: calendar.google.com → 오른쪽 위 ⚙ 설정 → 가져오기/내보내기 → 파일 선택 → 추가할 캘린더 선택 → 가져오기</li><li><b>일정 하나만</b>: 아래 목록의 "구글에 추가 ↗"를 누르면 구글 캘린더가 일정이 채워진 채로 열려요. 저장만 누르면 돼요.</li></ol></details></section>
    <h3>${m + 1}월 일정 ${monthEvents.length}개</h3>
    <ul class="entry-list">${monthEvents.map(event => `<li class="manage-row"><div class="row-content"><span class="cal-when">${esc(event.date.slice(5).replace('-', '.'))}${event.time ? ' ' + esc(event.time) : ''}</span><strong>${esc(event.title || '(제목 없음)')}</strong>${event.memo ? `<span class="note">${esc(event.memo)}</span>` : ''}${event.source === 'sheet' ? '<span class="tag">시트</span>' : ''}</div><div class="row-controls"><a class="button-link small" href="${esc(googleLink(event))}" target="_blank" rel="noopener" title="구글 캘린더에 이 일정 추가">구글에 추가 ↗</a>${btn('edit', '수정', `data-id="${esc(event.id)}"`)}${btn('delete', '삭제', `data-id="${esc(event.id)}"`)}</div></li>`).join('') || '<li class="note">이번 달 일정이 없습니다.</li>'}</ul>
    <details><summary>Google Sheets 일정 가져오기</summary><p class="note">날짜와 일정 열이 있는 CSV를 사용하세요. 날짜 형식은 YYYY-MM-DD입니다. 시트에서 가져온 일정만 새로 바뀝니다.</p><div class="field-grid">
    <label class="field">게시한 Google Sheets CSV 링크<input type="url" id="s-sheet-url" maxlength="1500"></label>${btn('sheet-link', '링크로 가져오기')}</div>
    <label class="upload">CSV 파일 선택<input type="file" id="s-sheet-file" accept=".csv,text/csv"></label></details>`;
  if (form) root.querySelector('#s-title')?.focus();
}

const btn = (action, label, attrs = '') => `<button type="button" data-s="${action}" ${attrs}>${esc(label)}</button>`;

function editor() {
  const isNew = !events.some(event => event.id === form.id);
  return `<div class="cal-editor"><h3>${isNew ? '새 일정' : '일정 수정'}</h3><div class="field-grid">
    <label class="field">날짜<input type="date" id="s-date" value="${esc(form.date)}" required></label>
    <label class="field">시간 (선택)<input type="time" id="s-time" value="${esc(form.time)}"></label></div>
    <label class="field">제목<input id="s-title" maxlength="140" value="${esc(form.title)}" placeholder="예: 김OO 님 프로필 촬영"></label>
    <label class="field">메모 (선택)<textarea id="s-memo" maxlength="600">${esc(form.memo)}</textarea></label>
    <div class="editor-actions">${btn('save', isNew ? '추가' : '저장', 'class="primary"')}${btn('cancel', '취소')}${isNew ? '' : btn('delete', '삭제', `data-id="${esc(form.id)}"`)}${isNew || !form.date ? '' : `<a class="button-link" href="${esc(googleLink(form))}" target="_blank" rel="noopener">구글 캘린더에 추가 ↗</a>`}</div></div>`;
}

function readForm() {
  return {date:root.querySelector('#s-date').value, time:root.querySelector('#s-time').value,
    title:root.querySelector('#s-title').value.trim(), memo:root.querySelector('#s-memo').value.trim()};
}

async function tryPassword() {
  const value = root.querySelector('#s-password')?.value;
  if (!value) return;
  await unlock(value);
  if (status === 'locked') ctx.note('비밀번호가 맞지 않습니다.', true);
  draw();
}

function onClick(event) {
  if (swallowClick) return;
  const target = event.target.closest('[data-s]');
  if (!target) return;
  const action = target.dataset.s;
  if (action === 'unlock') return tryPassword();
  if (action === 'prev' || action === 'next') {month = new Date(month.getFullYear(), month.getMonth() + (action === 'prev' ? -1 : 1), 1); return draw();}
  if (action === 'today') {month = new Date(); return draw();}
  if (action === 'add') {form = {id:rid(), date:iso(new Date()) < iso(new Date(month.getFullYear(), month.getMonth(), 1)) ? iso(new Date(month.getFullYear(), month.getMonth(), 1)) : iso(new Date()), time:'', title:'', memo:''}; return draw();}
  if (action === 'day') {form = {id:rid(), date:target.dataset.date, time:'', title:'', memo:''}; return draw();}
  if (action === 'edit') {form = {...events.find(item => item.id === target.dataset.id)}; return draw();}
  if (action === 'cancel') {form = null; return draw();}
  if (action === 'save') {
    const values = readForm();
    if (!/^\d{4}-\d\d-\d\d$/.test(values.date)) return ctx.note('날짜를 입력해 주세요.', true);
    if (!values.title) return ctx.note('일정 제목을 입력해 주세요.', true);
    const index = events.findIndex(item => item.id === form.id);
    const next = {...(index >= 0 ? events[index] : {}), id:form.id, ...values};
    if (index >= 0) events[index] = next; else events.push(next);
    month = new Date(Number(values.date.slice(0, 4)), Number(values.date.slice(5, 7)) - 1, 1);
    form = null;
    changed();
    ctx.note('일정을 저장했습니다. 홈페이지에 반영하면 GitHub에 암호화되어 저장됩니다.');
    return draw();
  }
  if (action === 'delete') {
    const item = events.find(entry => entry.id === target.dataset.id);
    if (!item || !confirm(`${item.date} ${item.title} 일정을 삭제할까요?`)) return;
    events = events.filter(entry => entry !== item);
    form = null;
    changed();
    return draw();
  }
  if (action === 'export-upcoming' || action === 'export-all') {
    const today = iso(new Date());
    const list = events.filter(item => action === 'export-all' || item.date >= today)
      .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
    if (!list.length) return ctx.note('내보낼 일정이 없습니다.', true);
    downloadIcs(list, `yoogeeone-schedule-${today.replaceAll('-', '')}${action === 'export-all' ? '-all' : ''}.ics`);
    return ctx.note(`일정 ${list.length}개를 캘린더 파일로 내려받았습니다. 맥은 파일을 더블클릭, 구글은 설정 → 가져오기에서 올리면 돼요.`);
  }
  if (action === 'sheet-link') return importSheet(() => ctx.readCalendar(root.querySelector('#s-sheet-url').value.trim()));
}

function onChange(event) {
  const input = event.target;
  if (input.id === 's-sheet-file' && input.files?.length) {
    importSheet(async () => {
      const file = input.files[0];
      if (file.size > 256 * 1024) throw Error('CSV는 256 KB까지 읽을 수 있습니다.');
      return file.text();
    });
  }
}

async function importSheet(read) {
  try {
    const next = parseSchedule(await read());
    const manual = events.filter(item => item.source !== 'sheet');
    if (next.length + manual.length > 400) throw Error('일정은 400개까지 저장할 수 있습니다.');
    events = [...manual, ...next.map(item => ({id:rid(), date:item.date, time:'', title:item.title, memo:'', source:'sheet'}))];
    changed();
    ctx.note(`시트에서 일정 ${next.length}개를 가져왔습니다. 홈페이지에 반영하면 저장됩니다.`);
    draw();
  } catch (error) {
    ctx.note(error.message, true);
  }
}

/* The encrypted schedule file to commit with the next publish. */
export async function scheduleChanges() {
  if (!dirty || status !== 'open') return [];
  const lock = ctx.secret() ? await wrapKey(raw, ctx.secret()) : record.lock;
  const content = JSON.stringify({v:1, lock, data:await sealJson(key, {events})}) + '\n';
  return [{path:FILE, content}];
}

export function scheduleSaved() {
  dirty = false;
}

/* Drag an event onto another day (mouse: press and move; touch: press and hold, then move).
   Hovering the ← / → buttons while dragging turns the month. */
function beginDrag(x, y) {
  const chip = root.querySelector(`.cal-chip[data-id="${CSS.escape(press.id)}"]`) || press.chip;
  const box = chip.getBoundingClientRect();
  const ghost = chip.cloneNode(true);
  ghost.classList.add('cal-ghost');
  Object.assign(ghost.style, {width:box.width + 'px', left:box.left + 'px', top:box.top + 'px'});
  document.body.append(ghost);
  chip.classList.add('is-dragging');
  document.body.classList.add('is-sorting');
  drag = {id:press.id, ghost, dx:x - box.left, dy:y - box.top, over:null};
  navigator.vibrate?.(8);
}

function dragTo(x, y) {
  drag.ghost.style.left = x - drag.dx + 'px';
  drag.ghost.style.top = y - drag.dy + 'px';
  const under = document.elementFromPoint(x, y);
  const cell = under?.closest('.cal-cell[data-date]');
  if (cell !== drag.over) {
    drag.over?.classList.remove('is-drop');
    cell?.classList.add('is-drop');
    drag.over = cell || null;
  }
  const flip = under?.closest('[data-s="prev"],[data-s="next"]');
  if (flip && !flipTimer) {
    flipTimer = setTimeout(() => {
      flipTimer = 0;
      if (!drag) return;
      month = new Date(month.getFullYear(), month.getMonth() + (flip.dataset.s === 'prev' ? -1 : 1), 1);
      drag.over = null;
      draw();
      root.querySelector(`.cal-chip[data-id="${CSS.escape(drag.id)}"]`)?.classList.add('is-dragging');
    }, 550);
  } else if (!flip && flipTimer) {
    clearTimeout(flipTimer);
    flipTimer = 0;
  }
}

function endDrag(cancelled) {
  clearTimeout(holdTimer);
  press = null;
  if (!drag) return;
  clearTimeout(flipTimer);
  flipTimer = 0;
  const {id, ghost, over} = drag;
  drag = null;
  ghost.remove();
  document.body.classList.remove('is-sorting');
  swallowClick = true;
  setTimeout(() => { swallowClick = false; }, 0);
  const item = events.find(entry => entry.id === id);
  if (!cancelled && item && over && over.dataset.date !== item.date) {
    const from = item.date;
    item.date = over.dataset.date;
    if (form?.id === id) form.date = item.date;
    changed();
    ctx.note(`${item.title || '일정'}: ${from.slice(5).replace('-', '.')} → ${item.date.slice(5).replace('-', '.')}로 옮겼습니다. 홈페이지에 반영하면 저장됩니다.`);
  }
  draw();
}

function listenOnce() {
  if (listening) return;
  listening = true;
  addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    if (press && !drag && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) beginDrag(event.clientX, event.clientY);
    if (drag) { event.preventDefault(); dragTo(event.clientX, event.clientY); }
  });
  addEventListener('pointerup', event => { if (event.pointerType !== 'touch') endDrag(false); });
  addEventListener('touchmove', event => {
    const touch = event.touches[0];
    if (press && !drag && Math.hypot(touch.clientX - press.x, touch.clientY - press.y) > 10) { clearTimeout(holdTimer); press = null; }
    if (drag) { event.preventDefault(); dragTo(touch.clientX, touch.clientY); }
  }, {passive:false});
  addEventListener('touchend', () => endDrag(false));
  addEventListener('touchcancel', () => endDrag(true));
  addEventListener('keydown', event => { if (drag && event.key === 'Escape') endDrag(true); });
}

/* Events from today for the dashboard; null while the schedule is locked or loading. */
export function upcomingEvents(days = 14) {
  if (status !== 'open' || !events) return null;
  const from = iso(new Date());
  const until = iso(new Date(Date.now() + days * 86400000));
  return events.filter(event => event.date >= from && event.date <= until)
    .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
}
export const scheduleState = () => status;
