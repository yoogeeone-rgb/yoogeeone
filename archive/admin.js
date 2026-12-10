import {fonts,colors,layouts,stateIssue,publicState,normalize,watermarkPositions,arrange,textSizes} from './model.js?v=13';
import {bindLogin,photoUrl,stagePhoto,publishArchive,readCalendar,store,adminSecret} from './admin-session.js';
import {mountSchedule,prepareSchedule,scheduleChanges,scheduleSaved,scheduleCount,upcomingEvents,scheduleState} from './admin-schedule.js?v=14';
import {parseSchedule} from './schedule.js';
import {preparePhoto} from './image-tools.js';
import {seriesPath} from './seo.js';
import {live} from './config.js';
import {mountGalleries} from './admin-galleries.js';
import {createGuideEditor} from './admin-wardrobe.js?v=15';
/* Guide pages edited like the wardrobe guide: data file + page rebuilt on publish. */
const guides={
  wardrobe:createGuideEditor({data:'costume/wardrobe.json',page:'costume/index.html',pageUrl:'/costume/',photoDir:'/costume/looks',name:'의상 가이드'}),
  poses:createGuideEditor({data:'poses/poses.json',page:'poses/index.html',pageUrl:'/poses/',photoDir:'/poses/photos',name:'포즈 아이디어'}),
};
import {attachSortable} from './sortable.js';

