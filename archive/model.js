export const fonts = {
  hanken:['Hanken Grotesk','"Hanken Grotesk",SUIT,Arial,sans-serif'],
  inter:['Inter Tight','"Inter Tight",SUIT,Arial,sans-serif'],
  suit:['SUIT','SUIT,Arial,sans-serif'],
  system:['System','system-ui,SUIT,sans-serif'],
  georgia:['Georgia','Georgia,serif'],
  space:['Space Mono','"Space Mono",SUIT,monospace'],
  mono:['Monospace','monospace'],
};
export const colors = {background:'배경',title:'제목',menu:'메뉴·로고',subtitle:'부제',text:'본문',caption:'캡션',footer:'푸터'};
/* Size of each kind of text, in % on top of the overall size. */
export const textSizes = [['titleSize','제목 (Archive 큰 제목)','--title-scale'],['menuSize','메뉴 (Portfolio·Contact)','--menu-scale'],['textSize','본문','--text-scale'],['metaSize','캡션·메타 (분류·사진 수·설명·푸터)','--meta-scale']];
export const layouts = {masonry:'원본 비율 연속 열',grid:'나란히',aligned:'두 열 정렬',staggered:'지그재그'};
export const idValid = id => typeof id === 'string' && /^[a-z0-9-]{1,64}$/.test(id);
export const hex = value => typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value);
export const validEmail = value => typeof value === 'string' && /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value);
const text = (value,length) => typeof value === 'string' && value.length <= length;
const filled = (value,length) => text(value,length) && Boolean(value.trim());
const integer = (value,min,max) => Number.isInteger(value) && value >= min && value <= max;
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
const validList = (value,limit,test) => Array.isArray(value) && value.length <= limit
  && value.every(item=>isRecord(item) && idValid(item.id) && test(item))
  && new Set(value.map(item=>item.id)).size === value.length;
export const mediaPath = id => '/api/media/' + id;
const staticPhoto = /^\/(?:assets\/[a-zA-Z0-9_./-]+\.(?:webp|jpg|jpeg|png|avif)|archive\/esmod-group\.jpg)$/i;
const isStatic = value => typeof value === 'string' && !value.includes('..') && staticPhoto.test(value);
export const isMedia = (path,id) => path === mediaPath(id) && /^[a-f0-9-]{36}$/.test(id);
export const validImage = photo => (isStatic(photo.full) && isStatic(photo.thumb)
  && (photo.srcset === '' || (text(photo.srcset,450) && photo.srcset.split(', ').every(entry=>{
    const [path,size,...rest] = entry.split(' ');
    return !rest.length && isStatic(path) && /^\d{1,5}w$/.test(size);
  })))) || (isMedia(photo.full,photo.id) && photo.thumb === photo.full && photo.srcset === '');
export const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().startsWith(value);
};

function issueTheme(theme) {
  return !isRecord(theme) || Object.keys(colors).some(role=>!hex(theme[role])) || !Object.hasOwn(fonts,theme.font)
    || !Object.hasOwn(fonts,theme.metaFont) || !Object.hasOwn(layouts,theme.layout)
    || !integer(theme.columns,2,5) || !integer(theme.mobileColumns,1,2) || !integer(theme.gap,6,40)
    || !integer(theme.size,80,125) || typeof theme.captions !== 'boolean'
    || textSizes.some(([key]) => !integer(theme[key],50,200));
}

