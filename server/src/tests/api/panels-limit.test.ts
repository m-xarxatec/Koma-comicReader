import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { api, startTestServer } from './helpers.js';
import { createComic, createUser, type TestUser } from './reading-fixtures.js';

// Máximo de 150 imágenes por capítulo (RN-10) por la API del autor, y el progreso hasta la última (RN-21).
const storageDir = mkdtempSync(path.join(tmpdir(), 'koma-panels-limit-'));
process.env['STORAGE_DRIVER'] = 'local';
process.env['STORAGE_LOCAL_DIR'] = storageDir;

const srv = startTestServer();
after(() => rm(storageDir, { recursive: true, force: true }));

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 10, 0, 0, 0, 10, 8, 6, 0, 0, 0, 0, 0, 0, 0]);

function upload(slug: string, user: TestUser) {
  const form = new FormData();
  form.append('image', new Blob([png]), 'vineta.png');
  return fetch(`${srv.baseUrl}/api/author/comics/${slug}/chapters/1/panels`, { method: 'POST', headers: { Origin: srv.origin, Cookie: user.cookie }, body: form });
}

test('RN-10: la viñeta 150 se sube y se puede mover al principio; la 151 da 400', async () => {
  const author = await createUser('author');
  const comic = await createComic({ name: 'tope-vinetas', authorId: author.id, status: 'pending', chapters: [{ number: 1, status: 'draft', panels: 149 }] });
  const last = await upload(comic.slug, author);
  assert.equal(last.status, 201);
  assert.equal(((await last.json()) as { panel: { position: number } }).panel.position, 150);

  const extra = await upload(comic.slug, author);
  assert.equal(extra.status, 400);
  const body = (await extra.json()) as { code: string; fields?: Record<string, string> };
  assert.equal(body.code, 'VALIDATION_ERROR');
  assert.equal(body.fields?.['image'], 'Un capítulo admite como mucho 150 viñetas');

  const moved = await api(srv, 'PATCH', `/api/author/comics/${comic.slug}/chapters/1/panels/150`, { body: { position: 1 }, cookie: author.cookie });
  assert.ok(moved.ok, `mover la 150: ${moved.status}`);
});
