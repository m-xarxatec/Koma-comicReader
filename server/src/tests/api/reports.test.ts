import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { newImageKey } from '../../utils/image.js';
import { api, startTestServer } from './helpers.js';
import { createComic, createUser, RUN, type TestComic, type TestUser } from './reading-fixtures.js';

// Reportes de contenido (2-dic; docs/plan_mvp.md, «Reportes de contenido») contra koma_test. Cada dato lleva el sufijo
// RUN (los archivos corren en paralelo sobre la misma BD).
process.env['STORAGE_DRIVER'] = 'local';

const srv = startTestServer();
const db = async () => (await import('../../db/pool.js')).pool;

interface ReportItem {
  id: number;
  targetType: string;
  reason: string;
  details: string | null;
  status: string;
  reporter: { id: number; displayName: string };
  target: { label: string; href: string; excerpt: string | null };
}
interface ReportsPage { reports: ReportItem[]; page: number; pageSize: number; total: number; pending: Record<string, number> }

const codeOf = async (res: Response) => `${res.status} ${((await res.json()) as { code: string }).code}`;
const report = (user: TestUser | null, body: unknown) => api(srv, 'POST', '/api/reports', { body, ...(user ? { cookie: user.cookie } : {}) });

let owner: TestUser;
let reader: TestUser;
let admin: TestUser;
let comic: TestComic;
let commentId: number;
let illustrationId: number;

before(async () => {
  owner = await createUser('author');
  reader = await createUser('reader');
  admin = await createUser('admin');
  comic = await createComic({ name: 'rep', authorId: owner.id, chapters: [{ number: 1 }] });
  const pool = await db();
  const chapterId = comic.chapterIds.get('1')!;
  const { rows: panel } = await pool.query<{ id: number }>('SELECT id FROM panels WHERE chapter_id = $1 AND position = 1', [chapterId]);
  const { rows: comment } = await pool.query<{ id: number }>(
    "INSERT INTO comments (panel_id, user_id, body) VALUES ($1, $2, 'Comentario <b>reportable</b>') RETURNING id",
    [panel[0]!.id, owner.id],
  );
  commentId = comment[0]!.id;
  const { rows: ill } = await pool.query<{ id: number }>(
    `INSERT INTO illustrations (user_id, title, image_key, width, height, status, published_at)
     VALUES ($1, $2, $3, 600, 900, 'approved', now()) RETURNING id`,
    [owner.id, `Reportable ${RUN}`, newImageKey('png')],
  );
  illustrationId = ill[0]!.id;
});

test('Seguridad: reportar exige sesión (401) y un motivo de la lista cerrada (400)', async () => {
  assert.equal(await codeOf(await report(null, { targetType: 'comic', slug: comic.slug, reason: 'spam' })), '401 UNAUTHENTICATED');
  assert.equal((await report(reader, { targetType: 'comic', slug: comic.slug, reason: 'otro-motivo' })).status, 400);
  assert.equal((await report(reader, { targetType: 'user', targetId: 1, reason: 'spam' })).status, 400);
  assert.equal((await report(reader, { targetType: 'comic', slug: comic.slug, reason: 'spam', details: 'x'.repeat(301) })).status, 400);
});

test('Seguridad: un objetivo que no existe da 404 y el propio contenido no se reporta (403)', async () => {
  assert.equal(await codeOf(await report(reader, { targetType: 'comment', targetId: 999999999, reason: 'spam' })), '404 NOT_FOUND');
  assert.equal(await codeOf(await report(reader, { targetType: 'comic', slug: `no-${RUN}`, reason: 'spam' })), '404 NOT_FOUND');
  assert.equal(await codeOf(await report(owner, { targetType: 'comic', slug: comic.slug, reason: 'spam' })), '403 FORBIDDEN');
  assert.equal(await codeOf(await report(owner, { targetType: 'illustration', targetId: illustrationId, reason: 'spam' })), '403 FORBIDDEN');
});

