import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { before, test } from 'node:test';
import type { Pool, PoolClient } from 'pg';
import { startTestServer } from './helpers.js';

// GET /api/tags/with-comics (géneros con al menos una obra pública, para que el filtro del catálogo nunca lleve a una
// página vacía; contrato del bloque 2, añadido el 1-dic) contra koma_test, en transacciones que se deshacen.
process.env['STORAGE_DRIVER'] = 'local';

const srv = startTestServer();
const RUN = randomBytes(3).toString('hex');

interface Tag { slug: string; name: string; type: 'genre' | 'theme' }

let pool: Pool;
let listGenresWithComics: (db: PoolClient) => Promise<Tag[]>;

before(async () => {
  ({ pool } = await import('../../db/pool.js'));
  ({ listGenresWithComics } = await import('../../modules/comics/comics.service.js'));
});

async function inRollback(run: (client: PoolClient) => Promise<void>): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await run(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

let sequence = 0;
async function addTag(client: PoolClient, name: string, type: 'genre' | 'theme' = 'genre', suffix?: string): Promise<{ id: number; slug: string }> {
  sequence++;
  const slug = `gwc-${RUN}-${suffix ?? sequence}`;
  const { rows } = await client.query<{ id: number }>('INSERT INTO tags (slug, name, type) VALUES ($1, $2, $3) RETURNING id', [slug, name, type]);
  return { id: rows[0]!.id, slug };
}

interface ComicOptions {
  status?: 'approved' | 'pending' | 'rejected';
  withdrawn?: boolean;
}

async function addComic(client: PoolClient, tagIds: readonly number[], options: ComicOptions = {}): Promise<void> {
  sequence++;
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO comics (slug, title, synopsis, author_credit, license, status, rejection_reason, deleted_at)
     VALUES ($1, 'Obra', 'Sinopsis', 'Autoría', 'CC BY 4.0', $2, CASE WHEN $2 = 'rejected' THEN 'Motivo' END, CASE WHEN $3 THEN now() END)
     RETURNING id`,
    [`gwc-${RUN}-c${sequence}`, options.status ?? 'approved', options.withdrawn ?? false],
  );
  for (const tagId of tagIds) await client.query('INSERT INTO comic_tags (comic_id, tag_id) VALUES ($1, $2)', [rows[0]!.id, tagId]);
}

test('RN-06: GET /api/tags/with-comics es pública y solo devuelve géneros, sin cifras', async () => {
  const res = await fetch(`${srv.baseUrl}/api/tags/with-comics`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { tags: Tag[] };
  assert.deepEqual(Object.keys(body), ['tags']);
  for (const tag of body.tags) {
    assert.deepEqual(Object.keys(tag).sort(), ['name', 'slug', 'type']);
    assert.equal(tag.type, 'genre');
  }
});

test('RN-06: solo los géneros con alguna obra aprobada y no retirada; ni sin obra, ni pendiente, rechazada o retirada, ni temáticas', async () => {
  await inRollback(async (client) => {
    const withComic = await addTag(client, `Koma ${RUN} con obra`);
    const empty = await addTag(client, `Koma ${RUN} sin obra`);
    const pending = await addTag(client, `Koma ${RUN} pendiente`);
    const rejected = await addTag(client, `Koma ${RUN} rechazada`);
    const withdrawn = await addTag(client, `Koma ${RUN} retirada`);
    const mixed = await addTag(client, `Koma ${RUN} mixta`); // una pendiente y una pública: sale
    const theme = await addTag(client, `Koma ${RUN} temática`, 'theme');
    await addComic(client, [withComic.id, theme.id]);
    await addComic(client, [pending.id, mixed.id], { status: 'pending' });
    await addComic(client, [rejected.id], { status: 'rejected' });
    await addComic(client, [withdrawn.id], { withdrawn: true });
    await addComic(client, [mixed.id]);
    const slugs = (await listGenresWithComics(client)).map((tag) => tag.slug);
    assert.ok(slugs.includes(withComic.slug));
    assert.ok(slugs.includes(mixed.slug));
    for (const tag of [empty, pending, rejected, withdrawn, theme]) assert.ok(!slugs.includes(tag.slug), tag.slug);
    assert.equal(new Set(slugs).size, slugs.length); // una vez aunque tenga varias obras
  });
});

test('RN-06: ordenados por nombre y, con el mismo nombre, por slug', async () => {
  await inRollback(async (client) => {
    const b = await addTag(client, `Koma ${RUN} B`);
    const a2 = await addTag(client, `Koma ${RUN} A`, 'genre', 'a2'); // se crea antes, pero su slug va después
    const a1 = await addTag(client, `Koma ${RUN} A`, 'genre', 'a1');
    const c = await addTag(client, `Koma ${RUN} C`);
    await addComic(client, [c.id, a1.id, b.id, a2.id]);
    const mine = new Set([a1.slug, a2.slug, b.slug, c.slug]);
    const tags = (await listGenresWithComics(client)).filter((tag) => mine.has(tag.slug));
    assert.deepEqual(tags.map((tag) => tag.slug), [a1.slug, a2.slug, b.slug, c.slug]);
    assert.deepEqual(tags.map((tag) => tag.name), [`Koma ${RUN} A`, `Koma ${RUN} A`, `Koma ${RUN} B`, `Koma ${RUN} C`]);
  });
});
