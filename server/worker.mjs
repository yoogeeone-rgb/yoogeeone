import {stateIssue,publicState,isMedia,mediaPath} from './model.mjs';
import {isOwner,login} from './auth.mjs';
import {storeMedia,findMedia,readMedia,deleteMedia} from './media.mjs';
import seed from './seed.json' with {type:'json'};

const websiteOrigins=new Set(['https://yoogeeone.kr','https://www.yoogeeone.kr']);
const mediaTypes=new Set(['image/jpeg','image/png','image/webp','image/avif']);
const secured={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'};
const maxUpload=12*1024*1024;
const maxState=2*1024*1024;

function json(value,status=200,extra={}){
  return Response.json(value,{status,headers:{...secured,...extra}});
}
const failure=(error,status)=>json({error},status);
const photoIds=state=>new Set([...state.photos,...state.projects.flatMap(project=>project.photos)].filter(photo=>isMedia(photo.full,photo.id)).map(photo=>photo.id));

async function readState(env){
  const saved=await env.DB.prepare('SELECT version, state FROM archive_state WHERE id=1').first();
  return saved?{state:JSON.parse(saved.state),version:saved.version}:{state:seed,version:0};
}

async function readBytes(body,limit){
  if(!body)return new Uint8Array();
  const reader=body.getReader(),chunks=[];
  let size=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>limit){await reader.cancel();return null;}
    chunks.push(value);
  }
  const result=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}
  return result;
}

