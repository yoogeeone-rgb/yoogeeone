const repository = 'yoogeeone-rgb/yoogeeone';
const branch = 'main';
const snapshotPath = 'archive/public.json';
const endpoint = 'https://api.github.com/repos/' + repository;
const headers = {Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2026-03-10'};

export function encodeBytes(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export const decodeBytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));

export function githubStore(token) {
  async function request(path, method = 'GET', body) {
    const response = await fetch(endpoint + path, {
      method, redirect:'error', cache:'no-store', credentials:'omit',
      headers:{...headers, Authorization:'Bearer ' + token, ...(body && {'Content-Type':'application/json'})},
      body:body && JSON.stringify(body),
    });
    if (response.ok) return response.json();
    if (response.status === 401) throw Error('GitHub 토큰이 만료됐거나 올바르지 않습니다.');
    if (response.status === 404 && method === 'GET' && path.startsWith('/contents/')) {
      throw Object.assign(Error('파일을 찾지 못했습니다.'),{status:404});
    }
    if (response.status === 403 || response.status === 404) {
      throw Error('GitHub 토큰에 yoogeeone 저장소의 Contents 읽기 및 쓰기 권한이 있는지 확인해 주세요.');
    }
    if (response.status === 409 || response.status === 422) {
      throw Error('GitHub에서 파일이 바뀌었거나 저장이 거부됐습니다. 변경 내역을 확인해 주세요.');
    }
    throw Error('GitHub에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  async function readJson(path, ref) {
    const file = await request('/contents/' + path + '?ref=' + encodeURIComponent(ref));
    const blob = file.encoding === 'base64' ? file : await request('/git/blobs/' + file.sha);
    return {data:JSON.parse(new TextDecoder().decode(decodeBytes(blob.content.replace(/\s/g,'')))), sha:file.sha};
  }

  async function readText(path, ref = branch) {
    const file = await request('/contents/' + path + '?ref=' + encodeURIComponent(ref));
    const blob = file.encoding === 'base64' ? file : await request('/git/blobs/' + file.sha);
    return new TextDecoder().decode(decodeBytes(blob.content.replace(/\s/g,'')));
  }

  async function readBytes(path, ref = branch) {
    const file = await request('/contents/' + path + '?ref=' + encodeURIComponent(ref));
    const blob = file.encoding === 'base64' && file.content ? file : await request('/git/blobs/' + file.sha);
    return decodeBytes(blob.content.replace(/\s/g,''));
  }

  async function read() {
    const ref = await request('/git/ref/heads/' + branch);
    const head = ref.object.sha;
    const {data:state, sha} = await readJson(snapshotPath, head);
    return {state, head, version:sha};
  }

  /* Lists a folder; a folder that does not exist yet is empty. */
  async function list(path) {
    try {
      const entries = await request('/contents/' + path + '?ref=' + branch);
      return Array.isArray(entries) ? entries.map(({name,path,type,sha,size}) => ({name,path,type,sha,size})) : [];
    } catch (error) {
      if (error.status === 404) return [];
      throw error;
    }
  }

  async function blobFor(content) {
    if (typeof content === 'string') return request('/git/blobs','POST',{content,encoding:'utf-8'});
    const bytes = content instanceof Uint8Array ? content : new Uint8Array(await content.arrayBuffer());
    return request('/git/blobs','POST',{content:encodeBytes(bytes),encoding:'base64'});
  }

  /* changes: [{path, content}] to write or [{path, remove:true}] to delete, in one commit. */
  async function commit(changes, message, head, progress = () => {}) {
    const parent = head ?? (await request('/git/ref/heads/' + branch)).object.sha;
    const base = await request('/git/commits/' + parent);
    const tree = [];
    for (const [index,change] of changes.entries()) {
      progress(index, changes.length);
      const path = change.path.replace(/^\//,'');
      if (change.remove) tree.push({path, mode:'100644', type:'blob', sha:null});
      else tree.push({path, mode:'100644', type:'blob', sha:(await blobFor(change.content)).sha});
    }
    const next = await request('/git/trees','POST',{base_tree:base.tree.sha,tree});
    const created = await request('/git/commits','POST',{message,tree:next.sha,parents:[parent]});
    await request('/git/refs/heads/' + branch,'PATCH',{sha:created.sha,force:false});
    return created.sha;
  }

  async function publish(state, version, files, extra = [], progress) {
    const latest = await read();
    if (latest.version !== version) throw Error('GitHub에서 사진 목록이 먼저 바뀌었습니다. 최신 목록을 다시 불러와 주세요.');
    const contents = JSON.stringify(state, null, 2) + '\n';
    const changes = [{path:snapshotPath, content:contents}, ...files.map(([path,file]) => ({path, content:file})), ...extra];
    const sha = await commit(changes, 'Update YOOGEEONE Archive', latest.head, progress);
    const {sha:snapshot} = await readJson(snapshotPath, sha);
    return {version:snapshot, commit:sha};
  }

  /* Earlier saved versions of the archive snapshot, newest first. */
  async function history() {
    const commits = await request('/commits?path=' + snapshotPath + '&sha=' + branch + '&per_page=40');
    return commits.map(item => ({sha:item.sha, date:item.commit.committer?.date ?? item.commit.author?.date ?? '', message:item.commit.message.split('\n')[0]}));
  }

  const readVersion = async sha => (await readJson(snapshotPath, sha)).data;

  return {read,publish,commit,list,readText,readBytes,history,readVersion};
}
