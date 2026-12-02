import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newImageKey } from '../../utils/image.js';
import { api, startTestServer } from './helpers.js';
import { createComic, createUser, RUN } from './reading-fixtures.js';

// Arreglos de la revisión del 2-dic: textos con sustitutos UTF-16 sueltos (la auditoría los rechazaba con un 500) y
// ningún GET crea fichas de autor. Contra koma_test; cada dato lleva el sufijo RUN.
process.env['STORAGE_DRIVER'] = 'local';

const srv = startTestServer();
const db = async () => (await import('../../db/pool.js')).pool;

test('Seguridad: una bio con un sustituto UTF-16 suelto da 400 en su campo, no 500, y un emoji se guarda entero', async () => {
  const reader = await createUser('reader');
  const save = (bio: string) => api(srv, 'PATCH', '/api/me/author', { cookie: reader.cookie, body: { bio } });
  for (const bad of ['a\ud800b', '\udc00', '\ude00\ud83d']) {
    const res = await save(bad);
    assert.equal(res.status, 400, JSON.stringify(bad));
    const { code, fields } = (await res.json()) as { code: string; fields: Record<string, string> };
    assert.equal(code, 'VALIDATION_ERROR');
    assert.deepEqual(fields, { bio: 'Contiene caracteres no válidos' });
  }
  const ok = await save('Dibujo 😀👩‍🎨🇪🇸');
  assert.equal(ok.status, 200);
  assert.equal(((await ok.json()) as { author: { bio: string } }).author.bio, 'Dibujo 😀👩‍🎨🇪🇸');
});

test('Seguridad: el nombre visible tampoco admite sustitutos sueltos', async () => {
  const reader = await createUser('reader');
  const res = await api(srv, 'PATCH', '/api/me', { cookie: reader.cookie, body: { displayName: 'Ana \ud800' } });
  assert.equal(res.status, 400);
  assert.equal(((await res.json()) as { fields: Record<string, string> }).fields['displayName'], 'Contiene caracteres no válidos');
});

test('RN-07: ningún GET crea fichas de autor, tampoco GET /api/me/author ni GET /api/admin/authors', async () => {
  const pool = await db();
  const author = await createUser('author');
  const reader = await createUser('reader');
  const admin = await createUser('admin');
  // Contenido público por SQL, sin ficha: una obra de cuenta, una importada y una ilustración.
  const own = await createComic({ name: 'noget', authorId: author.id, status: 'approved' });
  const credit = `Sin Ficha ${RUN}`;
  const imported = `rv${RUN}-importada`;
  await pool.query(
    `INSERT INTO comics (slug, title, synopsis, author_credit, license, status) VALUES ($1, 'Importada', 'Sinopsis', $2, 'CC BY 4.0', 'approved')`,
    [imported, credit],
  );
  await pool.query(
    `INSERT INTO illustrations (user_id, title, image_key, width, height, status, published_at) VALUES ($1, 'Dibujo', $2, 600, 900, 'approved', now())`,
    [reader.id, newImageKey('png')],
  );
  const created = async () =>
    (await pool.query('SELECT slug FROM authors WHERE user_id = ANY($1::int[]) OR credit_key = author_credit_key($2)', [[author.id, reader.id, admin.id], credit])).rows;
  assert.deepEqual(await created(), []);

  const visits: [string, string | undefined, number][] = [
    ['/api/me/author', author.cookie, 200],
    ['/api/me/author', reader.cookie, 200],
    ['/api/me/author', admin.cookie, 403],
    ['/api/admin/authors', admin.cookie, 200],
    [`/api/authors/sin-ficha-${RUN}`, undefined, 404],
    [`/autores/sin-ficha-${RUN}`, undefined, 404],
    [`/api/comics/${own.slug}`, undefined, 200],
    [`/api/comics/${imported}`, admin.cookie, 200],
    ['/api/comics', undefined, 200],
    ['/api/illustrations', undefined, 200],
    ['/api/me/illustrations', reader.cookie, 200],
    ['/api/me/favorites/authors', reader.cookie, 200],
    ['/perfil', reader.cookie, 200],
    ['/admin', admin.cookie, 200],
  ];
  for (const [url, cookie, status] of visits) {
    const res = await api(srv, 'GET', url, cookie === undefined ? {} : { cookie });
    assert.equal(res.status, status, url);
    await res.text();
    assert.deepEqual(await created(), [], url);
  }
});
