import type { RoomStorage } from './platform';
import type { DocumentState } from '../features/collaboration/protocol';
import { difference, renderDocument } from '../features/collaboration/protocol';
export type Metadata = {
  filename: string;
  tokenHash: string;
  ownerTokenHash?: string;
  version: number;
  createdAt: number;
  updatedAt: number;
};
export class RoomRepository {
  /** 필요한 포트와 자원을 연결한다. */
  constructor(private storage: RoomStorage) {
    this.schema();
  }
  /** 방별 SQLite 테이블을 준비한다. */
  schema() {
    const sql = this.storage.sql;
    sql.exec(
      'CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK(id=1), metadata TEXT NOT NULL)',
    );
    sql.exec(
      'CREATE TABLE IF NOT EXISTS nodes (id TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(id, part))',
    );
    sql.exec(
      'CREATE TABLE IF NOT EXISTS html (part INTEGER PRIMARY KEY, content TEXT NOT NULL)',
    );
    sql.exec(
      'CREATE TABLE IF NOT EXISTS mutations (client TEXT NOT NULL, mutation TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(client, mutation))',
    );
  }
  /** 저장된 방 버전과 보관 기한을 읽는다. */
  metadata() {
    const rows = this.storage.sql
      .exec<{ metadata: string }>('SELECT metadata FROM room WHERE id=1')
      .toArray();

    return rows[0] ? (JSON.parse(rows[0].metadata) as Metadata) : null;
  }
  /** 분할 저장된 요소 상태를 복원한다. */
  document(): DocumentState {
    const nodes: Record<string, string> = {};
    [
      ...this.storage.sql.exec<{ id: string; data: string }>(
        'SELECT id, data FROM nodes ORDER BY id, part',
      ),
    ].forEach((row) => {
      nodes[row.id] = (nodes[row.id] || '') + row.data;
    });

    return Object.fromEntries(
      Object.entries(nodes).map(([id, data]) => [id, JSON.parse(data)]),
    );
  }
  /** 버전과 생성·수정 시각을 저장한다. */
  writeMetadata(metadata: Metadata) {
    this.storage.sql.exec(
      'INSERT OR REPLACE INTO room VALUES (1, ?)',
      JSON.stringify(metadata),
    );
  }
  /** 변경 요소와 최신 HTML을 함께 저장한다. */
  persist(before: DocumentState, after: DocumentState) {
    const ids = new Set(difference(before, after).map((change) => change.id));
    ids.forEach((id) => this.persistNode(id, after));
    const html = renderDocument(after);
    this.storage.sql.exec('DELETE FROM html');

    chunkText(html).forEach((content, part) =>
      this.storage.sql.exec('INSERT INTO html VALUES (?, ?)', part, content),
    );
  }
  /** 큰 요소도 SQLite 행 제한 안에서 저장한다. */
  persistNode(id: string, state: DocumentState) {
    const node = state[id];

    const nodeDeleted = !node;

    if (nodeDeleted) {
      this.storage.sql.exec('DELETE FROM nodes WHERE id=?', id);

      return;
    }

    const data = JSON.stringify(node);
    this.storage.sql.exec('DELETE FROM nodes WHERE id=?', id);

    chunkText(data).forEach((content, part) =>
      this.storage.sql.exec(
        'INSERT INTO nodes VALUES (?, ?, ?)',
        id,
        part,
        content,
      ),
    );
  }
  /** 문서와 처리 영수증을 원자적으로 저장한다. */
  transaction<T>(action: () => T) {
    return this.storage.transactionSync(action);
  }
  /** 마지막 편집 기준의 만료 알람을 예약한다. */
  schedule(time: number) {
    return this.storage.setAlarm(time);
  }
  /** 만료된 방의 SQLite 데이터를 모두 삭제한다. */
  async clear() {
    await this.storage.deleteAll();
    this.schema();
  }
  /** 같은 변경 요청의 기존 처리 결과를 찾는다. */
  mutation(client: string, id: string) {
    return this.storage.sql
      .exec<{ result: string }>(
        'SELECT result FROM mutations WHERE client=? AND mutation=?',
        client,
        id,
      )
      .toArray()[0]?.result;
  }
  /** 중복 요청을 막을 처리 영수증을 저장한다. */
  remember(client: string, id: string) {
    this.storage.sql.exec(
      'INSERT INTO mutations VALUES (?, ?, ?)',
      client,
      id,
      JSON.stringify({ type: 'ack', mutationId: id }),
    );
  }
}

/** Unicode 문자 경계를 유지하며 SQLite 저장 조각을 나눈다. */
function chunkText(value: string) {
  const chunks: string[] = [];

  for (let offset = 0; offset < value.length;) {
    let end = Math.min(value.length, offset + 100000);
    const splitSurrogate =
      /[\uD800-\uDBFF]/.test(value.charAt(end - 1)) &&
      /[\uDC00-\uDFFF]/.test(value.charAt(end));

    if (splitSurrogate) {
      end--;
    }

    chunks.push(value.slice(offset, end));
    offset = end;
  }

  return chunks;
}
