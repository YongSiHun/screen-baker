import type { RoomLink } from '../protocol';
/** 현재 탭의 전체 초대 URL을 읽는다. */
export function currentInvitation() {
  return location.href;
}

/** 방과 토큰을 브라우저 URL에 반영한다. */
export function writeRoomLink(room: RoomLink) {
  const url = new URL(location.href);
  url.searchParams.set('room', room.roomId);
  url.hash = new URLSearchParams({ token: room.token }).toString();
  history.replaceState(history.state, '', url);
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
