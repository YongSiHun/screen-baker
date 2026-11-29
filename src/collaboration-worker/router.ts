import type { CollaborationEnv } from './platform';
import { json, tokenHash } from './room';
import {
  MAX_DOCUMENT_BYTES,
  validateDocument,
} from '../features/collaboration/protocol';
/** 동일 origin 또는 명시한 허용 목록을 검사한다. */
function allowedOrigin(request: Request, env: CollaborationEnv) {
  const origin = request.headers.get('Origin');
  const allowed = (env.COLLABORATION_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim());

  return (
    !origin ||
    origin === new URL(request.url).origin ||
    allowed.includes(origin)
  );
}

/** 협업 API와 CORS 응답을 처리한다. */
export async function routeCollaboration(
  request: Request,
  env: CollaborationEnv,
): Promise<Response> {
  const permitted = allowedOrigin(request, env);

  const originDenied = !permitted;

  if (originDenied) {
    return json(
      { code: 'ORIGIN_DENIED', message: '허용되지 않은 사이트입니다.' },
      403,
    );
  }

  const response = await handle(request, env).catch(() =>
    json(
      {
        code: 'INVALID_REQUEST',
        message: '요청 데이터가 올바르지 않거나 크기 제한을 초과했습니다.',
      },
      400,
    ),
  );
  const upgrade = response.status === 101;

  if (upgrade) {
    return response;
  }

  const headers = new Headers(response.headers);
  const origin = request.headers.get('Origin');

  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }

  headers.set('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');

  return new Response(response.body, { status: response.status, headers });
}

/** 서버 메시지 종류에 맞는 처리를 선택한다. */
async function handle(request: Request, env: CollaborationEnv) {
  const preflight = request.method === 'OPTIONS';

  if (preflight) {
    return new Response(null, { status: 204 });
  }

  const rooms = env.COLLABORATION_ROOMS;

  const bindingMissing = !rooms;

  if (bindingMissing) {
    return json(
      {
        code: 'NOT_CONFIGURED',
        message:
          '협업 서버가 아직 설정되지 않았습니다. 단독 편집은 계속 사용할 수 있습니다.',
      },
      503,
    );
  }

  const url = new URL(request.url);
  const create = isCreateRequest(request);

  if (create) {
    return createRoom(request, env);
  }

  const match =
    /^\/api\/collaboration\/rooms\/([a-f0-9-]{36})\/(ws|join|end)$/.exec(
      url.pathname,
    );

  const invalidRoute = !validRoomRequest(request, match);

  if (invalidRoute) {
    return json(
      { code: 'NOT_FOUND', message: '올바르지 않은 편집방 주소입니다.' },
      404,
    );
  }

  return rooms.get(rooms.idFromName(match![1])).fetch(request);
}

/** 요청 크기를 제한하며 JSON 본문을 읽는다. */
async function readBody(request: Request) {
  const reader = request.body?.getReader();

  const bodyMissing = !reader;

  if (bodyMissing) {
    throw new Error('EMPTY_BODY');
  }

  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    total += value.length;
    const large = total > MAX_DOCUMENT_BYTES;

    enforceBodyLimit(large, reader);

    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  chunks.forEach((chunk) => {
    bytes.set(chunk, offset);
    offset += chunk.length;
  });

  return JSON.parse(new TextDecoder().decode(bytes));
}

/** 공유방 생성 요청을 처리한다. */
async function createRoom(request: Request, env: CollaborationEnv) {
  const body = await readBody(request);
  const valid = body.protocol === 1 && typeof body.filename === 'string';

  const invalidCreateRequest = !valid;

  if (invalidCreateRequest) {
    throw new Error('INVALID_CREATE');
  }

  validateDocument(body.document);
  const roomId = crypto.randomUUID();
  const token = [...crypto.getRandomValues(new Uint8Array(32))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const ownerToken = [...crypto.getRandomValues(new Uint8Array(32))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const rooms = env.COLLABORATION_ROOMS!;
  const response = await rooms.get(rooms.idFromName(roomId)).fetch(
    new Request('https://room/initialize', {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        tokenHash: await tokenHash(token),
        ownerTokenHash: await tokenHash(ownerToken),
      }),
    }),
  );

  const creationFailed = !response.ok;

  if (creationFailed) {
    return response;
  }

  return json(
    {
      protocol: 1,
      roomId,
      token,
      ownerToken,
      ...((await response.json()) as object),
    },
    201,
  );
}

/** 공유방 생성 경로와 HTTP 메서드를 확인한다. */
function isCreateRequest(request: Request) {
  return (
    request.method === 'POST' &&
    new URL(request.url).pathname === '/api/collaboration/rooms'
  );
}

/** 너무 큰 요청의 읽기를 중단한다. */
function enforceBodyLimit(
  large: boolean,
  reader: ReadableStreamDefaultReader<Uint8Array>,
) {
  if (large) {
    void reader.cancel();
    throw new Error('BODY_LIMIT');
  }
}

/** 참여 또는 WebSocket 경로의 메서드를 확인한다. */
function validRoomRequest(request: Request, match: RegExpExecArray | null) {
  return match && request.method === (match[2] === 'ws' ? 'GET' : 'POST');
}
