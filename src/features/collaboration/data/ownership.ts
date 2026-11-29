/** 생성자 토큰은 초대 URL에 넣지 않고 현재 탭에만 보관한다. */
export function saveOwnership(roomId: string, token: string) {
  try {
    sessionStorage.setItem('sb-room-owner:' + roomId, token);
  } catch {
    // 저장소를 쓸 수 없어도 현재 세션의 메모리 자격은 유지한다.
  }
}

export function readOwnership(roomId: string) {
  try {
    return sessionStorage.getItem('sb-room-owner:' + roomId) || '';
  } catch {
    return '';
  }
}

export function removeOwnership(roomId: string) {
  try {
    sessionStorage.removeItem('sb-room-owner:' + roomId);
  } catch {
    // 저장소가 차단된 환경에서도 종료 처리를 계속한다.
  }
}
