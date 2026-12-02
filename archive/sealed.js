/* Encryption for private client galleries. The repository is public, so gallery
   photos are stored only as AES-GCM ciphertext. Each gallery has a random key;
   that key is saved twice, wrapped by the client's password and by the
   photographer's gallery master password. Without a password GitHub, the
   website host and visitors only ever see unreadable bytes. */

const encoder = new TextEncoder(), decoder = new TextDecoder();
const ITERATIONS = 600000;

export const toBase64 = bytes => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
};
export const fromBase64 = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
const random = length => crypto.getRandomValues(new Uint8Array(length));

async function passwordKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations:ITERATIONS, hash:'SHA-256'},
    base, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}

const importKey = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt','decrypt']);

export async function newGalleryKey() {
  const raw = random(32);
  return {raw, key:await importKey(raw)};
}

/* Wrap the gallery key with a password: {salt, iv, key} in base64. */
export async function wrapKey(raw, password) {
  const salt = random(16), iv = random(12);
  const wrapped = await crypto.subtle.encrypt({name:'AES-GCM', iv}, await passwordKey(password, salt), raw);
  return {salt:toBase64(salt), iv:toBase64(iv), key:toBase64(new Uint8Array(wrapped))};
}

export async function unwrapKey(lock, password) {
  const wrapping = await passwordKey(password, fromBase64(lock.salt));
  const raw = new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM', iv:fromBase64(lock.iv)}, wrapping, fromBase64(lock.key)));
  return {raw, key:await importKey(raw)};
}

/* Bytes become iv (12 bytes) followed by ciphertext. */
export async function sealBytes(key, bytes) {
  const iv = random(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, bytes));
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv);
  out.set(sealed, 12);
  return out;
}

export async function openBytes(key, bytes) {
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM', iv:bytes.subarray(0, 12)}, key, bytes.subarray(12)));
}

export const sealJson = async (key, value) => toBase64(await sealBytes(key, encoder.encode(JSON.stringify(value))));
export const openJson = async (key, value) => JSON.parse(decoder.decode(await openBytes(key, fromBase64(value))));
