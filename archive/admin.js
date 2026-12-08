import {fonts,colors,layouts,stateIssue,publicState,normalize,watermarkPositions,arrange,textSizes} from './model.js?v=11';
import {bindLogin,photoUrl,stagePhoto,publishArchive,readCalendar,store} from './admin-session.js';
import {parseSchedule} from './schedule.js';
import {preparePhoto} from './image-tools.js';
import {seriesPath} from './seo.js';
import {live} from './config.js';
import {mountGalleries} from './admin-galleries.js';
import {mountWardrobe,wardrobePreviewMessage,wardrobeChanges,wardrobeSaved,wardrobeProblem,moveWardrobeItem} from './admin-wardrobe.js';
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
const sections={photos:'사진',projects:'프로젝트·가이드',categories:'분류',packages:'촬영 상품',wardrobe:'의상 가이드',site:'메뉴·연락처',seo:'검색·공유·통계',design:'색상·글꼴',events:'일정',galleries:'고객 갤러리',history:'변경 기록'};
const groups=[['홈페이지',['photos','projects','categories','packages','wardrobe','site','seo','design']],['운영',['events','galleries','history']]];
const svg=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const icons={
  photos:svg('M4 5h16v14H4zM4 15l4.5-4.5 4 4 2.5-2.5L20 17M15.5 9.5h.01'),
  projects:svg('M3 7h7l2 2h9v10H3zM3 7V5h6'),
  categories:svg('M3 12V4h8l10 10-8 8zM7.5 8.5h.01'),
  packages:svg('M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9'),
  site:svg('M5 4h14v16H5zM8 9h8M8 13h8M8 17h5'),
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
let state,version,section='photos',projectId='',openPhoto='',busy=false,dirty=false,drag,previewPath,versions;
const picked=new Set();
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
  if (section === 'wardrobe') {
    const message = wardrobePreviewMessage();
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
  frame.contentWindow?.postMessage({kind:'yoogeeone-archive-preview',state:draft},location.origin);
}
function mark(){
  dirty=true;
  submit.disabled=busy;
  note('저장하지 않은 변경이 있습니다.');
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
    + '<ul class="entry-list">'+state.categories.map((item,i)=>sortable(item,'categories',i,state.categories.length,input('분류 이름','categories.'+i+'.name',item.name,'text','maxlength="60"'),btn('remove','삭제'))).join('')+'</ul>';
}

function projects(){
  const active=activeProject();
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
  return '<div class="field-grid">'+Object.entries(colors).map(([key,name])=>`<div class="color-row">${input(name+' HEX','theme.'+key,t[key],'text','maxlength="7"')}${input('색상 선택','theme.'+key,t[key],'color')}</div>`).join('')+'</div>'
    + '<div class="field-grid">'+select('제목·본문 글꼴','theme.font',t.font,opts)+select('메타데이터·캡션 글꼴','theme.metaFont',t.metaFont,opts)
    +input('전체 글자 크기 (%)','theme.size',t.size,'number','min="80" max="125"')+select('배치 방식','theme.layout',t.layout,Object.entries(layouts))
    +input('PC 열 수','theme.columns',t.columns,'number','min="2" max="5"')+input('모바일 열 수','theme.mobileColumns',t.mobileColumns,'number','min="1" max="2"')
    +input('사진 간격 (px)','theme.gap',t.gap,'number','min="6" max="40"')+'</div>'
    +'<h3>글자 크기 따로 정하기</h3><p class="note">전체 글자 크기 위에 곱해집니다. 100%가 기본이고, 50~200% 사이로 정할 수 있어요. 바꾸면 미리보기에 바로 보입니다.</p>'
    +'<div class="size-grid">'+textSizes.map(([key,label])=>`<label class="field size-field">${esc(label)}<span class="size-pair"><input type="range" min="50" max="200" step="5" data-field="theme.${key}" value="${t[key]}" aria-label="${esc(label)} 슬라이더"><input type="number" min="50" max="200" data-field="theme.${key}" value="${t[key]}"></span></label>`).join('')+'</div>'
    +check('작성한 설명을 사진 아래에도 표시','theme.captions',t.captions)
    +'<p class="note">설명은 사진 확대 화면에도 나타납니다.</p>'
    +'<h3>업로드 워터마크</h3><p class="note">켜 두면 이후 올리는 사진에 글자가 새겨집니다. 이미 올린 사진은 바뀌지 않습니다.</p>'
    +check('새로 올리는 사진에 워터마크 넣기','watermark.enabled',state.watermark.enabled)
    +'<div class="field-grid">'+input('워터마크 글자','watermark.text',state.watermark.text,'text','maxlength="60" placeholder="© '+esc(state.brand)+'"')
    +select('위치','watermark.position',state.watermark.position,Object.entries(watermarkPositions))
    +input('불투명도 (%)','watermark.opacity',state.watermark.opacity,'number','min="10" max="90"')+'</div>';
}

function events(){
  return '<div class="section-head"><p class="note">등록한 일정은 Contact 달력에 표시됩니다.</p>'+btn('add-event','일정 추가')+'</div>'
    +'<details><summary>Google Sheets 일정 가져오기</summary><p class="note">날짜와 일정 열이 있는 CSV를 사용하세요. 날짜 형식은 YYYY-MM-DD입니다. 가져온 일정만 교체됩니다.</p><div class="field-grid">'
    +'<label class="field">게시한 Google Sheets CSV 링크<input type="url" id="sheet-url" maxlength="1500"></label>'
    +btn('sheet-link','링크로 가져오기')+'</div><label class="upload">CSV 파일 선택<input type="file" id="sheet-file" accept=".csv,text/csv"></label></details>'
    +'<ul class="entry-list">'+state.events.map((item,i)=>sortable(item,'events',i,state.events.length,
    input('날짜','events.'+i+'.date',item.date,'date')+input('일정','events.'+i+'.title',item.title,'text','maxlength="140"'),btn('remove','삭제'))).join('')+'</ul>';
}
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

function history(){
  if(!versions){
    store().history().then(list=>{versions=list;if(section==='history')render();},error=>{versions=[];note(error.message,true);if(section==='history')render();});
    return '<p class="note">변경 기록을 불러오는 중입니다.</p>';
  }
  const format=date=>date?new Date(date).toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'}):'';
  return '<div class="section-head"><p class="note">저장할 때마다 GitHub에 기록이 남습니다. 버전을 불러오면 편집 화면에 열리고, 홈페이지에 반영해야 실제로 되돌려집니다.</p>'+btn('reload-history','새로고침')+'</div>'
    +'<ul class="entry-list">'+versions.map((item,i)=>`<li class="manage-row" data-version="${esc(item.sha)}"><div class="row-content"><span>${esc(format(item.date))}</span><span class="note">${esc(item.message)} · ${esc(item.sha.slice(0,7))}${i===0?' · 현재 버전':''}</span></div><div class="row-controls">${i?btn('load-version','이 버전 불러오기'):''}</div></li>`).join('')+'</ul>';
}

function galleries(){return '<div id="gallery-root"></div>';}
function wardrobe(){return '<div id="wardrobe-root"></div>';}
const renderers={photos,projects,categories,packages,wardrobe,site,seo,design,events,galleries,history};

function render(focus){
  tabs.innerHTML=groups.map(([group,ids])=>`<p class="nav-group">${group}</p>`+ids.map(id=>`<button type="button" data-panel="${id}" aria-pressed="${section===id}">${icons[id]}<span>${sections[id]}</span></button>`).join('')).join('');
  title.textContent=sections[section];
  const hidden=list=>list.filter(item=>item.hidden).length;
  meta.textContent=section==='photos'?`전체 ${state.photos.length}장`+(hidden(state.photos)?` · 숨김 ${hidden(state.photos)}장`:'')
    :section==='projects'?`${state.projects.length}개`:section==='packages'?`${state.packages.length}개`:section==='events'?`${state.events.length}개`:'';
  syncPreview();
  fields.innerHTML=renderers[section]();
  form.dataset.standalone=String(standalone.has(section));
  if(section==='wardrobe')mountWardrobe(fields.querySelector('#wardrobe-root'),{store,note,mark,preview:updatePreview});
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
  }else if(el.dataset.g!==undefined)moveWardrobeItem(Number(el.dataset.g),from,to);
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
  const base=section==='wardrobe'?'/costume/?preview=1':section==='projects'&&projectId?'/?preview=1&series='+encodeURIComponent(projectId):'/?preview=1';
  const target=base+'&fresh='+previewStamp;
  if(target!==previewPath){frame.src=target;previewPath=target;}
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
  const issue=stateIssue(state)||wardrobeProblem();
  if(issue)return note(issue,true);
  lock(true);
  note('GitHub에 저장하고 있습니다.');
  try {
    const more=await wardrobeChanges();
    const response=await publishArchive(state,version,(done,total)=>note(`GitHub에 저장하고 있습니다. 파일 ${done+1} / ${total}`),more);
    wardrobeSaved();
    versions=undefined;
    version=response.version;
    dirty=false;
    note('GitHub에 저장했습니다. 배포가 끝나면 홈페이지에서 확인할 수 있습니다.' + (response.warning ? ' ' + response.warning : ''),Boolean(response.warning));
  }catch(error){note(error.message,true);}
  finally{lock(false);}
});
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
bindLogin(latest => {
  if (!dirty) ({state,version}=latest);
  versions=undefined;
  workspace.hidden=false;
  note(dirty ? '저장하지 않은 변경이 있습니다.' : '홈페이지에 반영 버튼을 누르면 저장됩니다.');
  render();
});