const tabs=document.querySelector('#panel-tabs');
const title=document.querySelector('#panel-title');
const form=document.querySelector('#editor');
const fields=document.querySelector('#fields');
const submit=form.querySelector('button[type=submit]');
const status=document.querySelector('#status');
const workspace=document.querySelector('#workspace');
const frame=document.querySelector('#draft-frame');
const preview=document.querySelector('#preview');
const sections={home:'대시보드',photos:'사진',projects:'프로젝트·가이드',categories:'분류',packages:'촬영 상품',wardrobe:'의상 가이드',poses:'포즈 아이디어',site:'메뉴·연락처',seo:'검색·공유·통계',design:'색상·글꼴',events:'일정',galleries:'고객 갤러리',history:'변경 기록'};
const groups=[['',['home']],['홈페이지',['photos','projects','categories','packages','wardrobe','poses','site','seo','design']],['운영',['events','galleries','history']]];
const svg=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const icons={
  home:svg('M4 13h7V4H4zM13 20h7v-9h-7zM4 20h7v-5H4zM13 9h7V4h-7z'),
  photos:svg('M4 5h16v14H4zM4 15l4.5-4.5 4 4 2.5-2.5L20 17M15.5 9.5h.01'),
  projects:svg('M3 7h7l2 2h9v10H3zM3 7V5h6'),
  categories:svg('M3 12V4h8l10 10-8 8zM7.5 8.5h.01'),
  packages:svg('M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9'),
  site:svg('M5 4h14v16H5zM8 9h8M8 13h8M8 17h5'),
  poses:svg('M12 4.5a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zM7 10.5l5 1 5-1M12 11.5v4l-3 5M12 15.5l3 5'),
  wardrobe:svg('M12 6.5a2 2 0 1 1 2-2M12 6.5V8l-9 6.5a1 1 0 0 0 .6 1.8h16.8a1 1 0 0 0 .6-1.8L12 8'),
  seo:svg('M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5 21 21'),
  design:svg('M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-1.3-1-1.6-1-2.7 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.5-4-8.2-9-8.2zM7.5 11h.01M10 7h.01M15 7.5h.01'),
  events:svg('M4 6h16v14H4zM4 10h16M8 3v5M16 3v5'),
  galleries:svg('M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3'),
  history:svg('M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4.5l3 2'),
};
const standalone=new Set(['galleries','history']);
const meta=document.querySelector('#panel-meta');
const device=preview.querySelector('.device');
const labelByPage={portfolio:'Portfolio',contact:'Contact',instagram:'Instagram'};
let state,version,section='home',projectId='',openPhoto='',busy=false,dirty=false,drag,previewPath,versions;
const picked=new Set();
const changed=new Set();
const esc=value=>String(value??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const objectId=()=>crypto.randomUUID();
const btn=(action,label,options='')=>`<button type="button" data-action="${action}" ${options}>${esc(label)}</button>`;
const pathInput=(path,value)=>`data-field="${path}" value="${esc(value)}"`;
const input=(label,path,value,type='text',extras='')=>`<label class="field">${esc(label)}<input type="${type}" ${pathInput(path,value)} ${extras}></label>`;
const area=(label,path,value,max)=>`<label class="field">${esc(label)}<textarea data-field="${path}" maxlength="${max}">${esc(value)}</textarea></label>`;
const check=(label,path,value)=>`<label class="field inline"><input type="checkbox" data-field="${path}"${value?' checked':''}>${esc(label)}</label>`;
const select=(label,path,value,opts)=>`<label class="field">${esc(label)}<select data-field="${path}">${opts.map(([id,name])=>`<option value="${esc(id)}"${id===value?' selected':''}>${esc(name)}</option>`).join('')}</select></label>`;
const activeProject=()=>state.projects.find(item=>item.id===projectId);
const rows=path=>path==='projectPhotos'?activeProject().photos:state[path];
const photoList=path=>path==='photos'||path==='projectPhotos';
function note(text,error=false){status.textContent=text;status.dataset.error=String(error);}
function updatePreview(){
  if (!frame.src || !state) return;
  if (guides[section]) {
    const message = guides[section].previewMessage();
    if (message) frame.contentWindow?.postMessage(message, location.origin);
    return;
  }
  const draft = publicState(state);
  const photos = [...draft.photos,...draft.projects.flatMap(project => project.photos)];
  for (const photo of photos) {
    photo.thumb = photoUrl(photo.thumb);
    photo.full = photoUrl(photo.full);
    if (photo.srcset) photo.srcset = photo.srcset.split(', ').map(entry => {const [src,size] = entry.split(' '); return photoUrl(src) + ' ' + size;}).join(', ');
  }
  const view=['site','packages','events','seo'].includes(section)?'contact':'';
  frame.contentWindow?.postMessage({kind:'yoogeeone-archive-preview',state:draft,view},location.origin);
}
function mark(where=section){
  dirty=true;
  if(where&&where!=='home'&&where!=='history')changed.add(where);
  submit.disabled=busy;
  note(changed.size?`저장하지 않은 변경: ${[...changed].map(id=>sections[id]).join(' · ')}`:'저장하지 않은 변경이 있습니다.');
  tabs.querySelectorAll('[data-panel]').forEach(button=>button.classList.toggle('has-change',changed.has(button.dataset.panel)));
  updatePreview();
}

function sortable(item,path,i,length,content,controls=''){
  return `<li class="manage-row" data-path="${path}" data-index="${i}" data-key="${esc(item.id)}">
    <div class="row-content">${photoList(path)?`<input type="checkbox" class="pick" data-select aria-label="선택"${picked.has(item.id)?' checked':''}>`:''}<span class="grip" draggable="true" title="드래그 정렬" aria-hidden="true">⠿</span>${content}</div>
    <div class="row-controls">${btn('up','↑','aria-label="위로 이동"'+(!i?' disabled':''))}${btn('down','↓','aria-label="아래로 이동"'+(i===length-1?' disabled':''))}${controls}</div>
    ${openPhoto===item.id&&photoList(path)?photoFields(item,path,i):''}</li>`;
}
const uploaded=(path,replace='')=>`<label class="upload">${replace?'사진 교체':'사진 업로드'}<input type="file" accept="image/*,.heic,.heif" data-upload="${path}" ${replace?`data-replace="${esc(replace)}"`:'multiple'}></label>`;

function photoFields(item,path,i){
  const category=[['','미분류'],...state.categories.map(c=>[c.id,c.name])];
  const base=path+'.'+i+'.';
  return `<div class="photo-fields"><div class="field-grid">${select('분류',base+'category',item.category,category)}${input('대체 텍스트',base+'alt',item.alt,'text','maxlength="180"')}</div>${area('사진 설명',base+'caption',item.caption,1800)}${uploaded(path,item.id)}</div>`;
}

const uploadIcon=svg('M12 16V4M7 9l5-5 5 5M4 15v5h16v-5');
const dropzone=path=>`<label class="dropzone" data-drop="${path}">${uploadIcon}<strong>사진 추가</strong><span>끌어다 놓거나 눌러서 선택 · JPG, PNG, WebP, HEIC · 자동으로 웹용 크기로 줄이고 위치정보를 지웁니다</span><input type="file" accept="image/*,.heic,.heif" data-upload="${path}" multiple></label>`;

/* Photos as a numbered grid: drag a card to reorder, open one to edit its details below. */
function showPhotos(photos,path){
  const project=path==='projectPhotos'?activeProject():null;
  const featured=project?project.cover:state.seo.image;
  const cards=[];
  photos.forEach((item,i)=>{
    const chosen=picked.has(item.id);
    cards.push(`<li class="card${item.hidden?' is-hidden':''}${chosen?' is-picked':''}${openPhoto===item.id?' is-open':''}" data-path="${path}" data-index="${i}" data-key="${esc(item.id)}">
      <div class="thumb" title="끌어서 순서 바꾸기"><img src="${esc(photoUrl(item.thumb))}" alt="${esc(item.alt)}" loading="lazy" draggable="false"></div>
      <span class="card-number" aria-hidden="true">${i+1}</span>
      <span class="card-badges">${item.pinned&&!project?'<span class="badge pin" title="랜덤 배치에서도 이 자리에 고정">고정</span>':''}${item.id===featured?`<span class="badge">대표</span>`:''}${item.hidden?'<span class="badge muted">숨김</span>':''}</span>
      <label class="card-pick" title="선택"><input type="checkbox" data-select aria-label="${i+1}번 사진 선택"${chosen?' checked':''}></label>
      <div class="card-actions">${btn('edit-photo',openPhoto===item.id?'닫기':'편집')}${project?'':btn('pin',item.pinned?'고정 해제':'고정')}${btn('visibility',item.hidden?'공개':'숨기기')}${btn('remove','삭제')}</div>
    </li>`);
    if(openPhoto===item.id)cards.push(`<li class="card-editor" data-path="${path}" data-index="${i}" data-key="${esc(item.id)}">
      <div class="editor-preview"><img src="${esc(photoUrl(item.thumb))}" alt=""><span>${i+1}번 · ${item.width}×${item.height}px</span></div>
      <div>${photoFields(item,path,i)}<div class="editor-actions">${btn('up','← 앞으로',!i?'disabled':'')}${btn('down','뒤로 →',i===photos.length-1?'disabled':'')}
      ${project?btn('cover',item.id===project.cover?'프로젝트 대표 사진':'프로젝트 대표로',item.id===project.cover?'disabled':''):btn('share-image',item.id===state.seo.image?'공유 대표 사진':'공유 대표로',item.id===state.seo.image?'disabled':'')}
      ${project?'':btn('pin',item.pinned?'자리 고정 해제':'이 자리에 고정')}${btn('edit-photo','닫기')}</div></div></li>`);
  });
  return dropzone(path)+bulkBar(photos,path)+(photos.length?`<ul class="card-grid">${cards.join('')}</ul>`:'<p class="empty-state">아직 사진이 없습니다. 위에 사진을 끌어다 놓으세요.</p>');
}

function bulkBar(photos,path){
  const count=photos.filter(item=>picked.has(item.id)).length;
  const categories=[['','분류 바꾸기…'],['-','미분류로'],...state.categories.map(c=>[c.id,c.name])];
  const projectOptions=[['','프로젝트에 추가…'],...state.projects.filter(p=>p.id!==projectId||path!=='projectPhotos').map(p=>[p.id,p.title])];
  const options=list=>list.map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join('');
  return `<div class="bulk-bar${count?'':' is-empty'}" data-bulk-path="${path}">${btn('pick-all',count===photos.length&&count?'선택 해제':'전체 선택')}`
    +(count?`<strong>${count}장 선택</strong><select data-bulk="category" aria-label="선택한 사진 분류 바꾸기">${options(categories)}</select>`
    +(projectOptions.length>1?`<select data-bulk="project" aria-label="선택한 사진을 프로젝트에 추가">${options(projectOptions)}</select>`:'')
    +btn('bulk-top','맨 위로')+(path==='photos'?btn('bulk-pin','고정')+btn('bulk-unpin','고정 해제'):'')+btn('bulk-hide','숨기기')+btn('bulk-show','공개')+btn('bulk-remove','삭제'):'<span class="note">사진을 끌어 순서를 바꾸고, 여러 장을 선택해 한 번에 바꿀 수 있습니다.</span>')+'</div>';
}

function photos(){
  const pinned=state.photos.filter(item=>item.pinned).length;
  return showPhotos(state.photos,'photos').replace('<div class="bulk-bar',`<div class="arrange-bar">${check('홈페이지에 들어올 때마다 랜덤 배치','shuffle',state.shuffle)}${btn('shuffle-now','지금 한 번 섞기')}<span class="note">${pinned?`고정한 사진 ${pinned}장은 제자리에 있고 나머지만 섞입니다.`:'사진을 고정하면 섞을 때도 그 자리에 남습니다.'}</span></div><div class="bulk-bar`);
}

function categories(){
  return '<div class="section-head"><span class="note">저장하면 공개 홈페이지의 Archive 필터에 표시됩니다.</span>'+btn('add-category','분류 추가')+'</div>'
    + '<ul class="entry-list">'+state.categories.map((item,i)=>sortable(item,'categories',i,state.categories.length,input('분류 이름','categories.'+i+'.name',item.name,'text','maxlength="60"'),`<span class="tag">${state.photos.filter(photo=>photo.category===item.id).length}장</span>`+btn('remove','삭제'))).join('')+'</ul>'
    + `<p class="note">분류가 없는 사진: ${state.photos.filter(photo=>!photo.category).length}장 · 사진 탭에서 여러 장을 선택해 한 번에 분류할 수 있어요.</p>`;
}

function projects(){
  const active=activeProject();
  if(!state.projects.length)return `<div class="empty-card"><h3>아직 프로젝트가 없어요</h3><p>화보 시리즈나 포즈·의상 가이드를 프로젝트로 묶으면 Archive에서 시리즈로 열리고, 프로젝트마다 공유 링크가 생겨요.</p>${btn('add-project','첫 프로젝트 만들기','class="primary"')}</div>`;
  return '<div class="section-head"><span class="note">사진을 프로젝트별로 모으면 Archive에서 시리즈로 열 수 있습니다.</span>'+btn('add-project','프로젝트 추가')+'</div>'
    + '<ul class="entry-list">'+state.projects.map((item,i)=>sortable(item,'projects',i,state.projects.length,
    `<span>${esc(item.title)} · ${item.photos.length}장${item.hidden?' · 숨김':''}</span>`,
    `${item.unlisted?' <span class="tag">링크 전용</span>':''}${item.guide?' <span class="tag">가이드</span>':''}`+btn('edit-project',item.id===projectId?'편집 중':'편집')+btn('visibility',item.hidden?'공개':'숨기기')+btn('remove','삭제'))).join('')+'</ul>'
    + (active?`<section class="project-editor"><div class="field-grid">${input('프로젝트 이름','project.title',active.title,'text','maxlength="140"')}
    ${input('크레딧','project.credits',active.credits,'text','maxlength="300"')}</div>${area('프로젝트 소개','project.description',active.description,2500)}
    <div class="option-row">${check('링크를 아는 사람만 보기 (Archive 목록·검색에서 숨김)','project.unlisted',active.unlisted)}${check('가이드 형식 (사진마다 설명을 크게 표시)','project.guide',active.guide)}</div>
    <p class="note">공유 링크: <a href="${esc(live+seriesPath(active.id))}" target="_blank" rel="noopener">${esc(live+seriesPath(active.id))}</a> ${btn('copy-link','복사','data-copy="'+esc(live+seriesPath(active.id))+'"')} <span>· 홈페이지에 반영한 뒤 열립니다.</span></p>
    <h3>프로젝트 사진</h3>${showPhotos(active.photos,'projectPhotos')}</section>`:'');
}

function site(){
  return '<div class="field-grid">'+input('작가명','brand',state.brand,'text','maxlength="55"')+input('아카이브 제목','title',state.title,'text','maxlength="70"')
    +input('위치','location',state.location,'text','maxlength="75"')+input('부제','intro',state.intro,'text','maxlength="170"')+'</div>'
    + check('기존 YOOGEEONE 로고 사용','logo',state.logo)
    + '<h3>메뉴</h3><ul class="entry-list">'+state.links.map((item,i)=>sortable(item,'links',i,state.links.length,
      input(labelByPage[item.id],'links.'+i+'.label',item.label,'text','maxlength="32"'))).join('')+'</ul>'
    + '<h3>연락처</h3><div class="field-grid">'+Object.entries({name:'표시 이름',phone:'전화',email:'이메일',address:'주소',instagram:'인스타그램 주소'})
      .map(([key,name])=>input(name,'contact.'+key,state.contact[key],key==='email'?'email':key==='instagram'?'url':key==='phone'?'tel':'text','maxlength="170"')).join('')+'</div>';
}

function design(){
  const t=state.theme;
  const opts=Object.entries(fonts).map(([id,[name]])=>[id,name]);
  const color=(key,name)=>`<label class="field color-field">${esc(name)}<span class="color-pair"><input type="color" data-field="theme.${key}" value="${esc(t[key])}" aria-label="${esc(name)} 색 고르기"><input type="text" data-field="theme.${key}" value="${esc(t[key])}" maxlength="7" spellcheck="false"></span></label>`;
  const card=(title,note,body)=>`<section class="panel-card"><h3>${title}</h3>${note?`<p class="note">${note}</p>`:''}${body}</section>`;
  return card('색상','색 견본을 눌러 고르거나 HEX 값을 직접 입력하세요.','<div class="color-grid">'+Object.entries(colors).map(([key,name])=>color(key,name)).join('')+'</div>')
    +card('글꼴','','<div class="field-grid">'+select('제목·본문 글꼴','theme.font',t.font,opts)+select('메타데이터·캡션 글꼴','theme.metaFont',t.metaFont,opts)+'</div>')
    +card('글자 크기','전체 크기 위에 항목별 크기가 곱해집니다. 100%가 기본이에요.',
      '<div class="field-grid">'+input('전체 글자 크기 (%)','theme.size',t.size,'number','min="80" max="125"')+'</div>'
      +'<div class="size-grid">'+textSizes.map(([key,label])=>`<label class="field size-field">${esc(label)}<span class="size-pair"><input type="range" min="50" max="200" step="5" data-field="theme.${key}" value="${t[key]}" aria-label="${esc(label)} 슬라이더"><input type="number" min="50" max="200" data-field="theme.${key}" value="${t[key]}"></span></label>`).join('')+'</div>')
    +card('사진 배치','',
      '<div class="field-grid">'+select('배치 방식','theme.layout',t.layout,Object.entries(layouts))+input('사진 간격 (px)','theme.gap',t.gap,'number','min="6" max="40"')
      +input('PC 열 수','theme.columns',t.columns,'number','min="2" max="5"')+input('모바일 열 수','theme.mobileColumns',t.mobileColumns,'number','min="1" max="2"')+'</div>'
      +check('작성한 설명을 사진 아래에도 표시','theme.captions',t.captions)+'<p class="note">설명은 사진 확대 화면에도 나타납니다.</p>')
    +card('업로드 워터마크','켜 두면 이후 올리는 사진에 글자가 새겨집니다. 이미 올린 사진은 바뀌지 않아요.',
      check('새로 올리는 사진에 워터마크 넣기','watermark.enabled',state.watermark.enabled)
      +'<div class="field-grid">'+input('워터마크 글자','watermark.text',state.watermark.text,'text','maxlength="60" placeholder="© '+esc(state.brand)+'"')
      +select('위치','watermark.position',state.watermark.position,Object.entries(watermarkPositions))
      +input('불투명도 (%)','watermark.opacity',state.watermark.opacity,'number','min="10" max="90"')+'</div>');
}

/* Dashboard: today's overview, upcoming events and what is worth fixing. */
function home(){
  const now=new Date();
  const shown=state.photos.filter(p=>!p.hidden);
  const noAlt=shown.filter(p=>!p.alt?.trim()).length;
  const upcoming=upcomingEvents(14);
  const lockedSchedule=scheduleState()==='locked';
  const packagesShown=state.packages.filter(p=>!p.hidden);
  const last=versions?.[0]?.date;
  if(!versions)ensureVersions();
  const todos=[
    noAlt&&[`설명(대체 텍스트)이 없는 사진 ${noAlt}장`,'검색엔진과 화면 낭독기가 사진 내용을 알 수 있게 짧은 설명을 넣어 주세요.','photos'],
    state.packages.some(p=>!p.hidden&&(!p.price.trim()||p.name==='새 촬영 상품'))&&['내용이 비어 있는 촬영 상품','가격이나 이름이 비어 있는 상품이 Contact 창에 그대로 보이고 있어요.','packages'],
    !state.seo.verification&&['Google Search Console 미등록','등록하면 구글 검색에 사이트가 더 빨리 반영되고 검색 성과를 볼 수 있어요.','seo'],
    !state.analytics&&['방문 통계 꺼짐','GoatCounter 코드를 넣으면 방문 수와 많이 본 사진을 볼 수 있어요.','seo'],
    !state.categories.length&&['분류 없음','분류를 만들면 Archive에서 필터로 사진을 나눠 볼 수 있어요.','categories'],
  ].filter(Boolean);
  const day=date=>new Date(date+'T00:00:00').toLocaleDateString('ko-KR',{month:'numeric',day:'numeric',weekday:'short'});
  const stat=(label,value,sub,panel)=>`<button type="button" class="stat" data-action="goto" data-to="${panel}"><span>${label}</span><b>${value}</b><em>${sub}</em></button>`;
  return `<p class="dash-date">${now.toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'long'})}${last?` · 마지막 저장 ${new Date(last).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}`:''}</p>
    <div class="stats">${stat('공개 사진',shown.length+'장',state.photos.length-shown.length?`숨김 ${state.photos.length-shown.length}장`:'모두 공개','photos')}
    ${stat('프로젝트',state.projects.length+'개',`공개 ${state.projects.filter(p=>!p.hidden).length}개`,'projects')}
    ${stat('다가오는 일정',upcoming?upcoming.length+'개':'—','앞으로 2주','events')}
    ${stat('촬영 상품',packagesShown.length+'개','Contact에 표시','packages')}</div>
    <div class="dash-grid"><section class="panel-card"><h3>다가오는 일정</h3>${lockedSchedule?'<p class="note">일정이 잠겨 있어요. 일정 탭에서 비밀번호를 입력해 주세요.</p>':!upcoming?'<p class="note">일정을 여는 중입니다.</p>':upcoming.length?`<ul class="dash-events">${upcoming.slice(0,6).map(e=>`<li><span>${esc(day(e.date))}${e.time?' '+esc(e.time):''}</span><b>${esc(e.title||'(제목 없음)')}</b></li>`).join('')}</ul>`:'<p class="note">앞으로 2주 동안 일정이 없어요.</p>'}${btn('goto','일정 열기','data-to="events"')}</section>
    <section class="panel-card"><h3>할 일 ${todos.length?`<span class="tag">${todos.length}</span>`:''}</h3>${todos.length?`<ul class="todos">${todos.map(([title,text,panel])=>`<li><div><b>${esc(title)}</b><p class="note">${esc(text)}</p></div>${btn('goto','열기',`data-to="${panel}"`)}</li>`).join('')}</ul>`:'<p class="note">지금은 손볼 것이 없어요.</p>'}</section></div>
    <section class="panel-card quick"><h3>바로 가기</h3><div class="quick-actions">${btn('goto','사진 올리기','data-to="photos"')}${btn('goto','일정 추가','data-to="events"')}${btn('goto','의상 가이드 편집','data-to="wardrobe"')}${btn('goto','포즈 아이디어 편집','data-to="poses"')}${btn('goto','고객 갤러리 만들기','data-to="galleries"')}<a class="button-link" href="https://yoogeeone.kr/" target="_blank" rel="noopener">홈페이지 열기 ↗</a></div></section>`;
}

function events(){return '<div id="schedule-root"></div>';}
function packages(){
  return '<div class="section-head"><span class="note">공개한 상품은 Contact 창과 문의 양식에 표시됩니다.</span>'+btn('add-package','상품 추가')+'</div>'
    +'<ul class="entry-list">'+state.packages.map((item,i)=>sortable(item,'packages',i,state.packages.length,
    `<div class="package-fields"><div class="field-grid">${input('상품 이름','packages.'+i+'.name',item.name,'text','maxlength="80"')}${input('가격 (예: 300,000원~)','packages.'+i+'.price',item.price,'text','maxlength="60"')}</div>${area('구성·설명','packages.'+i+'.description',item.description,800)}</div>`,
    btn('visibility',item.hidden?'공개':'숨기기')+btn('remove','삭제'))).join('')+'</ul>';
}

function seo(){
  const choices=[['','첫 번째 아카이브 사진'],...state.photos.filter(p=>!p.hidden).map((p,i)=>[p.id,(i+1)+'. '+(p.alt||p.caption||'사진').slice(0,40)])];
  const chosen=state.photos.find(p=>p.id===state.seo.image)??state.photos.find(p=>!p.hidden);
  const code=state.analytics;
  return '<h3>검색·공유 미리보기</h3><p class="note">카카오톡·인스타그램 DM·검색 결과에 보이는 설명과 사진입니다. 프로젝트마다 공유 페이지와 sitemap.xml이 함께 만들어집니다.</p>'
    +input('검색 결과 제목 (비우면 작가명 — 아카이브 제목)','seo.title',state.seo.title,'text','maxlength="70"')
    +area('사이트 설명 (한글 80~110자 권장, 앞부분에 핵심 내용)','seo.description',state.seo.description,200)
    +`<div class="seo-pick">${select('대표 공유 사진','seo.image',state.seo.image,choices)}${chosen?`<img src="${esc(photoUrl(chosen.thumb))}" alt="">`:''}</div>`
    +'<h3>Google Search Console</h3><p class="note">Search Console에서 URL 접두어 속성으로 <code>https://yoogeeone.kr/</code>을 추가하고, 확인 방법 중 \'HTML 태그\'의 content 값만 붙여 넣은 뒤 홈페이지에 반영하세요. 확인 후 sitemap.xml을 제출하면 됩니다.</p>'
    +'<div class="field-grid">'+input('HTML 태그 확인 코드','seo.verification',state.seo.verification,'text','maxlength="100" autocapitalize="off" spellcheck="false"')
    +'<p class="note"><a href="https://search.google.com/search-console" target="_blank" rel="noopener">Search Console 열기 ↗</a></p></div>'
    +'<h3>문의 양식</h3>'+check('Contact 창에 촬영 문의 양식 표시','inquiry.enabled',state.inquiry.enabled)
    +area('문의 양식 안내 문구','inquiry.note',state.inquiry.note,400)
    +'<p class="note">문의 내용은 방문자의 메일 앱으로 작성되어 '+esc(state.contact.email)+' 으로 보내집니다. 일정 탭에 등록한 날짜는 예약이 찬 날로 안내됩니다.</p>'
    +'<h3>방문 통계</h3><p class="note">무료 GoatCounter 계정을 만들고 코드(예: yoogeeone)를 넣으면 방문 수와 많이 본 사진·프로젝트가 집계됩니다. 쿠키를 쓰지 않습니다.</p>'
    +'<div class="field-grid">'+input('GoatCounter 코드','analytics',code,'text','maxlength="50" pattern="[a-z0-9-]+" autocapitalize="off" spellcheck="false"')
    +'<p class="note">'+(code?`<a href="https://${esc(code)}.goatcounter.com" target="_blank" rel="noopener">통계 대시보드 열기 ↗</a>`:'<a href="https://www.goatcounter.com/signup" target="_blank" rel="noopener">GoatCounter 가입 ↗</a>')+'</p></div>';
}

let versionsLoading=false;
function ensureVersions(){
  if(versionsLoading)return;
  versionsLoading=true;
  store().history().then(list=>{versions=list;},error=>{versions=[];if(section==='history')note(error.message,true);})
    .finally(()=>{versionsLoading=false;if(section==='history'||section==='home')render();});
}
function history(){
  if(!versions){
    ensureVersions();
    return '<p class="note">변경 기록을 불러오는 중입니다.</p>';
  }
  const format=date=>date?new Date(date).toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'}):'';
  return '<div class="section-head"><p class="note">저장할 때마다 GitHub에 기록이 남습니다. 버전을 불러오면 편집 화면에 열리고, 홈페이지에 반영해야 실제로 되돌려집니다.</p>'+btn('reload-history','새로고침')+'</div>'
    +'<ul class="entry-list">'+versions.map((item,i)=>`<li class="manage-row" data-version="${esc(item.sha)}"><div class="row-content"><span>${esc(format(item.date))}</span><span class="note">${esc(item.message)} · ${esc(item.sha.slice(0,7))}${i===0?' · 현재 버전':''}</span></div><div class="row-controls">${i?btn('load-version','이 버전 불러오기'):''}</div></li>`).join('')+'</ul>';
}

function galleries(){return '<div id="gallery-root"></div>';}
function wardrobe(){return '<div id="guide-root"></div>';}
const poses=wardrobe;
const renderers={home,photos,projects,categories,packages,wardrobe,poses,site,seo,design,events,galleries,history};

function scheduleContext(){
  return {store,note,readCalendar,secret:adminSecret,legacyEvents:()=>state.events,
    setPublicEvents:list=>{state.events=list;mark('events');},loaded:()=>{if(section==='home')render();}};
}
function render(focus){
  tabs.innerHTML=groups.map(([group,ids])=>(group?`<p class="nav-group">${group}</p>`:'')+ids.map(id=>`<button type="button" data-panel="${id}" aria-pressed="${section===id}" class="${changed.has(id)?'has-change':''}">${icons[id]}<span>${sections[id]}</span></button>`).join('')).join('');
  title.textContent=sections[section];
  const hidden=list=>list.filter(item=>item.hidden).length;
  meta.textContent=section==='photos'?`전체 ${state.photos.length}장`+(hidden(state.photos)?` · 숨김 ${hidden(state.photos)}장`:'')
    :section==='projects'?`${state.projects.length}개`:section==='packages'?`${state.packages.length}개`:section==='events'?`${scheduleCount()??state.events.length}개`:'';
  syncPreview();
  fields.innerHTML=renderers[section]();
  form.dataset.standalone=String(standalone.has(section));
  if(guides[section])guides[section].mount(fields.querySelector('#guide-root'),{store,note,mark,preview:updatePreview});
  if(section==='events')mountSchedule(fields.querySelector('#schedule-root'),scheduleContext());
  if(section==='galleries')mountGalleries(fields.querySelector('#gallery-root'),{store,note,contact:state.contact});
  if(focus) fields.querySelector(focus)?.focus();
}
function move(path,from,to){
  const items=rows(path);
  if (to<0||to>=items.length||from===to) return;
  const [item]=items.splice(from,1);items.splice(to,0,item);
  mark();
  render(`[data-path="${path}"][data-index="${to}"] button:not(:disabled)`);
}
function remove(path,index){
  const items=rows(path), entry=items[index];
  if ((photoList(path)||['projects','categories','packages'].includes(path))&&!confirm('이 항목을 삭제할까요? 홈페이지에 반영하기 전까지 공개 화면에는 그대로 표시됩니다.')) return;
  if (path==='categories') {
    for (const photo of [...state.photos,...state.projects.flatMap(project=>project.photos)]) if (photo.category===entry.id) photo.category='';
  }
  if(path==='projects'&&projectId===entry.id)projectId='';
  if(path==='projectPhotos'&&activeProject().cover===entry.id)activeProject().cover='';
  if(path==='photos'&&state.seo.image===entry.id)state.seo.image='';
  picked.delete(entry.id);
  items.splice(index,1);
  mark();
  render();
}
function lock(on){
  busy=on;tabs.inert=on;fields.inert=on;submit.disabled=on||!dirty;
}
tabs.addEventListener('click',event=>{
  const button=event.target.closest('[data-panel]');
  if(!button||busy)return;
  section=button.dataset.panel;
  openPhoto='';picked.clear();
  render();
  tabs.querySelector('[aria-pressed=true]')?.focus();
});
fields.addEventListener('input',event=>{
  const el=event.target,path=el.dataset.field;
  if(!path||busy)return;
  const parts=path.split('.');
  let object=state;
  if(parts[0]==='project'){parts.shift();object=activeProject();}
  if(parts[0]==='projectPhotos'){parts.shift();object=activeProject().photos;}
  while(parts.length>1)object=object[parts.shift()];
  const value=el.type==='checkbox'?el.checked:el.type==='number'||el.type==='range'?el.valueAsNumber:el.value;
  object[parts[0]]=value;
  if(el.type==='color'||el.type==='range'||el.type==='number'||/^#[a-f\d]{6}$/i.test(el.value)) {
    fields.querySelectorAll(`[data-field="${path}"]`).forEach(peer=>{if(peer!==el)peer.value=value;});
  }
  mark();
});

fields.addEventListener('click',event=>{
  const target=event.target.closest('[data-action]');
  if(!target||busy)return;
  const action=target.dataset.action;
  const row=target.closest('[data-path]');
  const path=row?.dataset.path,index=Number(row?.dataset.index),item=path?rows(path)[index]:null;
  if(action==='up'||action==='down')return move(path,index,index+(action==='up'?-1:1));
  if(action==='remove')return remove(path,index);
  if(action==='edit-photo'){openPhoto=openPhoto===item.id?'':item.id;return render();}
  if(action==='edit-project'){projectId=item.id;openPhoto='';picked.clear();return render('[data-field="project.title"]');}
  if(action==='goto'){section=target.dataset.to;openPhoto='';picked.clear();render();scrollTo(0,0);return;}
  if(action==='copy-link'){navigator.clipboard?.writeText(target.dataset.copy).then(()=>note('링크를 복사했습니다.'),()=>note(target.dataset.copy));return;}
  if(action==='reload-history'){versions=undefined;return render();}
  if(action==='load-version')return loadVersion(target.closest('[data-version]').dataset.version);
  const bulkPath=target.closest('[data-bulk-path]')?.dataset.bulkPath;
  if(bulkPath)return bulk(bulkPath,action);
  if(action==='shuffle-now') {
    state.photos=arrange(state.photos);
    openPhoto='';
    mark();render();
    return note('고정하지 않은 사진을 섞었습니다. 마음에 들면 홈페이지에 반영하세요.');
  }
  if(action==='add-package') {
    state.packages.push({id:objectId(),name:'새 촬영 상품',price:'',description:'',hidden:false});
    mark();return render(`[data-field="packages.${state.packages.length-1}.name"]`);
  }
  if(action==='sheet-link') {
    const url=fields.querySelector('#sheet-url').value.trim();
    return importSheet(() => readCalendar(url));
  }
  if(action==='add-category') {
    state.categories.push({id:objectId(),name:'새 분류'});
    mark();return render(`[data-field="categories.${state.categories.length-1}.name"]`);
  }
  if(action==='add-project') {
    projectId=objectId();
    state.projects.push({id:projectId,title:'새 프로젝트',description:'',credits:'',cover:'',photos:[],hidden:true,unlisted:false,guide:false});
    mark();return render('[data-field="project.title"]');
  }
  if(action==='add-event') {
    state.events.push({id:objectId(),date:'',title:''});
    mark();return render(`[data-field="events.${state.events.length-1}.date"]`);
  }
  if(action==='visibility')item.hidden=!item.hidden;
  if(action==='cover')activeProject().cover=item.id;
  if(action==='share-image')state.seo.image=item.id;
  if(action==='pin')item.pinned=!item.pinned;
  mark();
  render();
});

/* Photo and wardrobe cards: drag anywhere on a card (touch: press and hold) to reorder. */
attachSortable(fields,{item:'.card-grid > .card',onMove:(el,from,to)=>{
  if(busy)return render();
  if(el.dataset.path){
    if(from===to)return render();
    move(el.dataset.path,from,to);
    note(`사진을 ${to+1}번 자리로 옮겼습니다.`);
  }else if(el.dataset.g!==undefined)guides[section]?.moveItem(Number(el.dataset.g),from,to);
}});
function rerenderBulk(path){
  const bar=fields.querySelector(`[data-bulk-path="${path}"]`);
  if(bar)bar.outerHTML=bulkBar(rows(path),path);
}
function bulk(path,action,value){
  const items=rows(path);
  const chosen=items.filter(item=>picked.has(item.id));
  if(action==='pick-all'){
    const all=chosen.length===items.length&&items.length;
    picked.clear();
    if(!all)items.forEach(item=>picked.add(item.id));
    return render();
  }
  if(!chosen.length)return;
  if(action==='bulk-remove'){
    if(!confirm(`선택한 사진 ${chosen.length}장을 삭제할까요? 홈페이지에 반영하기 전까지 공개 화면에는 그대로 표시됩니다.`))return;
    const project=path==='projectPhotos'?activeProject():null;
    if(project&&picked.has(project.cover))project.cover='';
    if(path==='photos'&&picked.has(state.seo.image))state.seo.image='';
    const kept=items.filter(item=>!picked.has(item.id));
    items.splice(0,items.length,...kept);
    picked.clear();
  }
  if(action==='bulk-top'){
    const rest=items.filter(item=>!picked.has(item.id));
    items.splice(0,items.length,...chosen,...rest);
  }
  if(action==='bulk-hide'||action==='bulk-show')chosen.forEach(item=>item.hidden=action==='bulk-hide');
  if(action==='bulk-pin'||action==='bulk-unpin')chosen.forEach(item=>item.pinned=action==='bulk-pin');
  if(action==='category')chosen.forEach(item=>item.category=value==='-'?'':value);
  if(action==='project'){
    const project=state.projects.find(item=>item.id===value);
    const existing=new Set(project.photos.map(photo=>photo.full));
    const added=chosen.filter(item=>!existing.has(item.full)).map(item=>({...item,id:objectId(),hidden:false}));
    if(project.photos.length+added.length>300)return note('프로젝트에는 사진을 300장까지 넣을 수 있습니다.',true);
    project.photos.push(...added);
    note(`${project.title}에 ${added.length}장을 추가했습니다.`);
    mark();return render();
  }
  mark();
  render();
}

async function loadVersion(sha){
  if(dirty&&!confirm('저장하지 않은 변경이 있습니다. 이 버전을 불러오면 지금 변경은 사라집니다. 계속할까요?'))return;
  lock(true);
  try{
    const old=normalize(await store().readVersion(sha));
    const flag=list=>list.map(item=>({...item,hidden:false}));
    state={...old,packages:flag(old.packages),photos:flag(old.photos),projects:old.projects.map(project=>({...project,hidden:false,photos:flag(project.photos)}))};
    projectId='';openPhoto='';picked.clear();
    mark();
    note('예전 버전을 불러왔습니다. 확인한 뒤 홈페이지에 반영하면 되돌려집니다.');
    section='photos';render();
  }catch(error){note(error.message,true);}
  finally{lock(false);}
}

fields.addEventListener('dragover',event=>{
  const zone=event.target.closest('[data-drop]');
  if(!zone||drag||!event.dataTransfer.types.includes('Files'))return;
  event.preventDefault();
  zone.classList.add('is-over');
});
fields.addEventListener('dragleave',event=>event.target.closest('[data-drop]')?.classList.remove('is-over'));
fields.addEventListener('drop',event=>{
  const zone=event.target.closest('[data-drop]');
  if(!zone||drag||busy)return;
  event.preventDefault();
  zone.classList.remove('is-over');
  const files=[...event.dataTransfer.files].filter(file=>file.type.startsWith('image/')||/\.hei[cf]$/i.test(file.name));
  if(files.length)uploadFiles({dataset:{upload:zone.dataset.drop},files,value:''});
});
fields.addEventListener('dragstart',event=>{
  const grip=event.target.closest('.grip,.thumb');
  if(!grip||busy)return;
  const row=grip.closest('[data-path]');
  drag={path:row.dataset.path,index:Number(row.dataset.index)};
  event.dataTransfer.effectAllowed='move';
  event.dataTransfer.setData('text/plain',row.dataset.key);
});
fields.addEventListener('dragover',event=>{
  const row=event.target.closest('[data-path]');
  if(!row||drag?.path!==row.dataset.path)return;
  event.preventDefault();
  fields.querySelector('.drop')?.classList.remove('drop');
  row.classList.add('drop');
});
fields.addEventListener('drop',event=>{
  const row=event.target.closest('[data-path]');
  if(!row||drag?.path!==row.dataset.path)return;
  event.preventDefault();
  move(drag.path,drag.index,Number(row.dataset.index));
  drag=undefined;
});
fields.addEventListener('dragend',()=>{drag=undefined;fields.querySelector('.drop')?.classList.remove('drop');});

async function uploadFiles(input){
  const path=input.dataset.upload;
  const items=rows(path);
  const files=[...input.files];
  const replace=input.dataset.replace;
  const failures=[];
  lock(true);
  let successes=0;
  try{
    for(const [index,source] of files.entries()){
      note(`사진을 올리는 중입니다. ${index+1} / ${files.length}`);
      try{
        const prepared=await preparePhoto(source,{...state.watermark,text:state.watermark.text.trim()||'© '+state.brand});
        if(prepared.full.size>12*1024*1024)throw new Error('변환한 사진이 12 MB를 넘습니다.');
        const data=stagePhoto(prepared.full);
        const thumb=prepared.thumb?stagePhoto(prepared.thumb,data.id,'-thumb').src:data.src;
        const srcset=prepared.thumb?`${thumb} ${prepared.thumbWidth}w, ${data.src} ${prepared.width}w`:'';
        const {width,height}=prepared;
        const photo={id:data.id,full:data.src,thumb,srcset,width,height,alt:'',caption:'',category:'',hidden:false};
        if(replace){
          const position=items.findIndex(item=>item.id===replace);
          const old=items[position];
          items.splice(position,1,{...old,...photo,alt:old.alt,caption:old.caption,category:old.category,hidden:old.hidden});
          if(path==='projectPhotos'&&activeProject().cover===replace)activeProject().cover=data.id;
          openPhoto=data.id;
        }else items.push(photo);
        successes++;
      }catch(error){failures.push(source.name+' · '+error.message);}
    }
    if(successes){mark();render();}
    if(failures.length)note(failures.join(' / '),true);
    else note(`사진 ${successes}장을 웹용으로 줄이고 위치정보를 지워 추가했습니다. 홈페이지에 반영하면 GitHub에 저장됩니다.`);
  }finally{
    input.value='';
    lock(false);
  }
}
async function importSheet(read){
  lock(true);
  try{
    const next=parseSchedule(await read());
    const manual=state.events.filter(event=>event.source!=='sheet');
    if(next.length+manual.length>160)throw Error('일정은 총 160개까지 저장할 수 있습니다.');
    state.events=[...manual,...next.map(event=>({...event,source:'sheet',id:objectId()}))];
    mark();render();note(`일정 ${next.length}개를 가져왔습니다. 홈페이지에 반영하면 달력에 표시됩니다.`);
  }catch(error){note(error.message,true);}
  finally{lock(false);}
}
fields.addEventListener('change',event=>{
  const input=event.target;
  if(busy)return;
  if('select' in input.dataset){
    const id=input.closest('[data-key]').dataset.key;
    if(input.checked)picked.add(id);else picked.delete(id);
    input.closest('.card')?.classList.toggle('is-picked',input.checked);
    const bar=input.closest('[data-path]').dataset.path;
    return rerenderBulk(bar);
  }
  if(input.dataset.bulk){
    const value=input.value;
    if(value)bulk(input.closest('[data-bulk-path]').dataset.bulkPath,input.dataset.bulk,value);
    return;
  }
  if(busy||!input.files?.length)return;
  if(input.dataset.upload)uploadFiles(input);
  if(input.id==='sheet-file')importSheet(()=>{
    const file=input.files[0];
    if(file.size>256*1024)throw Error('CSV는 256 KB까지 읽을 수 있습니다.');
    return file.text();
  });
});
const previewStamp=Date.now().toString(36);
function syncPreview(){
  if(!state)return;
  // A fresh address per admin visit, so the preview never shows a page the browser cached before the last deploy.
  const base=section==='wardrobe'?'/costume/?preview=1':section==='poses'?'/poses/?preview=1':section==='projects'&&projectId?'/?preview=1&series='+encodeURIComponent(projectId):'/?preview=1';
  const target=base+'&fresh='+previewStamp;
  if(target!==previewPath){frame.src=target;previewPath=target;}
  else updatePreview();
}
/* The preview renders the real site at phone or desktop width and scales it to fit the panel. */
function fitPreview(){
  const desktop=device.dataset.mode==='desktop';
  const width=desktop?1280:390, height=desktop?820:844;
  const scale=device.querySelector('.screen').clientWidth/width;
  frame.style.width=width+'px';frame.style.height=height+'px';
  frame.style.transform=`scale(${scale})`;
  device.style.setProperty('--screen-height',Math.round(height*scale)+'px');
}
new ResizeObserver(fitPreview).observe(device);
frame.addEventListener('load',updatePreview);
preview.addEventListener('click',event=>{
  const button=event.target.closest('[data-viewport]');
  if(!button)return;
  device.dataset.mode=button.dataset.viewport;
  fitPreview();
  preview.querySelectorAll('[data-viewport]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
});
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(busy||!dirty)return;
  const issue=stateIssue(state)||guides.wardrobe.problem()||guides.poses.problem();
  if(issue)return note(issue,true);
  lock(true);
  note('GitHub에 저장하고 있습니다.');
  try {
    const more=[...await guides.wardrobe.changes(),...await guides.poses.changes(),...await scheduleChanges()];
    const response=await publishArchive(state,version,(done,total)=>note(`GitHub에 저장하고 있습니다. 파일 ${done+1} / ${total}`),more);
    guides.wardrobe.saved();guides.poses.saved();scheduleSaved();changed.clear();tabs.querySelectorAll('.has-change').forEach(b=>b.classList.remove('has-change'));
    versions=undefined;
    version=response.version;
    dirty=false;
    note('GitHub에 저장했습니다. 배포가 끝나면 홈페이지에서 확인할 수 있습니다.' + (response.warning ? ' ' + response.warning : ''),Boolean(response.warning));
  }catch(error){note(error.message,true);}
  finally{lock(false);}
});
document.addEventListener('keydown',event=>{
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(dirty&&!busy&&!workspace.hidden)form.requestSubmit();}
});
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
bindLogin(latest => {
  if (!dirty) ({state,version}=latest);
  versions=undefined;
  workspace.hidden=false;
  prepareSchedule(scheduleContext());
  note(dirty ? '저장하지 않은 변경이 있습니다.' : '홈페이지에 반영 버튼을 누르면 저장됩니다.');
  render();
});
