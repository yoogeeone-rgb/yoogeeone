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
    if (response.status === 403 || response.status === 404) {
      throw Error('GitHub 토큰에 yoogeeone 저장소의 Contents 읽기 및 쓰기 권한이 있는지 확인해 주세요.');
    }
    if (response.status === 409 || response.status === 422) {
      throw Error('GitHub에서 파일이 바뀌었거나 저장이 거부됐습니다. 변경 내역을 확인해 주세요.');
    }
    throw Error('GitHub에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  async function read() {
    const ref = await request('/git/ref/heads/' + branch);
    const head = ref.object.sha;
    const file = await request('/contents/' + snapshotPath + '?ref=' + head);
    const blob = file.encoding === 'base64' ? file : await request('/git/blobs/' + file.sha);
    const state = JSON.parse(new TextDecoder().decode(decodeBytes(blob.content)));
    return {state, head, version:file.sha};
  }

  async function publish(state, version, files) {
    const latest = await read();
    if (latest.version !== version) throw Error('GitHub에서 사진 목록이 먼저 바뀌었습니다. 최신 목록을 다시 불러와 주세요.');
    const base = await request('/git/commits/' + latest.head);
    const contents = JSON.stringify(state, null, 2) + '\n';
    const snapshot = await request('/git/blobs','POST',{content:contents,encoding:'utf-8'});
    const tree = [{path:snapshotPath, mode:'100644', type:'blob', sha:snapshot.sha}];
    for (const [path,file] of files) {
      const content = encodeBytes(new Uint8Array(await file.arrayBuffer()));
      const blob = await request('/git/blobs','POST',{content,encoding:'base64'});
      tree.push({path:path.slice(1), mode:'100644', type:'blob', sha:blob.sha});
    }
    const next = await request('/git/trees','POST',{base_tree:base.tree.sha,tree});
    const commit = await request('/git/commits','POST',{
      message:'Update YOOGEEONE Archive',tree:next.sha,parents:[latest.head],
    });
    await request('/git/refs/heads/' + branch,'PATCH',{sha:commit.sha,force:false});
    return {version:snapshot.sha,commit:commit.sha};
  }

  return {read,publish};
}
