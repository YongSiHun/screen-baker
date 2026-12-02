import type { RoomLink } from '../protocol';
/** 현재 탭의 전체 초대 URL을 읽는다. */
export function currentInvitation() {
  return location.href;
}

/** 방과 토큰을 브라우저 URL에 반영한다. */
export async function writeRoomLink(room: RoomLink, password = '') {
  const url = new URL(location.href);
  url.searchParams.set('room', room.roomId);
  const params = password
    ? { locked: await protectToken(room.token, password) }
    : { token: room.token };
  url.hash = new URLSearchParams(Object.entries(params)).toString();
  history.replaceState(history.state, '', url);
}

async function invitationKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function protectToken(token: string, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await invitationKey(password, salt);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(token),
  );

  return btoa(
    String.fromCharCode(...salt, ...iv, ...new Uint8Array(encrypted)),
  );
}

export async function unlockToken(value: string, password: string) {
  const bytes = Uint8Array.from(atob(value), (character) =>
    character.charCodeAt(0),
  );
  const key = await invitationKey(password, bytes.slice(0, 16));
  const token = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(16, 28) },
    key,
    bytes.slice(28),
  );

  return new TextDecoder().decode(token);
}

/** 단독 편집으로 돌아갈 URL을 반영한다. */
export function clearRoomLink() {
  const url = new URL(location.href);
  url.searchParams.delete('room');
  url.hash = '';
  history.replaceState(history.state, '', url);
}

/** 전체 세션 URL을 클립보드로 복사한다. */
export function copyInvitation() {
  return navigator.clipboard.writeText(currentInvitation());
}
