import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  unlockToken,
  writeRoomLink,
} from '../src/features/collaboration/data/invitation.ts';

test('a password-protected invitation only reveals the room token with the correct password', async () => {
  let url;
  globalThis.location = new URL('https://example.test/design');
  globalThis.history = {
    replaceState(_state, _title, next) {
      url = next;
    },
  };

  try {
    const room = { roomId: 'sample-room', token: 'sample-secret' };
    await writeRoomLink(room, '초대 비밀번호');
    const fragment = new URLSearchParams(url.hash.slice(1));
    assert.equal(url.searchParams.get('room'), room.roomId);
    assert.equal(fragment.has('token'), false);
    assert.equal(url.href.includes(room.token), false);
    await assert.rejects(unlockToken(fragment.get('locked'), 'wrong password'));
    assert.equal(
      await unlockToken(fragment.get('locked'), '초대 비밀번호'),
      room.token,
    );
    await writeRoomLink(room);
    assert.equal(
      new URLSearchParams(url.hash.slice(1)).get('token'),
      room.token,
    );
  } finally {
    delete globalThis.location;
    delete globalThis.history;
  }
});