function imageMatches(bytes,type){
  const word=(a,b)=>String.fromCharCode(...bytes.subarray(a,b));
  if(type==='image/jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(type==='image/png')return bytes[0]===137&&word(1,4)==='PNG'&&bytes[4]===13&&bytes[5]===10;
  if(type==='image/webp')return word(0,4)==='RIFF'&&word(8,12)==='WEBP';
  return word(4,8)==='ftyp'&&/avif|avis/.test(word(8,36));
}

async function upload(request,env){
  const type=request.headers.get('Content-Type');
  if(!mediaTypes.has(type))return failure('지원하지 않는 이미지 형식입니다.',415);
  const image=await readBytes(request.body,maxUpload);
  if(!image)return failure('사진은 한 장당 12 MB까지 업로드할 수 있습니다.',413);
  if(!imageMatches(image,type))return failure('이미지 파일 형식과 내용을 확인해 주세요.',400);
  const id=crypto.randomUUID();
  await storeMedia(env.DB,id,image,type);
  return json({id,src:mediaPath(id)});
}

async function save(request,env,ctx){
  const bytes=await readBytes(request.body,maxState);
  if(!bytes)return failure('한 번에 저장할 수 있는 데이터 용량을 초과했습니다.',413);
  let input;
  try{input=JSON.parse(new TextDecoder().decode(bytes));}catch{return failure('저장할 내용을 읽지 못했습니다.',400);}
  const {state,version}=input??{};
  const issue=stateIssue(state);
  if(issue)return failure(issue,400);
  const previous=await readState(env);
  const conflict=()=>failure('다른 창에서 먼저 저장했습니다. 페이지를 다시 열어 최신 내용을 불러와 주세요.',409);
  if(version!==previous.version)return conflict();
  const before=photoIds(previous.state),after=photoIds(state);
  const additions=[...after].filter(id=>!before.has(id));
  for(let offset=0;offset<additions.length;offset+=30){
    const requested=additions.slice(offset,offset+30);
    const found=await findMedia(env.DB,requested);
    if(found.size!==requested.length)return failure('업로드를 완료하지 못한 사진이 있습니다.',400);
  }
  const changed=await env.DB.prepare(
    'INSERT INTO archive_state(id,version,state) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,state=excluded.state WHERE archive_state.version=?'
  ).bind(version+1,JSON.stringify(state),version).run();
  if(changed.meta.changes!==1)return conflict();
  const deleted=[...before].filter(id=>!after.has(id));
  if(deleted.length)ctx.waitUntil(deleteMedia(env.DB,deleted).catch(()=>{}));
  return json({version:version+1});
}

async function pictureFile(request,env,id){
  if(!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(id))return failure('사진을 찾을 수 없습니다.',404);
  if(!await isOwner(request,env)&&!photoIds(publicState((await readState(env)).state)).has(id))return failure('사진을 찾을 수 없습니다.',404);
  const file=await readMedia(env.DB,id,request.method==='HEAD');
  if(!file)return failure('사진을 찾을 수 없습니다.',404);
  return new Response(file.body,{headers:{
    ...secured,'Content-Type':file.media_type,'Content-Length':String(file.byte_length),
  }});
}

async function sheets(request){
  const body=await readBytes(request.body,1700);
  let url;
  try{url=new URL(JSON.parse(new TextDecoder().decode(body)).url);}catch{return failure('게시한 Google Sheets CSV 링크를 넣어 주세요.',400);}
  if(url.origin!=='https://docs.google.com'||url.username||url.password
    || !/^\/spreadsheets\/d\/(?:e\/)?[a-zA-Z0-9_-]{15,180}\/pub$/.test(url.pathname)
    ||url.searchParams.get('output')!=='csv')return failure('Google Sheets에서 웹에 게시한 CSV 링크를 넣어 주세요.',400);
  const entered=url;
  url=new URL(entered.origin+entered.pathname+'?output=csv');
  const gid=entered.searchParams.get('gid');
  if(gid&&/^\d{1,15}$/.test(gid)){url.searchParams.set('gid',gid);url.searchParams.set('single','true');}
  const signal=AbortSignal.timeout(8500);
  for(let hop=0;hop<4;hop++){
    const response=await fetch(url,{redirect:'manual',signal});
    if([301,302,303,307,308].includes(response.status)){
      const dest=response.headers.get('Location');
      if(!dest)break;
      url=new URL(dest,url);
      if(url.protocol!=='https:'||url.username||url.password||url.port
        || !(url.hostname==='docs.google.com'||url.hostname.endsWith('.googleusercontent.com')))break;
      continue;
    }
    if(!response.ok||!response.headers.get('Content-Type')?.toLowerCase().includes('text/csv'))break;
    const csv=await readBytes(response.body,256*1024);
    if(!csv)return failure('CSV는 256 KB까지 읽을 수 있습니다.',413);
    return json({csv:new TextDecoder().decode(csv)});
  }
  return failure('게시된 시트를 읽지 못했습니다. 웹 게시 설정과 형식을 확인해 주세요.',422);
}

const publicCors = origin => ({
  'Vary':'Origin',
  ...(websiteOrigins.has(origin) ? {'Access-Control-Allow-Origin':origin} : {}),
});

async function route(request,env,ctx) {
  const {pathname:path}=new URL(request.url);
  const origin=request.headers.get('Origin');
  const allowed=websiteOrigins.has(origin);
  const get=request.method==='GET'||request.method==='HEAD';

  if (request.method==='OPTIONS') {
    if (!allowed) return failure('허용된 관리자 주소에서 다시 시도해 주세요.',403);
    return new Response(null,{status:204,headers:{
      ...publicCors(origin),
      'Access-Control-Allow-Methods':'GET, HEAD, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers':'Authorization, Content-Type',
      'Access-Control-Max-Age':'600',
    }});
  }
  if (path==='/api/public'&&get) return json(publicState((await readState(env)).state));
  if (path.startsWith('/api/media/')&&get) return pictureFile(request,env,path.slice(11));
  if (path==='/api/login'&&request.method==='POST') {
    if (!allowed) return failure('허용된 관리자 주소에서 다시 시도해 주세요.',403);
    const result=await login(request,env,readBytes);
    return result.session ? json({session:result.session}) : failure(result.error,result.status);
  }
  if (path==='/api/admin'||path.startsWith('/api/admin/')) {
    if (!allowed) return failure('허용된 관리자 주소에서 다시 시도해 주세요.',403);
    if (!await isOwner(request,env)) return failure('관리자 비밀번호를 입력해 다시 로그인해 주세요.',401);
    if (path==='/api/admin'&&get) return json(await readState(env));
    if (path==='/api/admin'&&request.method==='PUT') return save(request,env,ctx);
    if (path==='/api/admin/upload'&&request.method==='POST') return upload(request,env);
    if (path==='/api/admin/schedule'&&request.method==='POST') return sheets(request);
  }
  return failure('요청한 페이지를 찾을 수 없습니다.',404);
}

export default {
  async fetch(request,env,ctx) {
    let result;
    try {
      result=await route(request,env,ctx);
    } catch {
      result=failure('서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',503);
    }
    const headers=new Headers(result.headers);
    for (const [name,value] of Object.entries(publicCors(request.headers.get('Origin')))) headers.set(name,value);
    return new Response(result.body,{status:result.status,headers});
  },
};
