import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { before, test } from 'node:test';
import type { Pool, PoolClient } from 'pg';
import { startTestServer } from './helpers.js';

// GET /api/tags/popular («Géneros populares» de la portada; contrato del bloque 2, añadido el 1-dic) contra koma_test.
// El orden se comprueba dentro de una transacción que se deshace, con lecturas muy por encima de las de otros archivos.
process.env['STORAGE_DRIVER'] = 'local';

const srv = startTestServer();
const RUN = randomBytes(3).toString('hex');
const BIG = 1_000_000;

interface Tag { slug: string; name: string; type: string }

let pool: Pool;
let listPopularGenres: (db: PoolClient) => Promise<Tag[]>;

before(async () => {
  ({ pool } = await import('../../db/pool.js'));
  ({ listPopularGenres } = await import('../../modules/comics/comics.service.js'));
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

async function addTag(client: PoolClient, key: string, type: 'genre' | 'theme' = 'genre', name = `Pop ${key}`): Promise<string> {
  const slug = `pop-${key}-${RUN}`;
  await client.query('INSERT INTO tags (slug, name, type) VALUES ($1, $2, $3)', [slug, name, type]);
  return slug;
}

interface ComicOptions { comicStatus?: 'approved' | 'pending'; withdrawn?: boolean; chapterWithdrawn?: boolean; chapterStatus?: 'approved' | 'pending' }

let sequence = 0;
async function addReads(client: PoolClient, tags: string[], daysAgo: number, guest: number, user: number, options: ComicOptions = {}): Promise<void> {
  sequence++;
  const comic = await client.query<{ id: number }>(
    `INSERT INTO comics (slug, title, synopsis, author_credit, license, status, deleted_at)
     VALUES ($1, 'Obra', 'Sinopsis', 'Autoría', 'CC BY 4.0', $2, CASE WHEN $3 THEN now() END) RETURNING id`,
    [`pop-${RUN}-${sequence}`, options.comicStatus ?? 'approved', options.withdrawn ?? false],
  );
  const id = comic.rows[0]!.id;
  await client.query('INSERT INTO comic_tags (comic_id, tag_id) SELECT $1, id FROM tags WHERE slug = ANY($2::text[])', [id, tags]);
  const chapter = await client.query<{ id: number }>(
    `INSERT INTO chapters (comic_id, number, title, status, published_at, deleted_at)
     VALUES ($1, 1, 'Uno', $3, CASE WHEN $3 = 'approved' THEN now() END, CASE WHEN $2 THEN now() END) RETURNING id`,
    [id, options.chapterWithdrawn ?? false, options.chapterStatus ?? 'approved'],
  );
  await client.query(
    `INSERT INTO chapter_read_counts (chapter_id, day, guest_reads, user_reads)
     VALUES ($1, (now() AT TIME ZONE 'Europe/Madrid')::date - $2::int, $3, $4)`,
    [chapter.rows[0]!.id, daysAgo, guest, user],
  );
}

test('RN-19: GET /api/tags/popular es pública y devuelve como mucho 4 géneros con slug, nombre y tipo', async () => {
  const res = await fetch(`${srv.baseUrl}/api/tags/popular`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { tags: Tag[] };
  assert.deepEqual(Object.keys(body), ['tags']);
  assert.ok(body.tags.length <= 4);
  for (const tag of body.tags) {
    assert.equal(tag.type, 'genre');
    assert.equal(Object.keys(tag).sort().join(), 'name,slug,type', 'sin cifras de lecturas');
  }
});

test('RN-19: los 4 géneros con más lecturas de 30 días (invitados y registrados); una obra suma a cada uno de sus géneros y las temáticas no cuentan', async () => {
  await inRollback(async (client) => {
    const [a, b, c, d, e] = [await addTag(client, 'a'), await addTag(client, 'b'), await addTag(client, 'c'), await addTag(client, 'd'), await addTag(client, 'e')];
    const theme = await addTag(client, 't', 'theme');
    await addReads(client, [a, theme], 0, BIG, 4 * BIG); // a: 5
    await addReads(client, [b, c], 29, 3 * BIG, 0); // b y c: 3 (día 30, dentro)
    await addReads(client, [b], 3, 0, BIG); // b: 4
    await addReads(client, [d], 1, 2 * BIG, 0); // d: 2
    await addReads(client, [e], 1, BIG, 0); // e: 1, fuera
    assert.deepEqual((await listPopularGenres(client)).map((tag) => tag.slug), [a, b, c, d]);
  });
});

test('RN-19: si empatan en 30 días decide el total y después el nombre; las lecturas más antiguas no cuentan en la ventana', async () => {
  await inRollback(async (client) => {
    const old = await addTag(client, 'old');
    const z = await addTag(client, 'z', 'genre', `AAZ ${RUN}`);
    const m = await addTag(client, 'm', 'genre', `AAM ${RUN}`);
    const more = await addTag(client, 'more', 'genre', `ZZ ${RUN}`);
    await addReads(client, [old], 30, 9 * BIG, 0); // fuera de la ventana
    await addReads(client, [z, m, more], 0, BIG, 0);
    await addReads(client, [more], 60, 5 * BIG, 0); // mismo 30 días, más total
    assert.deepEqual((await listPopularGenres(client)).map((tag) => tag.slug).slice(0, 3), [more, m, z]);
  });
});

test('RN-06: no cuentan las obras pendientes o retiradas ni los capítulos pendientes o retirados', async () => {
  await inRollback(async (client) => {
    const hidden = [await addTag(client, 'p'), await addTag(client, 'w'), await addTag(client, 'cw'), await addTag(client, 'cp')];
    await addReads(client, [hidden[0]!], 0, BIG, 0, { comicStatus: 'pending' });
    await addReads(client, [hidden[1]!], 0, BIG, 0, { withdrawn: true });
    await addReads(client, [hidden[2]!], 0, BIG, 0, { chapterWithdrawn: true });
    await addReads(client, [hidden[3]!], 0, BIG, 0, { chapterStatus: 'pending' });
    const slugs = (await listPopularGenres(client)).map((tag) => tag.slug);
    for (const slug of hidden) assert.ok(!slugs.includes(slug), slug);
  });
});
