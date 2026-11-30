const encoder = new TextEncoder();
const lifetime = 60 * 60 * 2;
const interval = 60 * 15;
const attemptLimit = 8;
const replayScope = 'yoogeeone-archive-admin';

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesFromBase64url(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));
}

function key(env) {
  return crypto.subtle.importKey('raw', encoder.encode(env.ARCHIVE_SESSION_KEY), {name:'HMAC', hash:'SHA-256'}, false, ['sign', 'verify']);
}

function configured(env) {
  return typeof env.ARCHIVE_SESSION_KEY === 'string' && env.ARCHIVE_SESSION_KEY.length >= 32
    && typeof env.ARCHIVE_PASSWORD_VERIFIER === 'string' && /^[A-Za-z0-9_-]{43}$/.test(env.ARCHIVE_PASSWORD_VERIFIER);
}

async function signSession(env, now) {
  const content = base64url(encoder.encode(JSON.stringify({
    aud:replayScope,
    exp:now + lifetime,
    nonce:crypto.randomUUID(),
  })));
  const signature = await crypto.subtle.sign('HMAC', await key(env), encoder.encode(content));
  return content + '.' + base64url(new Uint8Array(signature));
}

export async function isOwner(request, env, now = Math.floor(Date.now() / 1000)) {
  if (!configured(env)) return false;
  const header = request.headers.get('Authorization') || '';
  const match = /^Bearer ([A-Za-z0-9_-]{1,600})\.([A-Za-z0-9_-]{43})$/.exec(header);
  if (!match) return false;
  try {
    const [,content,signature] = match;
    if (!await crypto.subtle.verify('HMAC', await key(env), bytesFromBase64url(signature), encoder.encode(content))) return false;
    const data = JSON.parse(new TextDecoder().decode(bytesFromBase64url(content)));
    return data.aud === replayScope && Number.isSafeInteger(data.exp) && data.exp > now && data.exp <= now + lifetime;
  } catch {
    return false;
  }
}

async function matchesPassword(candidate, env) {
  return crypto.subtle.verify(
    'HMAC',
    await key(env),
    bytesFromBase64url(env.ARCHIVE_PASSWORD_VERIFIER),
    encoder.encode('pwd:' + candidate),
  );
}

export async function login(request, env, readBytes, now = Math.floor(Date.now() / 1000)) {
  if (!configured(env)) return {status:503, error:'관리자 서버의 로그인 설정을 확인해 주세요.'};
  const raw = await readBytes(request.body, 2048);
  if (!raw) return {status:400, error:'입력한 비밀번호를 확인해 주세요.'};
  let candidate;
  try { candidate = JSON.parse(new TextDecoder().decode(raw)).password; } catch {}
  if (typeof candidate !== 'string' || candidate.length > 256) return {status:400, error:'입력한 비밀번호를 확인해 주세요.'};

  const address = request.headers.get('CF-Connecting-IP') || 'unidentified';
  const fingerprint = await crypto.subtle.sign('HMAC', await key(env), encoder.encode('ip:' + address));
  const client = base64url(new Uint8Array(fingerprint));
  const windowStart = Math.floor(now / interval) * interval;
  await env.DB.prepare('DELETE FROM archive_login_attempts WHERE window_start < ?')
    .bind(windowStart - interval).run();
  const row = await env.DB.prepare(`
    INSERT INTO archive_login_attempts (client, window_start, attempts) VALUES (?, ?, 1)
    ON CONFLICT(client) DO UPDATE SET
      attempts = CASE WHEN archive_login_attempts.window_start = ? THEN archive_login_attempts.attempts + 1 ELSE 1 END,
      window_start = excluded.window_start
    WHERE archive_login_attempts.window_start <> ? OR archive_login_attempts.attempts < ?
    RETURNING attempts
  `).bind(client, windowStart, windowStart, windowStart, attemptLimit).first();
  if (!row) return {status:429, error:'로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.'};
  if (!await matchesPassword(candidate, env)) return {status:401, error:'비밀번호가 일치하지 않습니다.'};

  await env.DB.prepare('DELETE FROM archive_login_attempts WHERE client = ?').bind(client).run();
  return {status:200, session:await signSession(env, now)};
}
