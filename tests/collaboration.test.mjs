import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import ts from 'typescript';
import {
  applyChanges,
  difference,
  renderDocument,
  validateDocument,
  RETENTION_MS,
} from '../src/features/collaboration/protocol.ts';
const output = new URL('../.verification/collaboration-node/', import.meta.url);

for (const path of [
  'features/collaboration/protocol',
  'collaboration-worker/platform',
  'collaboration-worker/repository',
  'collaboration-worker/room',
  'collaboration-worker/router',
]) {
  const destination = new URL(path + '.js', output);
  await mkdir(new URL('./', destination), { recursive: true });
  const source = await readFile(
    new URL('../src/' + path + '.ts', import.meta.url),
    'utf8',
  );
  const compiled = ts
    .transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    })
    .outputText.replace(/from '(\.[^']+)'/g, "from '$1.js'");
  await writeFile(destination, compiled);
}

const { CollaborationRoom, tokenHash } = await import(
  new URL('collaboration-worker/room.js', output)
);
const { routeCollaboration } = await import(
  new URL('collaboration-worker/router.js', output)
);
const initial = () => ({
  html: { tag: 'html', parent: '', order: '0' },
  head: { tag: 'head', parent: 'html', order: '0' },
  body: { tag: 'body', parent: 'html', order: '1' },
  a: { tag: 'p', parent: 'body', order: '0', 'text:end': 'hello' },
  b: { tag: 'div', parent: 'body', order: '1' },
});
const fakeSocket = () => ({
  messages: [],
  closed: false,
  attachment: {},
  send(value) {
    this.messages.push(JSON.parse(value));
  },
  close() {
    this.closed = true;
  },
  serializeAttachment(value) {
    this.attachment = value;
  },
  deserializeAttachment() {
    return this.attachment;
  },
});
function context() {
  const db = new DatabaseSync(':memory:');
  const alarms = [];
  const sockets = [];
  const storage = {
    sql: {
      exec(query, ...args) {
        const statement = db.prepare(query);
        const rows = statement.all(...args);

        return {
          toArray: () => rows,
          [Symbol.iterator]: () => rows[Symbol.iterator](),
        };
      },
    },
    transactionSync(callback) {
      db.exec('BEGIN');

      try {
        const value = callback();
        db.exec('COMMIT');

        return value;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    async setAlarm(time) {
      alarms.push(time);
    },
    async deleteAll() {
      db.exec(
        'DROP TABLE IF EXISTS room; DROP TABLE IF EXISTS nodes; DROP TABLE IF EXISTS html; DROP TABLE IF EXISTS mutations;',
      );
    },
  };

  return {
    storage,
    alarms,
    sockets,
    db,
    acceptWebSocket(socket) {
      sockets.push(socket);
    },
    getWebSockets() {
      return sockets.filter((s) => !s.closed);
    },
    blockConcurrencyWhile(callback) {
      return callback();
    },
  };
}

async function setup() {
  const ctx = context();
  const room = new CollaborationRoom(ctx);
  const token = '0123456789abcdef'.repeat(4);
  const ownerToken = 'fedcba9876543210'.repeat(4);
  const response = await room.fetch(
    new Request('https://room/initialize', {
      method: 'POST',
      body: JSON.stringify({
        protocol: 1,
        filename: 'test.html',
        document: initial(),
        tokenHash: await tokenHash(token),
        ownerTokenHash: await tokenHash(ownerToken),
      }),
    }),
  );
  assert.equal(response.status, 201);
  const first = fakeSocket(),
    second = fakeSocket();
  ctx.acceptWebSocket(first);
  ctx.acceptWebSocket(second);
  await room.webSocketMessage(
    first,
    JSON.stringify({
      type: 'authenticate',
      token,
      clientId: 'client-0000000001',
    }),
  );
  await room.webSocketMessage(
    second,
    JSON.stringify({
      type: 'authenticate',
      token,
      clientId: 'client-0000000002',
    }),
  );

  return { ctx, room, first, second, token, ownerToken };
}

const edit = (room, socket, id, changes, baseVersion = 0) =>
  room.webSocketMessage(
    socket,
    JSON.stringify({
      type: 'edit',
      mutationId: id.padEnd(20, '0'),
      baseVersion,
      changes,
    }),
  );

test('only the creator can end sharing, delete all rows and invalidate every connection and invitation', async () => {
  const { ctx, first, second, token, ownerToken } = await setup();
  const room = new CollaborationRoom(ctx);
  const request = (credential) =>
    new Request(
      'https://app/api/collaboration/rooms/' + crypto.randomUUID() + '/end',
      {
        method: 'POST',
        headers: { Origin: 'https://app', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerToken: credential }),
      },
    );
  const env = {
    COLLABORATION_ROOMS: { idFromName: (name) => name, get: () => room },
  };
  assert.equal((await routeCollaboration(request(token), env)).status, 403);
  assert.equal((await routeCollaboration(request('wrong'), env)).status, 403);
  assert.equal(first.closed, false);
  assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM room').get().n, 1);
  assert.equal(
    first.messages.some((m) => JSON.stringify(m).includes(ownerToken)),
    false,
  );
  assert.equal(
    (await routeCollaboration(request(ownerToken), env)).status,
    200,
  );

  for (const table of ['room', 'nodes', 'html', 'mutations']) {
    assert.equal(
      ctx.db.prepare('SELECT count(*) AS n FROM ' + table).get().n,
      0,
    );
  }

  assert.equal(first.closed, true);
  assert.equal(second.closed, true);
  assert.equal(first.messages.at(-1).type, 'ended');
  const join = await room.fetch(
    new Request('https://room/join', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  );
  assert.equal(join.status, 404);
  await edit(room, first, 'late-after-end', [
    { id: 'a', field: 'text:end', value: 'must not resurrect' },
  ]);
  assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM nodes').get().n, 0);
});
test('independent properties merge, same property follows server order and deletions do not resurrect', () => {
  let state = initial();
  state = applyChanges(state, [
    { id: 'a', field: 'attr:style', value: 'color:red' },
  ]);
  state = applyChanges(state, [
    { id: 'b', field: 'attr:style', value: 'width:40px' },
  ]);
  assert.equal(state.a['attr:style'], 'color:red');
  assert.equal(state.b['attr:style'], 'width:40px');
  state = applyChanges(state, [
    { id: 'a', field: 'attr:style', value: 'color:blue' },
  ]);
  assert.equal(state.a['attr:style'], 'color:blue');
  state = applyChanges(state, difference(state, { ...state, a: undefined }));
  assert.equal(state.a, undefined);
  state = applyChanges(state, [
    { id: 'a', field: 'attr:style', value: 'color:red' },
  ]);
  assert.equal(state.a, undefined);
});
test('rejects parent cycles and invalid roots; deterministic concurrent insertion preserves both nodes', () => {
  const state = initial();
  assert.throws(() =>
    validateDocument({ ...state, body: { ...state.body, parent: 'a' } }),
  );
  assert.throws(() => validateDocument({}));
  const next = applyChanges(state, [
    { id: 'new-1', field: 'tag', value: 'p' },
    { id: 'new-1', field: 'parent', value: 'body' },
    { id: 'new-1', field: 'order', value: '0' },
    { id: 'new-2', field: 'tag', value: 'p' },
    { id: 'new-2', field: 'parent', value: 'body' },
    { id: 'new-2', field: 'order', value: '0' },
  ]);
  validateDocument(next);
  assert.equal((renderDocument(next).match(/<p[ >]/g) || []).length, 3);
});
test('SQLite commits ordered edits once, restores after instance restart and persists latest HTML', async () => {
  const { ctx, room, first, second, token } = await setup();
  await edit(room, first, 'one', [
    { id: 'a', field: 'attr:style', value: 'color:red' },
  ]);
  await edit(room, second, 'two', [
    { id: 'b', field: 'attr:style', value: 'width:40px' },
  ]);
  await edit(room, first, 'one', [
    { id: 'a', field: 'attr:style', value: 'color:red' },
  ]);
  assert.equal(
    ctx.db.prepare('SELECT count(*) AS n FROM mutations').get().n,
    2,
  );
  const restored = new CollaborationRoom(ctx);
  const third = fakeSocket();
  ctx.acceptWebSocket(third);
  await restored.webSocketMessage(
    third,
    JSON.stringify({
      type: 'authenticate',
      token,
      clientId: 'client-0000000003',
    }),
  );
  const snapshot = third.messages.find((m) => m.type === 'snapshot');
  assert.equal(snapshot.version, 2);
  assert.equal(snapshot.document.a['attr:style'], 'color:red');
  assert.equal(snapshot.document.b['attr:style'], 'width:40px');
  const html = ctx.db
    .prepare('SELECT content FROM html ORDER BY part')
    .all()
    .map((row) => row.content)
    .join('');
  assert.match(html, /color:red/);
  assert.match(html, /width:40px/);
  assert.equal(snapshot.participants.length, 3);
});
test('no-op edits and presence do not refresh retention; alarms recheck last edit and delete SQLite after 30 days', async () => {
  const { ctx, room, first } = await setup();
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;

  try {
    const creationAlarm = ctx.alarms.at(-1);
    now += 86400000;
    await room.webSocketMessage(
      first,
      JSON.stringify({
        type: 'presence',
        cursor: { x: 10, y: 20 },
        selected: ['a'],
      }),
    );
    assert.equal(ctx.alarms.at(-1), creationAlarm);
    await edit(room, first, 'noop', [{ id: 'a', field: 'tag', value: 'p' }]);
    assert.equal(ctx.alarms.at(-1), creationAlarm);
    await edit(room, first, 'changed', [
      { id: 'a', field: 'attr:title', value: 'updated' },
    ]);
    const expiry = now + RETENTION_MS;
    assert.equal(ctx.alarms.at(-1), expiry);
    now = creationAlarm;
    await room.alarm();
    assert.equal(ctx.alarms.at(-1), expiry);
    assert.ok(ctx.db.prepare('SELECT * FROM room').get());
    now = expiry;
    await room.alarm();
    assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM room').get().n, 0);
    assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM nodes').get().n, 0);
    assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM html').get().n, 0);
    assert.ok(first.closed);
    await room.alarm();
  } finally {
    Date.now = realNow;
  }
});
test('invalid credentials cannot receive documents; API rejects hostile origin and missing binding', async () => {
  const { ctx, room } = await setup();
  const socket = fakeSocket();
  ctx.acceptWebSocket(socket);
  await room.webSocketMessage(
    socket,
    JSON.stringify({
      type: 'authenticate',
      token: 'wrong',
      clientId: 'client-0000000004',
    }),
  );
  assert.ok(socket.closed);
  assert.equal(
    socket.messages.some((m) => m.type === 'snapshot'),
    false,
  );
  assert.equal(
    (
      await routeCollaboration(
        new Request('https://app/api/collaboration/rooms', {
          method: 'POST',
          headers: { Origin: 'https://evil' },
        }),
        {},
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await routeCollaboration(
        new Request('https://app/api/collaboration/rooms', { method: 'POST' }),
        {},
      )
    ).status,
    503,
  );
});

test('chunked SQLite persistence preserves Unicode across storage boundaries', async () => {
  const { ctx, room, first, token } = await setup();
  const text = '😀'.repeat(160000);
  await edit(room, first, 'unicode', [
    { id: 'a', field: 'text:end', value: text },
  ]);
  const restored = new CollaborationRoom(ctx);
  const socket = fakeSocket();
  ctx.acceptWebSocket(socket);
  await restored.webSocketMessage(
    socket,
    JSON.stringify({
      type: 'authenticate',
      token,
      clientId: 'unicode-client-0001',
    }),
  );
  assert.equal(
    socket.messages.find((message) => message.type === 'snapshot').document.a[
      'text:end'
    ],
    text,
  );
  assert.ok(
    ctx.db.prepare('SELECT count(*) AS n FROM nodes WHERE id=?').get('a').n > 1,
  );
});