test('Seguridad: un reporte por usuario y objetivo (409 al repetir) en los tres tipos', async () => {
  const bodies = [
    { targetType: 'comment', targetId: commentId, reason: 'offensive', details: '  Insulta  ' },
    { targetType: 'comic', slug: comic.slug, reason: 'copyright' },
    { targetType: 'illustration', targetId: illustrationId, reason: 'inappropriate' },
  ];
  for (const body of bodies) {
    const res = await report(reader, body);
    assert.equal(res.status, 201, await res.clone().text());
    assert.equal(await codeOf(await report(reader, { ...body, reason: 'other' })), '409 CONFLICT');
  }
  const { rows } = await (await db()).query<{ details: string | null }>(
    "SELECT details FROM reports WHERE reporter_id = $1 AND target_type = 'comment'",
    [reader.id],
  );
  assert.equal(rows[0]!.details, 'Insulta');
});

test('Seguridad: solo el admin lista y resuelve reportes, y cada decisión se audita en la misma transacción', async () => {
  const other = await createUser('reader');
  const created = await report(other, { targetType: 'comment', targetId: commentId, reason: 'spam' });
  assert.equal(created.status, 201);
  const { report: mine } = (await created.json()) as { report: { id: number } };

  assert.equal(await codeOf(await api(srv, 'GET', '/api/admin/reports?type=comment', { cookie: other.cookie })), '403 FORBIDDEN');
  assert.equal(await codeOf(await api(srv, 'POST', `/api/admin/reports/${mine.id}/resolve`, { cookie: other.cookie })), '403 FORBIDDEN');

  const list = await api(srv, 'GET', '/api/admin/reports?type=comment&status=pending', { cookie: admin.cookie });
  assert.equal(list.status, 200);
  const page = (await list.json()) as ReportsPage;
  const item = page.reports.find((r) => r.id === mine.id);
  assert.ok(item, 'el reporte aparece en la lista');
  assert.equal(item.reason, 'spam');
  assert.equal(item.reporter.id, other.id);
  assert.equal(item.target.excerpt, 'Comentario <b>reportable</b>');
  assert.match(item.target.href, new RegExp(`^/leer/${comic.slug}/1#v-1$`));
  assert.ok(page.pending['comment']! >= 1 && typeof page.pending['comic'] === 'number' && typeof page.pending['illustration'] === 'number');

  const res = await api(srv, 'POST', `/api/admin/reports/${mine.id}/dismiss`, { cookie: admin.cookie });
  assert.equal(res.status, 200, await res.clone().text());
  const requestId = res.headers.get('x-request-id');
  const { rows } = await (await db()).query<{ action: string; actor_id: number; entity_type: string; after: { status: string } }>(
    'SELECT action, actor_id, entity_type, after FROM audit_log WHERE request_id = $1',
    [requestId],
  );
  assert.deepEqual(rows.map((r) => [r.action, r.actor_id, r.entity_type, r.after.status]), [['report.dismiss', admin.id, 'reports', 'dismissed']]);

  assert.equal(await codeOf(await api(srv, 'POST', `/api/admin/reports/${mine.id}/resolve`, { cookie: admin.cookie })), '409 CONFLICT');
  assert.equal(await codeOf(await api(srv, 'POST', '/api/admin/reports/999999999/resolve', { cookie: admin.cookie })), '404 NOT_FOUND');

  const third = await createUser('reader');
  const again = (await (await report(third, { targetType: 'comic', slug: comic.slug, reason: 'spam' })).json()) as { report: { id: number } };
  const resolved = await api(srv, 'POST', `/api/admin/reports/${again.report.id}/resolve`, { cookie: admin.cookie });
  assert.equal(resolved.status, 200);
  const audit = await (await db()).query<{ action: string }>('SELECT action FROM audit_log WHERE request_id = $1', [resolved.headers.get('x-request-id')]);
  assert.deepEqual(audit.rows.map((r) => r.action), ['report.resolve']);
});

test('Seguridad: el admin no reporta (modera) y una cuenta suspendida tampoco', async () => {
  assert.equal(await codeOf(await report(admin, { targetType: 'comic', slug: comic.slug, reason: 'spam' })), '403 FORBIDDEN');
  const suspended = await createUser('reader');
  await (await db()).query("UPDATE users SET status = 'suspended' WHERE id = $1", [suspended.id]);
  assert.equal((await report(suspended, { targetType: 'comic', slug: comic.slug, reason: 'spam' })).status, 401);
});
