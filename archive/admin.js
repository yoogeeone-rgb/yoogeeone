import {fonts,colors,layouts,stateIssue,publicState} from './model.js';
import {bindLogin,photoUrl,stagePhoto,publishArchive,readCalendar} from './admin-session.js';
import {parseSchedule} from './schedule.js';

const tabs=document.querySelector('#panel-tabs');
const title=document.querySelector('#panel-title');
const form=document.querySelector('#editor');
const fields=document.querySelector('#fields');
const submit=form.querySelector('button[type=submit]');
const status=document.querySelector('#status');
const workspace=document.querySelector('#workspace');
const frame=document.querySelector('#draft-frame');
const preview=document.querySelector('#preview');
const mediaTypes=new Set(['image/jpeg','image/png','image/webp','image/avif']);
const sections={photos:'아카이브 사진',projects:'프로젝트',categories:'분류',site:'메뉴·연락처',design:'색상·글꼴',events:'일정'};
const labelByPage={portfolio:'Portfolio',contact:'Contact',instagram:'Instagram'};
let state,version,section='photos',projectId='',openPhoto='',busy=false,dirty=false,drag,previewPath;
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
  if (preview.hidden || !frame.src) return;
  const draft = publicState(state);
  const photos = [...draft.photos,...draft.projects.flatMap(project => project.photos)];
  for (const photo of photos) {
    photo.thumb = photoUrl(photo.thumb);
    photo.full = photoUrl(photo.full);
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
    <div class="row-content"><span class="grip" draggable="true" title="드래그 정렬" aria-hidden="true">⠿</span>${content}</div>
    <div class="row-controls">${btn('up','↑','aria-label="위로 이동"'+(!i?' disabled':''))}${btn('down','↓','aria-label="아래로 이동"'+(i===length-1?' disabled':''))}${controls}</div>
    ${openPhoto===item.id&&photoList(path)?photoFields(item,path,i):''}</li>`;
}
const uploaded=(path,replace='')=>`<label class="upload">${replace?'사진 교체':'사진 업로드'}<input type="file" accept="image/*,.heic,.heif" data-upload="${path}" ${replace?`data-replace="${esc(replace)}"`:'multiple'}></label>`;

function photoFields(item,path,i){
  const category=[['','미분류'],...state.categories.map(c=>[c.id,c.name])];
  const base=path+'.'+i+'.';
  return `<div class="photo-fields"><div class="field-grid">${select('분류',base+'category',item.category,category)}${input('대체 텍스트',base+'alt',item.alt,'text','maxlength="180"')}</div>${area('사진 설명',base+'caption',item.caption,1800)}${uploaded(path,item.id)}</div>`;
}

function showPhotos(photos,path){
  const project=path==='projectPhotos'?activeProject():null;
  const thumb=item=>photoUrl(item.thumb);
  return `<ul class="photo-list">${photos.map((item,i)=>sortable(item,path,i,photos.length,
    `<div class="thumb" draggable="true" title="사진 드래그 정렬"><img src="${esc(thumb(item))}" alt="" loading="lazy"></div>
    <div class="row-caption">${esc(item.alt || item.caption || '사진 '+(i+1))}${item.hidden?' <span>· 숨김</span>':''}</div>`,
    btn('edit-photo',openPhoto===item.id?'접기':'편집')+btn('visibility',item.hidden?'공개':'숨기기')
    +(project?btn('cover',item.id===project.cover?'대표 사진':'대표로 설정',item.id===project.cover?'disabled':''):'')
    +btn('remove','삭제'))).join('')}</ul>`;
}

function photos(){
  return `<div class="section-head"><span class="note">${state.photos.length}장 · 썸네일 드래그 또는 ↑↓로 정렬할 수 있습니다.</span>${uploaded('photos')}</div>`
    + showPhotos(state.photos,'photos');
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
    btn('edit-project',item.id===projectId?'편집 중':'편집')+btn('visibility',item.hidden?'공개':'숨기기')+btn('remove','삭제'))).join('')+'</ul>'
    + (active?`<section class="project-editor"><div class="field-grid">${input('프로젝트 이름','project.title',active.title,'text','maxlength="140"')}
    ${input('크레딧','project.credits',active.credits,'text','maxlength="300"')}</div>${area('프로젝트 소개','project.description',active.description,2500)}
    <div class="section-head"><h3>프로젝트 사진</h3>${uploaded('projectPhotos')}</div>${showPhotos(active.photos,'projectPhotos')}</section>`:'');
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
    +input('글자 크기 (%)','theme.size',t.size,'number','min="80" max="125"')+select('배치 방식','theme.layout',t.layout,Object.entries(layouts))
    +input('PC 열 수','theme.columns',t.columns,'number','min="2" max="5"')+input('모바일 열 수','theme.mobileColumns',t.mobileColumns,'number','min="1" max="2"')
    +input('사진 간격 (px)','theme.gap',t.gap,'number','min="6" max="40"')+'</div>'
    +check('작성한 설명을 사진 아래에도 표시','theme.captions',t.captions)
    +'<p class="note">설명은 사진 확대 화면에도 나타납니다.</p>';
}

function events(){
  return '<div class="section-head"><p class="note">등록한 일정은 Contact 달력에 표시됩니다.</p>'+btn('add-event','일정 추가')+'</div>'
    +'<details><summary>Google Sheets 일정 가져오기</summary><p class="note">날짜와 일정 열이 있는 CSV를 사용하세요. 날짜 형식은 YYYY-MM-DD입니다. 가져온 일정만 교체됩니다.</p><div class="field-grid">'
    +'<label class="field">게시한 Google Sheets CSV 링크<input type="url" id="sheet-url" maxlength="1500"></label>'
    +btn('sheet-link','링크로 가져오기')+'</div><label class="upload">CSV 파일 선택<input type="file" id="sheet-file" accept=".csv,text/csv"></label></details>'
    +'<ul class="entry-list">'+state.events.map((item,i)=>sortable(item,'events',i,state.events.length,
    input('날짜','events.'+i+'.date',item.date,'date')+input('일정','events.'+i+'.title',item.title,'text','maxlength="140"'),btn('remove','삭제'))).join('')+'</ul>';
}
const renderers={photos,projects,categories,site,design,events};

function render(focus){
  tabs.innerHTML=Object.entries(sections).map(([id,label])=>`<button type="button" data-panel="${id}" aria-pressed="${section===id}">${label}</button>`).join('');
  title.textContent=sections[section];
  fields.innerHTML=renderers[section]();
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
  if ((photoList(path)||path==='projects'||path==='categories')&&!confirm('이 항목을 삭제할까요? 홈페이지에 반영하기 전까지 공개 화면에는 그대로 표시됩니다.')) return;
  if (path==='categories') {
    for (const photo of [...state.photos,...state.projects.flatMap(project=>project.photos)]) if (photo.category===entry.id) photo.category='';
  }
  if(path==='projects'&&projectId===entry.id)projectId='';
  if(path==='projectPhotos'&&activeProject().cover===entry.id)activeProject().cover='';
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
  openPhoto='';
  render();
  tabs.querySelector('[aria-pressed=true]')?.focus();
  if(section==='design'&&preview.hidden)document.querySelector('#preview-toggle').click();
});
fields.addEventListener('input',event=>{
  const el=event.target,path=el.dataset.field;
  if(!path||busy)return;
  const parts=path.split('.');
  let object=state;
  if(parts[0]==='project'){parts.shift();object=activeProject();}
  if(parts[0]==='projectPhotos'){parts.shift();object=activeProject().photos;}
  while(parts.length>1)object=object[parts.shift()];
  const value=el.type==='checkbox'?el.checked:el.type==='number'?el.valueAsNumber:el.value;
  object[parts[0]]=value;
  if(el.type==='color'||/^#[a-f\d]{6}$/i.test(el.value)) {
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
  if(action==='edit-project'){projectId=item.id;openPhoto='';return render('[data-field="project.title"]');}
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
    state.projects.push({id:projectId,title:'새 프로젝트',description:'',credits:'',cover:'',photos:[],hidden:true});
    mark();return render('[data-field="project.title"]');
  }
  if(action==='add-event') {
    state.events.push({id:objectId(),date:'',title:''});
    mark();return render(`[data-field="events.${state.events.length-1}.date"]`);
  }
  if(action==='visibility')item.hidden=!item.hidden;
  if(action==='cover')activeProject().cover=item.id;
  mark();
  render();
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

async function photoFile(source){
  let file=source;
  const heic=/heic|heif/i.test(file.type)||/\.hei[cf]$/i.test(file.name);
  if(!heic&&!mediaTypes.has(file.type))throw new Error('JPG, PNG, WebP, AVIF, HEIC 사진을 선택해 주세요.');
  const url=URL.createObjectURL(file), image=new Image();
  image.src=url;
  try {
    await image.decode();
    let width=image.naturalWidth,height=image.naturalHeight;
    if(heic||file.size>12*1024*1024) {
      if(!width||!height)throw new Error('이미지 크기를 읽지 못했습니다.');
      const canvas=document.createElement('canvas'), scale=Math.min(1,4200/Math.max(width,height));
      width=Math.max(1,Math.round(width*scale));height=Math.max(1,Math.round(height*scale));
      canvas.width=width;canvas.height=height;canvas.getContext('2d',{alpha:false}).drawImage(image,0,0,width,height);
      file=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92));
      if(!file)throw new Error('JPG로 변환하지 못했습니다.');
    }
    if(file.size>12*1024*1024)throw new Error('사진은 한 장당 12 MB까지 업로드할 수 있습니다.');
    return {file,width,height};
  } catch(error) {throw new Error(error.message||'사진을 읽지 못했습니다. JPG로 저장해 올려 주세요.');}
  finally {URL.revokeObjectURL(url);}
}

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
        const {file,width,height}=await photoFile(source);
        const data=stagePhoto(file);
        const photo={id:data.id,full:data.src,thumb:data.src,srcset:'',width,height,alt:'',caption:'',category:'',hidden:false};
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
    else note('사진을 추가했습니다. 홈페이지에 반영하면 GitHub에 저장됩니다.');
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
  if(busy||!input.files?.length)return;
  if(input.dataset.upload)uploadFiles(input);
  if(input.id==='sheet-file')importSheet(()=>{
    const file=input.files[0];
    if(file.size>256*1024)throw Error('CSV는 256 KB까지 읽을 수 있습니다.');
    return file.text();
  });
});
document.querySelector('#preview-toggle').addEventListener('click',event=>{
  preview.hidden=!preview.hidden;
  event.currentTarget.setAttribute('aria-expanded',String(!preview.hidden));
  if(!preview.hidden){
    const target=section==='projects'&&projectId?'/?preview=1&series='+encodeURIComponent(projectId):'/?preview=1';
    if(target!==previewPath){frame.src=target;previewPath=target;}
    else updatePreview();
  }
});
frame.addEventListener('load',updatePreview);
preview.addEventListener('click',event=>{
  const button=event.target.closest('[data-viewport]');
  if(!button)return;
  frame.dataset.mobile=String(button.dataset.viewport==='mobile');
  preview.querySelectorAll('[data-viewport]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
});
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(busy||!dirty)return;
  const issue=stateIssue(state);
  if(issue)return note(issue,true);
  lock(true);
  note('GitHub에 저장하고 있습니다.');
  try {
    const response=await publishArchive(state,version);
    version=response.version;
    dirty=false;
    note('GitHub에 저장했습니다. 배포가 끝나면 홈페이지에서 확인할 수 있습니다.' + (response.warning ? ' ' + response.warning : ''),Boolean(response.warning));
  }catch(error){note(error.message,true);}
  finally{lock(false);}
});
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
bindLogin(latest => {
  if (!dirty) ({state,version}=latest);
  workspace.hidden=false;
  note(dirty ? '저장하지 않은 변경이 있습니다.' : '홈페이지에 반영 버튼을 누르면 저장됩니다.');
  render();
});
