import {applyTheme,normalize,arrange} from './model.js?v=13';
import {seriesPath} from './seo.js';

const archive = document.querySelector('#portfolio');
const grid = document.querySelector('.photo-grid');
const filters = document.querySelector('.filters');
const viewer = document.querySelector('.viewer');
const contact = document.querySelector('.contact');
const modal = document.querySelector('.contact-content');
const large = document.querySelector('[data-large]');
let state, shown = [], series, group = '', selected = 0, trigger, dragFrom, month = new Date();
const parameters = new URLSearchParams(location.search);
let seriesId = parameters.get('series') || document.documentElement.dataset.series || '';
const previewMode = parameters.has('preview') && window.parent !== window;
const projectHref = id => previewMode ? '/?preview=1&series=' + encodeURIComponent(id) : seriesPath(id);
group = parameters.get('category') || '';
const number = i => String(i).padStart(2,'0');
const create = (tag,text,classes) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (classes) element.className = classes;
  return element;
};

function renderNavigation() {
  const nav = document.querySelector('.site-nav');
  nav.replaceChildren(...state.links.map(item=>{
    const link = create(item.id === 'contact' ? 'button' : 'a',item.label);
    if (item.id === 'contact') {
      link.type = 'button';
      link.dataset.contact = '';
    } else if (item.id === 'portfolio') {
      link.href = '/#portfolio';
      link.setAttribute('aria-current','page');
    } else {
      link.href = state.contact.instagram;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    return link;
  }));
  const brand = document.querySelector('[data-brand]');
  brand.setAttribute('aria-label',state.brand + ' Portfolio');
  brand.dataset.textLogo = String(!state.logo);
  brand.querySelector('span').textContent = state.brand;
  brand.href = '/#portfolio';
  document.querySelector('[data-credit]').textContent = '© ' + new Date().getFullYear() + ' ' + state.brand;
}

function filteringButton(id,label,count) {
  const button = create('button',label);
  button.type = 'button';
  button.dataset.filter = id;
  button.setAttribute('aria-pressed',String(group === id));
  button.append(' ',create('span','(' + count + ')'));
  return button;
}

function showArchive() {
  series = state.projects.find(project=>project.id === seriesId);
  const photos = series?.photos ?? state.photos;
  if (!state.categories.some(category=>category.id === group)) group = '';
  shown = photos.filter(photo=>!group || photo.category === group);
  document.title = state.brand + ' — ' + (series?.title ?? state.title);
  archive.querySelector('h1').textContent = series?.title ?? state.title;
  document.querySelector('[data-count]').textContent = photos.length + (photos.length === 1 ? ' frame' : ' frames');
  document.querySelector('[data-location]').textContent = state.location;
  document.querySelector('[data-intro]').textContent = series?.description || state.intro;
  const collection = series ? [] : state.projects.filter(project => !project.unlisted).map(project => {
    const link = create('a',project.title);
    link.href = projectHref(project.id);
    return link;
  });
  const guide = Boolean(series?.guide);
  const groups = guide ? [] : state.categories.map(category=>filteringButton(category.id,category.name,photos.filter(photo=>photo.category === category.id).length));
  filters.replaceChildren(...(guide ? [] : [filteringButton('','All',photos.length)]),...groups,...collection);
  if (series && !series.unlisted) {
    const all = create('a','← Archive','series-reset');
    all.href = '/';
    filters.prepend(all);
  }
  grid.dataset.layout = guide ? 'guide' : state.theme.layout;
  const cards = shown.map((photo,index)=>{
    const figure = create('figure','', 'photo-card');
    figure.setAttribute('role','listitem');
    const button = create('button');
    button.type = 'button';
    button.dataset.frame = String(index);
    button.setAttribute('aria-label',photo.alt || '사진 ' + (index+1) + ' 확대');
    const image = create('img');
    image.width = photo.width;
    image.height = photo.height;
    image.alt = photo.alt || '';
    image.loading = index < 4 ? 'eager' : 'lazy';
    image.decoding = 'async';
    image.src = photo.thumb || photo.full;
    if (photo.srcset) {
      image.srcset = photo.srcset.split(', ').map(entry=>{
        const [path,size] = entry.split(' ');
        return path + ' ' + size;
      }).join(', ');
      image.sizes = '(max-width:820px) ' + Math.round(100/state.theme.mobileColumns) + 'vw, ' + Math.round(100/state.theme.columns) + 'vw';
    }
    button.append(image);
    figure.append(button);
    if (guide) figure.prepend(create('span',number(index+1),'guide-number'));
    if ((guide || state.theme.captions) && photo.caption) figure.append(create('figcaption',photo.caption));
    return figure;
  });
  placeCards(cards);
  const empty = document.querySelector('.empty');
  empty.hidden = Boolean(shown.length);
  if (!shown.length) empty.textContent = '표시할 사진이 없습니다.';
}

/* "원본 비율 연속 열": fill columns in reading order. Each photo goes into the shortest
   column, so the first row reads 1, 2, 3 … from left to right and pinned positions hold. */
const phone = matchMedia('(max-width:820px)');
function placeCards(cards) {
  if (grid.dataset.layout !== 'masonry') return grid.replaceChildren(...cards);
  const count = Math.max(1, phone.matches ? state.theme.mobileColumns : state.theme.columns);
  const columns = Array.from({length:count}, () => {
    const column = create('div', '', 'masonry-col');
    column.setAttribute('role', 'none');
    return column;
  });
  const heights = new Array(count).fill(0);
  for (const card of cards) {
    const image = card.querySelector('img');
    const ratio = image.height / image.width || 1.33;
    const target = heights.indexOf(Math.min(...heights));
    columns[target].append(card);
    heights[target] += ratio + 0.06 + (card.querySelector('figcaption') ? 0.12 : 0);
  }
  grid.replaceChildren(...columns);
}
phone.addEventListener('change', () => { if (state) showArchive(); });

function showPhoto(index) {
  if (!shown.length) return;
  selected = (shown.length + index) % shown.length;
  const photo = shown[selected];
  large.src = photo.full;
  large.alt = photo.alt;
  const caption = viewer.querySelector('.viewer-caption');
  caption.textContent = photo.caption;
  caption.hidden = !photo.caption;
  viewer.querySelector('.viewer-counter').textContent = number(selected+1) + ' / ' + number(shown.length);
  viewer.querySelectorAll('.prev,.next').forEach(button=>button.disabled = shown.length < 2);
  const match = !series && state.projects.find(item=>!item.unlisted && item.photos.some(candidate=>candidate.full === photo.full));
  const link = viewer.querySelector('[data-series]');
  link.hidden = !match;
  if (match) link.href = projectHref(match.id);
  track('photo/' + photo.id, photo.alt || photo.caption.slice(0,60) || 'photo');
}

/* GoatCounter: counts page views and which photographs are opened. */
function track(path, title) {
  if (!previewMode && state.analytics) window.goatcounter?.count?.({path, title, event:true});
}
function startAnalytics() {
  if (previewMode || !state.analytics || document.querySelector('script[data-goatcounter]')) return;
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://gc.zgo.at/count.js';
  script.dataset.goatcounter = 'https://' + state.analytics + '.goatcounter.com/count';
  document.head.append(script);
}

function renderPackages() {
  if (!state.packages.length) return [];
  const section = create('section','','packages');
  section.append(create('h3','Service'));
  for (const item of state.packages) {
    const row = create('div','','package');
    const head = create('p','','package-head');
    head.append(create('strong',item.name),create('span',item.price));
    row.append(head);
    if (item.description) row.append(create('p',item.description,'package-description'));
    section.append(row);
  }
  return [section];
}

function field(label, control) {
  const wrapper = create('label','','inquiry-field');
  wrapper.append(create('span',label),control);
  return wrapper;
}

function renderInquiry() {
  if (!state.inquiry.enabled || !state.contact.email) return [];
  const form = create('form','','inquiry');
  form.noValidate = true;
  const input = (name,type='text',attrs={}) => Object.assign(create(type === 'textarea' ? 'textarea' : 'input'),{name,...(type !== 'textarea' && {type}),...attrs});
  const name = input('name','text',{required:true,maxLength:60,autocomplete:'name'});
  const reach = input('reach','text',{required:true,maxLength:120,autocomplete:'tel',placeholder:'전화번호 또는 이메일'});
  const date = input('date','date',{min:new Date().toISOString().slice(0,10)});
  const kind = create('select');
  kind.name = 'kind';
  for (const label of ['선택해 주세요',...state.packages.map(item=>item.name),'기타 / 상담']) kind.append(new Option(label,label));
  const body = input('body','textarea',{maxLength:1500,rows:4,placeholder:'촬영 목적, 인원, 장소, 참고 이미지 링크 등을 적어 주세요.'});
  const hint = create('p','','inquiry-hint');
  hint.setAttribute('aria-live','polite');
  date.addEventListener('change',()=>{
    const booked = state.events.some(event=>event.date === date.value);
    hint.textContent = booked ? '이 날은 이미 일정이 있습니다. 가능한 다른 날짜도 함께 적어 주세요.' : '';
  });
  const send = create('button','메일로 문의 보내기');
  send.type = 'submit';
  const copy = create('button','내용 복사 (카카오톡·DM용)','secondary');
  copy.type = 'button';
  const text = () => [`이름: ${name.value.trim()}`,`연락처: ${reach.value.trim()}`,`희망 날짜: ${date.value || '미정'}`,
    `촬영 종류: ${kind.selectedIndex ? kind.value : '미정'}`,'',body.value.trim()].join('\n');
  const valid = () => {
    if (name.value.trim() && reach.value.trim()) return true;
    hint.textContent = '이름과 연락처를 적어 주세요.';
    (name.value.trim() ? reach : name).focus();
    return false;
  };
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if (!valid()) return;
    track('inquiry/mail','Inquiry by mail');
    location.href = 'mailto:' + state.contact.email + '?subject=' + encodeURIComponent('[촬영 문의] ' + name.value.trim()) + '&body=' + encodeURIComponent(text());
    hint.textContent = '메일 앱이 열리지 않으면 내용 복사를 눌러 ' + state.contact.email + ' 또는 인스타그램 DM으로 보내 주세요.';
  });
  copy.addEventListener('click',()=>{
    if (!valid()) return;
    navigator.clipboard?.writeText(text()).then(()=>{hint.textContent = '복사했습니다. 카카오톡이나 인스타그램 DM에 붙여 넣어 보내 주세요.';},()=>{hint.textContent = text();});
    track('inquiry/copy','Inquiry copied');
  });
  form.append(create('h3','촬영 문의'));
  if (state.inquiry.note) form.append(create('p',state.inquiry.note,'inquiry-note'));
  const actions = create('div','','inquiry-actions');
  actions.append(send,copy);
  form.append(field('이름',name),field('연락처',reach),field('희망 날짜',date),field('촬영 종류',kind),field('내용',body),hint,actions);
  return [form];
}

