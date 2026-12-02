import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { api, startTestServer } from './helpers.js';
import { createUser, type TestUser } from './reading-fixtures.js';

// Solicitud para ser autor (2-dic; docs/plan_mvp.md, «Pulido») contra koma_test. Imágenes sintéticas; almacenamiento
// y temporales en carpetas propias de este archivo.
const storageDir = mkdtempSync(path.join(tmpdir(), 'koma-author-requests-storage-'));
const uploadTmp = mkdtempSync(path.join(tmpdir(), 'koma-author-requests-tmp-'));
process.env['STORAGE_DRIVER'] = 'local';
process.env['STORAGE_LOCAL_DIR'] = storageDir;
process.env['TMPDIR'] = uploadTmp;

const srv = startTestServer();
after(async () => {
  await rm(storageDir, { recursive: true, force: true });
  await rm(uploadTmp, { recursive: true, force: true });
});

const db = async () => (await import('../../db/pool.js')).pool;

const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const png = () =>
  Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), 0x49, 0x48, 0x44, 0x52, ...be32(800), ...be32(1200), 8, 6, 0, 0, 0, ...be32(0)]);
const fake = () => new TextEncoder().encode('esto no es una imagen');

let genre = '';
before(async () => {
  const { rows } = await (await db()).query<{ slug: string }>(`SELECT slug FROM tags WHERE type = 'genre' ORDER BY id LIMIT 1`);
  genre = rows[0]!.slug;
});

function send(user: TestUser | null, images: Uint8Array[] = [png()], fields: Record<string, string> = {}) {
  const form = new FormData();
  const all = { artistName: 'Tinta Nueva', motivation: 'Quiero publicar mis historias.', comicTitle: 'Mi primera obra', synopsis: 'Una historia corta.', genre, ...fields };
  for (const [name, value] of Object.entries(all)) form.append(name, value);
  images.forEach((image, i) => form.append('images', new Blob([image]), `p${i}.png`));
  return fetch(`${srv.baseUrl}/api/me/author-request`, { method: 'POST', headers: { Origin: srv.origin, ...(user && { Cookie: user.cookie }) }, body: form });
}

interface RequestBody {
  id: number;
  status: string;
  rejectionReason: string | null;
  samples: { url: string }[];
}

async function created(res: Response): Promise<RequestBody> {
  assert.equal(res.status, 201, await res.clone().text());
  return ((await res.json()) as { request: RequestBody }).request;
}

test('Seguridad: permisos de la solicitud de autor', async () => {
  const [admin, author, reader] = await Promise.all([createUser('admin'), createUser('author'), createUser('reader')]);
  assert.equal((await send(null)).status, 401);
  assert.equal((await send(admin)).status, 403);
  assert.equal((await send(author)).status, 403);
  assert.equal((await api(srv, 'GET', '/api/admin/author-requests', { cookie: reader.cookie })).status, 403);
  assert.equal((await api(srv, 'GET', '/api/admin/author-requests')).status, 401);
  assert.equal((await api(srv, 'POST', '/api/admin/author-requests/1/approve', { cookie: reader.cookie })).status, 403);
});

test('Solicitud de autor: una sola pendiente por usuario', async () => {
  const reader = await createUser('reader');
  const request = await created(await send(reader, [png(), png()]));
  assert.equal(request.status, 'pending');
  assert.equal(request.samples.length, 2);
  assert.match(request.samples[0]!.url, /sig=|X-Amz-Signature=|signature/i);
  const again = await send(reader);
  assert.equal(again.status, 409);
  const mine = (await (await api(srv, 'GET', '/api/me/author-request', { cookie: reader.cookie })).json()) as { request: RequestBody | null };
  assert.equal(mine.request?.id, request.id);
});

test('RN-10: una imagen falsa se rechaza (415) y sin imágenes o con más de 3 da 400', async () => {
  const reader = await createUser('reader');
  assert.equal((await send(reader, [fake()])).status, 415);
  assert.equal((await send(reader, [])).status, 400);
  assert.equal((await send(reader, [png(), png(), png(), png()])).status, 400);
  const { rows } = await (await db()).query('SELECT 1 FROM author_requests WHERE user_id = $1', [reader.id]);
  assert.equal(rows.length, 0);
});

test('Solicitud de autor: aprobar pone is_author y audita en la misma transacción', async () => {
  const [admin, reader] = await Promise.all([createUser('admin'), createUser('reader')]);
  const request = await created(await send(reader));
  const list = (await (await api(srv, 'GET', '/api/admin/author-requests', { cookie: admin.cookie })).json()) as { requests: RequestBody[] };
  assert.ok(list.requests.some((r) => r.id === request.id));
  const res = await api(srv, 'POST', `/api/admin/author-requests/${request.id}/approve`, { cookie: admin.cookie });
  assert.equal(res.status, 204, await res.text());
  const pool = await db();
  const user = await pool.query<{ is_author: boolean }>('SELECT is_author FROM users WHERE id = $1', [reader.id]);
  assert.equal(user.rows[0]!.is_author, true);
  const audits = await pool.query<{ action: string }>(
    `SELECT action FROM audit_log WHERE (entity_type = 'users' AND entity_id = $1) OR (entity_type = 'author_requests' AND entity_id = $2)`,
    [String(reader.id), String(request.id)],
  );
  const actions = audits.rows.map((r) => r.action);
  assert.ok(actions.includes('user.author_grant'));
  assert.ok(actions.includes('author_request.approve'));
  assert.equal((await api(srv, 'POST', `/api/admin/author-requests/${request.id}/approve`, { cookie: admin.cookie })).status, 409);
});

test('Solicitud de autor: rechazar exige motivo y permite volver a enviarla', async () => {
  const [admin, reader] = await Promise.all([createUser('admin'), createUser('reader')]);
  const request = await created(await send(reader));
  assert.equal((await api(srv, 'POST', `/api/admin/author-requests/${request.id}/reject`, { cookie: admin.cookie, body: {} })).status, 400);
  const res = await api(srv, 'POST', `/api/admin/author-requests/${request.id}/reject`, { cookie: admin.cookie, body: { reason: 'Faltan páginas' } });
  assert.equal(res.status, 204, await res.text());
  const mine = (await (await api(srv, 'GET', '/api/me/author-request', { cookie: reader.cookie })).json()) as { request: RequestBody };
  assert.equal(mine.request.status, 'rejected');
  assert.equal(mine.request.rejectionReason, 'Faltan páginas');
  const audit = await (await db()).query(`SELECT 1 FROM audit_log WHERE action = 'author_request.reject' AND entity_id = $1`, [String(request.id)]);
  assert.equal(audit.rows.length, 1);
  await created(await send(reader));
});
