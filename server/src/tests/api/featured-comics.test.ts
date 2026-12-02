import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { before, test } from 'node:test';
import type { Pool, PoolClient } from 'pg';
import { newImageKey } from '../../utils/image.js';
import { startTestServer } from './helpers.js';

// GET /api/featured-comics (los 6 cómics de la portada; contrato del bloque 2, añadido el 1-dic) contra koma_test. El
// orden se comprueba en una transacción que se deshace, con lecturas muy por encima de las de otros archivos.
process.env['STORAGE_DRIVER'] = 'local';

const srv = startTestServer();
const RUN = randomBytes(3).toString('hex');
const BIG = 1_000_000;

interface Card { slug: string; title: string; authorCredit: string; coverUrl: string | null; tags: unknown[] }

let pool: Pool;
let listFeaturedComics: (db: PoolClient) => Promise<Card[]>;

before(async () => {
  ({ pool } = await import('../../db/pool.js'));
  ({ listFeaturedComics } = await import('../../modules/comics/comics.service.js'));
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

interface ComicOptions {
  status?: 'approved' | 'pending';
  withdrawn?: boolean;
  chapterStatus?: 'approved' | 'pending';
  chapterWithdrawn?: boolean;
  coverKey?: string;
  ageDays?: number; // negativo = más nueva que cualquier otra
}

let sequence = 0;
async function addComic(client: PoolClient, reads: readonly [daysAgo: number, guest: number, user: number][], options: ComicOptions = {}): Promise<string> {
  sequence++;
  const slug = `feat-${RUN}-${sequence}`;
  const comic = await client.query<{ id: number }>(
    `INSERT INTO comics (slug, title, synopsis, author_credit, license, status, cover_key, deleted_at, created_at)
     VALUES ($1, 'Obra', 'Sinopsis', 'Autoría', 'CC BY 4.0', $2, $3, CASE WHEN $4 THEN now() END, now() - make_interval(days => $5)) RETURNING id`,
    [slug, options.status ?? 'approved', options.coverKey ?? null, options.withdrawn ?? false, options.ageDays ?? 0],
  );
  const chapter = await client.query<{ id: number }>(
    `INSERT INTO chapters (comic_id, number, title, status, published_at, deleted_at)
     VALUES ($1, 1, 'Uno', $2, CASE WHEN $2 = 'approved' THEN now() END, CASE WHEN $3 THEN now() END) RETURNING id`,
    [comic.rows[0]!.id, options.chapterStatus ?? 'approved', options.chapterWithdrawn ?? false],
  );
  for (const [daysAgo, guest, user] of reads) {
    await client.query(
      `INSERT INTO chapter_read_counts (chapter_id, day, guest_reads, user_reads)
       VALUES ($1, (now() AT TIME ZONE 'Europe/Madrid')::date - $2::int, $3, $4)`,
      [chapter.rows[0]!.id, daysAgo, guest, user],
    );
  }
  return slug;
}

const slugs = async (client: PoolClient) => (await listFeaturedComics(client)).map((comic) => comic.slug);

test('RN-19: GET /api/featured-comics es pública y devuelve como mucho 6 tarjetas, sin cifras de lecturas', async () => {
  const res = await fetch(`${srv.baseUrl}/api/featured-comics`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { comics: Card[] };
  assert.deepEqual(Object.keys(body), ['comics']);
  assert.ok(body.comics.length <= 6);
  for (const comic of body.comics) assert.equal(Object.keys(comic).sort().join(), 'authorCredit,authorSlug,coverUrl,slug,tags,title');
});

test('RN-19: las 6 obras con más lecturas de 30 días (invitados y registrados), después por total y después la más nueva', async () => {
  await inRollback(async (client) => {
    const old = await addComic(client, [[30, 9 * BIG, 0]]); // fuera de la ventana
    const tieOlder = await addComic(client, [[1, 2 * BIG, 0]], { ageDays: 5 });
    const tieNewer = await addComic(client, [[1, 0, 2 * BIG]], { ageDays: 1 });
    const tieTotal = await addComic(client, [[1, 2 * BIG, 0], [60, BIG, 0]], { ageDays: 9 });
    const first = await addComic(client, [[0, 3 * BIG, 3 * BIG]]);
    const second = await addComic(client, [[29, 5 * BIG, 0]]); // día 30, dentro
    const third = await addComic(client, [[0, 4 * BIG, 0]]);
    assert.deepEqual(await slugs(client), [first, second, third, tieTotal, tieNewer, tieOlder]);
    assert.ok(!(await slugs(client)).includes(old));
  });
});

test('RN-19: si no llegan a 6 con lecturas, se completa con las más nuevas; la portada va firmada', async () => {
  await inRollback(async (client) => {
    await client.query('DELETE FROM chapter_read_counts');
    const read = await addComic(client, [[0, 1, 0]], { ageDays: 400, coverKey: newImageKey('webp') });
    const fresh = [];
    for (let i = 0; i < 6; i++) fresh.push(await addComic(client, [], { ageDays: -100 - i })); // la última, la más nueva
    const cards = await listFeaturedComics(client);
    assert.deepEqual(cards.map((comic) => comic.slug), [read, ...fresh.reverse().slice(0, 5)]);
    assert.match(cards[0]!.coverUrl ?? '', /^\/files\/.+[?&]sig=/);
  });
});

test('RN-06: no salen las obras pendientes o retiradas, y los capítulos pendientes o retirados no suman lecturas', async () => {
  await inRollback(async (client) => {
    const reads: [number, number, number][] = [[0, 9 * BIG, 0]];
    const hidden = [await addComic(client, reads, { status: 'pending' }), await addComic(client, reads, { withdrawn: true })];
    const noReads = [
      await addComic(client, reads, { chapterStatus: 'pending', ageDays: 900 }),
      await addComic(client, reads, { chapterWithdrawn: true, ageDays: 900 }),
    ];
    for (let i = 0; i < 6; i++) await addComic(client, [[0, BIG, 0]]);
    const list = await slugs(client);
    for (const slug of [...hidden, ...noReads]) assert.ok(!list.includes(slug), slug);
  });
});