const calendar = create('section','','calendar');
function renderCalendar() {
  calendar.replaceChildren();
  const year = month.getFullYear(), m = month.getMonth();
  const prefix = year + '-' + number(m+1);
  const items = state.events.filter(event=>event.date.startsWith(prefix));
  const controls = create('div','','month-controls');
  const previous = create('button','←');
  const next = create('button','→');
  previous.type = next.type = 'button';
  previous.setAttribute('aria-label','지난 달');
  next.setAttribute('aria-label','다음 달');
  for (const [button, delta] of [[previous,-1],[next,1]]) button.addEventListener('click',()=>{
    month = new Date(year,m+delta,1);
    renderCalendar();
    calendar.querySelector(delta < 0 ? 'button:first-child' : 'button:last-child').focus();
  });
  controls.append(previous,create('span',year + '년 ' + (m+1) + '월'),next);
  const table = create('table');
  const head = table.createTHead().insertRow();
  ['일','월','화','수','목','금','토'].forEach(day=>head.append(create('th',day)));
  const body = table.createTBody();
  const first = new Date(year,m,1).getDay(), last = new Date(year,m+1,0).getDate();
  for (let i=0;i<first+last;i+=7) {
    const row = body.insertRow();
    for(let j=0;j<7;j++){
      const day = i+j-first+1, cell = row.insertCell();
      if (day < 1 || day > last) continue;
      cell.textContent = day;
      if(items.some(event=>event.date === prefix+'-'+number(day))) cell.className = 'has-event';
    }
  }
  calendar.append(controls,table);
  calendar.append(create('p','색이 칠해진 날은 촬영 일정이 있는 날입니다.','calendar-note'));
}