export function stateIssue(state) {
  if (!isRecord(state) || !filled(state.title,70) || !filled(state.brand,55) || !text(state.location,75) || !text(state.intro,170)
    || typeof state.logo !== 'boolean') return '기본 정보를 확인해 주세요.';
  if (!validList(state.links,3,item=>['portfolio','contact','instagram'].includes(item.id) && filled(item.label,32)) || state.links.length !== 3) return '메뉴 3개의 이름을 입력해 주세요.';
  const c = state.contact;
  if (!isRecord(c) || !filled(c.name,90) || !text(c.phone,35) || !validEmail(c.email) || !text(c.address,170)
    || !/^https:\/\/(?:www\.)?instagram\.com\/[a-z0-9_.]+\/?$/i.test(c.instagram)) return '연락처 또는 인스타그램 주소를 확인해 주세요.';
  if (issueTheme(state.theme)) return '디자인 설정의 색상, 글꼴 또는 간격을 확인해 주세요.';
  if (!validList(state.categories,60,item=>filled(item.name,60))) return '분류 이름을 확인해 주세요.';
  const categories = new Set(state.categories.map(item=>item.id));
  const photo = item => validImage(item) && integer(item.width,1,16000) && integer(item.height,1,16000) && text(item.alt,180) && text(item.caption,1800)
    && typeof item.hidden === 'boolean' && (item.pinned === undefined || typeof item.pinned === 'boolean')
    && (item.category === '' || categories.has(item.category));
  if (!validList(state.photos,1200,photo)) return '아카이브 사진의 형식과 분류를 확인해 주세요.';
  if (!validList(state.projects,120,item=>filled(item.title,140) && text(item.description,2500) && text(item.credits,300)
    && typeof item.hidden === 'boolean' && validList(item.photos,300,photo)
    && (item.cover === '' || item.photos.some(photo=>photo.id === item.cover)))) return '프로젝트의 제목·대표 사진·내용을 확인해 주세요.';
  if (!validList(state.events,400,item=>validDate(item.date) && (item.title === undefined || text(item.title,140))
    && (item.source === undefined || item.source === 'sheet'))) return '일정에 유효한 날짜와 제목을 입력해 주세요.';
  if (!validList(state.projects,120,item=>typeof item.unlisted === 'boolean' && typeof item.guide === 'boolean')) return '프로젝트 공개 방식을 확인해 주세요.';
  if (!validList(state.packages,40,item=>filled(item.name,80) && text(item.price,60) && text(item.description,800)
    && typeof item.hidden === 'boolean')) return '촬영 상품의 이름과 가격을 확인해 주세요.';
  const s = state.seo;
  if (!isRecord(s) || !text(s.title,70) || !text(s.description,200) || !text(s.image,64)) return '검색·공유 설정을 확인해 주세요.';
  if (!verificationValid(s.verification)) return 'Google Search Console 확인 코드는 content="…" 안의 값만 넣어 주세요.';
  if (!isRecord(state.inquiry) || typeof state.inquiry.enabled !== 'boolean' || !text(state.inquiry.note,400)) return '문의 양식 설정을 확인해 주세요.';
  if (typeof state.shuffle !== 'boolean') return '랜덤 배치 설정을 확인해 주세요.';
  if (!analyticsValid(state.analytics)) return 'GoatCounter 코드는 영문 소문자·숫자·하이픈만 쓸 수 있습니다.';
  const w = state.watermark;
  if (!isRecord(w) || typeof w.enabled !== 'boolean' || !text(w.text,60) || !Object.hasOwn(watermarkPositions,w.position)
    || !integer(w.opacity,10,90)) return '워터마크 설정을 확인해 주세요.';
  return '';
}

export const watermarkPositions = {br:'오른쪽 아래',bl:'왼쪽 아래',center:'가운데'};
export const verificationValid = value => value === '' || (typeof value === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(value));
export const analyticsValid = value => value === '' || (typeof value === 'string' && /^[a-z0-9-]{1,50}$/.test(value));

/* Fill settings added after the first archive snapshot so older files keep working. */
export function normalize(state) {
  const record = value => isRecord(value) ? value : {};
  const seo = record(state.seo), inquiry = record(state.inquiry), watermark = record(state.watermark);
  const sizes = Object.fromEntries(textSizes.map(([key]) => [key, 100]));
  return {
    ...state,
    projects:(state.projects ?? []).map(project => ({unlisted:false,guide:false,...project})),
    events:state.events ?? [],
    theme:{...sizes, ...record(state.theme)},
    packages:Array.isArray(state.packages) ? state.packages : [],
    seo:{title:'',description:'',image:'',verification:'',...seo},
    inquiry:{enabled:true,note:'',...inquiry},
    analytics:typeof state.analytics === 'string' ? state.analytics : '',
    shuffle:state.shuffle === true,
    watermark:{enabled:false,text:'',position:'br',opacity:45,...watermark},
  };
}

export function publicState(state) {
  const shown = photos => photos.filter(photo=>!photo.hidden).map(({hidden,...photo})=>photo);
  return {
    ...state,
    packages:(state.packages ?? []).filter(item=>!item.hidden).map(({hidden,...item})=>item),
    photos:shown(state.photos),
    projects:state.projects.filter(project=>!project.hidden).map(({hidden,...project})=>{
      const photos = shown(project.photos);
      const cover = photos.some(photo => photo.id === project.cover) ? project.cover : '';
      return {...project,photos,cover};
    }),
  };
}

export function applyTheme(root, theme) {
  for (const key of Object.keys(colors)) if (hex(theme[key])) root.style.setProperty('--'+key,theme[key]);
  root.style.setProperty('--font',fonts[theme.font][1]);
  root.style.setProperty('--meta-font',fonts[theme.metaFont][1]);
  root.style.setProperty('--scale',String(theme.size/100));
  for (const [key,,variable] of textSizes) root.style.setProperty(variable,String(theme.size/100 * (theme[key] ?? 100)/100));
  root.style.setProperty('--columns',String(theme.columns));
  root.style.setProperty('--mobile-columns',String(theme.mobileColumns));
  root.style.setProperty('--gap',theme.gap+'px');
}

/* Random order that keeps pinned photos in their places. The same seed gives the same order,
   so the live preview does not jump while editing. */
export function arrange(list, seed = Math.floor(Math.random() * 2 ** 32)) {
  let t = seed >>> 0;
  const random = () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const free = list.filter(item => !item.pinned);
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [free[i], free[j]] = [free[j], free[i]];
  }
  let next = 0;
  return list.map(item => item.pinned ? item : free[next++]);
}
