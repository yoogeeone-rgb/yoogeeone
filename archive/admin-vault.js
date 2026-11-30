import {encodeBytes,decodeBytes} from './github-store.js';

const setting = 'yoogeeone.github.admin';
const encoder = new TextEncoder();

async function keyFor(password, salt) {
  const base = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey(
    {name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},
    base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'],
  );
}

export function hasCredentials() {
  return localStorage.getItem(setting) !== null;
}

export async function rememberCredentials(password, token) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(password,salt);
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(token));
  localStorage.setItem(setting,JSON.stringify({
    salt:encodeBytes(salt),iv:encodeBytes(iv),token:encodeBytes(new Uint8Array(encrypted)),
  }));
}

export async function unlockCredentials(password) {
  try {
    const stored = JSON.parse(localStorage.getItem(setting));
    const key = await keyFor(password,decodeBytes(stored.salt));
    const token = await crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBytes(stored.iv)},key,decodeBytes(stored.token));
    return new TextDecoder().decode(token);
  } catch {
    throw Error('관리자 비밀번호를 확인해 주세요.');
  }
}

export function resetCredentials() {
  localStorage.removeItem(setting);
}