function renderContact() {
  const c = state.contact;
  const phone = create('a',c.phone);
  phone.href = 'tel:' + c.phone.replace(/[^+\d]/g,'');
  const email = create('a',c.email);
  email.href = 'mailto:' + c.email;
  const image = create('img');
  image.src = '/assets/contact-studio.jpeg';
  image.alt = '석양대로 스튜디오 내부';
  image.loading = 'lazy';
  modal.replaceChildren(create('h2',c.name),email,...(c.phone ? [create('br'),phone] : []),create('address',c.address),image,...renderPackages());
  if (state.events.length) {
    renderCalendar();
    modal.append(calendar);
  }
  modal.append(...renderInquiry());
  track('contact','Contact opened');
}

document.addEventListener('click',event=>{
  const hit = event.target.closest('button');
  if (!hit || !state) return;
  if ('contact' in hit.dataset) {renderContact();contact.showModal();}
  if ('filter' in hit.dataset) {
    group = hit.dataset.filter;
    const url = new URL(location.href);
    if (group) url.searchParams.set('category',group);
    else url.searchParams.delete('category');
    history.replaceState(null,'',url);
    showArchive();
    filters.querySelector('[aria-pressed=true]')?.focus();
  }
  if ('frame' in hit.dataset) {trigger = hit;showPhoto(Number(hit.dataset.frame));viewer.showModal();}
  if (hit.matches('.prev')) showPhoto(selected-1);
  if (hit.matches('.next')) showPhoto(selected+1);
});
viewer.addEventListener('close',()=>trigger?.focus());
contact.addEventListener('click',event=>{if (event.target === contact) contact.close();});
document.addEventListener('keydown',event=>{
  if (viewer.open && ['ArrowLeft','ArrowRight'].includes(event.key)) {
    event.preventDefault();
    showPhoto(selected + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});
viewer.addEventListener('touchstart',event=>dragFrom=event.touches.length===1?event.changedTouches[0]:null,{passive:true});
viewer.addEventListener('touchend',event=>{
  if (!dragFrom) return;
  const dx=event.changedTouches[0].clientX-dragFrom.clientX;
  const dy=event.changedTouches[0].clientY-dragFrom.clientY;
  dragFrom=null;
  if (Math.abs(dx)>48 && Math.abs(dx)>Math.abs(dy)) showPhoto(selected+(dx<0?1:-1));
},{passive:true});

/* One random order per visit; pinned photos keep their places. */
const visitSeed = Math.floor(Math.random() * 2 ** 32);
function paint(data) {
  state=normalize(data);
  if (state.shuffle) state = {...state, photos:arrange(state.photos, visitSeed)};
  applyTheme(document.documentElement,state.theme);
  renderNavigation();
  showArchive();
  startAnalytics();
}
if(previewMode)window.addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==window.parent||event.data?.kind!=='yoogeeone-archive-preview')return;
  paint(event.data.state);
  // The admin shows the Contact window while editing contact details, packages, schedule or the inquiry form.
  // It opens without taking focus, so typing in the admin is never interrupted.
  if(event.data.view==='contact'){renderContact();if(!contact.open){contact.setAttribute('open','');contact.classList.add('preview-open');}}
  else if(contact.classList.contains('preview-open')){contact.removeAttribute('open');contact.classList.remove('preview-open');}
});

async function loadArchive() {
  const response = await fetch('/archive/public.json', {cache:'no-store'});
  if (!response.ok) throw Error('사진을 불러오지 못했습니다.');
  const data = await response.json();
  if (!Array.isArray(data.photos)) throw Error('사진 목록을 읽지 못했습니다.');
  return data;
}

async function initialize() {
  const data = await loadArchive();
  if (!state) paint(data);
}
initialize().catch(()=>{
  document.querySelector('.empty').hidden=false;
  document.querySelector('.empty').textContent='사진을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
});
