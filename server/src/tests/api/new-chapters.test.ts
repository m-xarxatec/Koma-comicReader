import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { before, test } from 'node:test';
import type { Pool, PoolClient } from 'pg';
import { newImageKey } from '../../utils/image.js';
import { startTestServer } from './helpers.js';

// GET /api/new-chapters (novedades: una tarjeta por obra con su último capítulo público; contrato del bloque 2,
// añadido el 1-dic) contra koma_test. Cada caso va en una transacción REPEATABLE READ que se deshace: ve una foto fija
// de la BD aunque otros archivos escriban a la vez. Las fechas de publicación van muy en el futuro para quedar
// delante de cualquier capítulo de otros archivos.
process.env['STORAGE_DRIVER'] = 'local';

const srv = startTestServer();
const RUN = randomBytes(3).toString('hex');
const PAGE_SIZE = 24;

interface Card {
  comic: { slug: string; title: string; authorCredit: string; coverUrl: string | null };
  number: number;
  title: string;
  publishedAt: string;
  moreSameDay: number;
}
interface NewChaptersPage { chapters: Card[]; page: number; pageSize: number; total: number }

let pool: Pool;
let listNewChapters: (page: number, db: PoolClient) => Promise<NewChaptersPage>;

before(async () => {
  ({ pool } = await import('../../db/pool.js'));
  ({ listNewChapters } = await import('../../modules/comics/comics.service.js'));
});

async function inRollback(run: (client: PoolClient) => Promise<void>): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await run(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

interface ComicOptions {
  status?: 'approved' | 'pending' | 'rejected';
  withdrawn?: boolean;
  coverKey?: string;
}

let sequence = 0;
async function addComic(client: PoolClient, options: ComicOptions = {}): Promise<{ id: number; slug: string }> {
  sequence++;
  const slug = `newch-${RUN}-${sequence}`;
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO comics (slug, title, synopsis, author_credit, license, status, rejection_reason, cover_key, deleted_at)
     VALUES ($1, $2, 'Sinopsis', 'Autoría de prueba', 'CC BY 4.0', $3, CASE WHEN $3 = 'rejected' THEN 'Motivo' END, $4,
             CASE WHEN $5 THEN now() END) RETURNING id`,
    [slug, `Obra ${sequence}`, options.status ?? 'approved', options.coverKey ?? null, options.withdrawn ?? false],
  );
  return { id: rows[0]!.id, slug };
}

interface ChapterOptions {
  status?: 'approved' | 'pending' | 'draft';
  withdrawn?: boolean;
}

// `madrid`: hora local de Madrid ('2099-01-02 00:45'); null = now() de la transacción (el mismo en todo el caso,
// como al importar varios capítulos de golpe) más `offsetDays`.
async function addChapter(
  client: PoolClient,
  comicId: number,
  number: number,
  published: { madrid: string } | { offsetDays: number },
  options: ChapterOptions = {},
): Promise<number> {
  const status = options.status ?? 'approved';
  const madrid = 'madrid' in published ? published.madrid : null;
  const offset = 'offsetDays' in published ? published.offsetDays : 0;
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO chapters (comic_id, number, title, status, published_at, deleted_at)
     VALUES ($1, $2, $3, $4,
             CASE WHEN $4 = 'approved' OR $7 THEN
               COALESCE(($5::text)::timestamp AT TIME ZONE 'Europe/Madrid', now() + make_interval(days => $6::int)) END,
             CASE WHEN $7 THEN now() END)
     RETURNING id`,
    [comicId, number, `Capítulo ${number}`, status, madrid, offset, options.withdrawn ?? false],
  );
  return rows[0]!.id;
}

const cardOf = (page: NewChaptersPage, slug: string) => page.chapters.find((card) => card.comic.slug === slug);

test('RN-06: GET /api/new-chapters es pública y responde la forma exacta del contrato, sin cifras de lecturas', async () => {
  const res = await fetch(`${srv.baseUrl}/api/new-chapters`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as NewChaptersPage;
  assert.deepEqual(Object.keys(body).sort(), ['chapters', 'page', 'pageSize', 'total']);
  assert.equal(body.page, 1);
  assert.equal(body.pageSize, PAGE_SIZE);
  assert.equal(typeof body.total, 'number');
  assert.ok(body.chapters.length <= PAGE_SIZE);
  for (const card of body.chapters) {
    assert.deepEqual(Object.keys(card).sort(), ['comic', 'moreSameDay', 'number', 'publishedAt', 'title']);
    assert.deepEqual(Object.keys(card.comic).sort(), ['authorCredit', 'authorSlug', 'coverUrl', 'slug', 'title']);
  }
  const second = await fetch(`${srv.baseUrl}/api/new-chapters?page=2`);
  assert.equal(second.status, 200);
  assert.equal(((await second.json()) as NewChaptersPage).page, 2);
});

for (const query of ['page=0', 'page=abc', 'page=-1', 'page=1.5']) {
  test(`RN-06: GET /api/new-chapters?${query} es 400 VALIDATION_ERROR`, async () => {
    const res = await fetch(`${srv.baseUrl}/api/new-chapters?${query}`);
    assert.equal(res.status, 400);
    const body = (await res.json()) as { code: string; fields?: Record<string, string> };
    assert.equal(body.code, 'VALIDATION_ERROR');
    assert.ok(body.fields?.['page']);
  });
}

test('RN-06: la tarjeta lleva la obra (portada firmada o null) y el capítulo, con publishedAt en ISO', async () => {
  await inRollback(async (client) => {
    const covered = await addComic(client, { coverKey: newImageKey('webp') });
    const bare = await addComic(client);
    await addChapter(client, covered.id, 1, { madrid: '2099-03-01 12:00' });
    await addChapter(client, bare.id, 7, { madrid: '2099-03-01 11:00' });
    const page = await listNewChapters(1, client);
    const card = cardOf(page, covered.slug)!;
    assert.deepEqual(Object.keys(card).sort(), ['comic', 'moreSameDay', 'number', 'publishedAt', 'title']);
    assert.deepEqual(Object.keys(card.comic).sort(), ['authorCredit', 'authorSlug', 'coverUrl', 'slug', 'title']);
    assert.equal(card.comic.title, `Obra ${sequence - 1}`);
    assert.equal(card.comic.authorCredit, 'Autoría de prueba');
    assert.match(card.comic.coverUrl ?? '', /^\/files\/.+[?&]sig=/);
    assert.equal(card.number, 1);
    assert.equal(card.title, 'Capítulo 1');
    assert.equal(card.publishedAt, '2099-03-01T11:00:00.000Z'); // 12:00 en Madrid (CET, UTC+1)
    assert.equal(card.moreSameDay, 0);
    const other = cardOf(page, bare.slug)!;
    assert.equal(other.comic.coverUrl, null);
    assert.equal(other.number, 7);
    assert.deepEqual(page.chapters.slice(0, 2).map((c) => c.comic.slug), [covered.slug, bare.slug]);
  });
});

test('RN-06: una sola tarjeta por obra, con su último capítulo publicado (no el de número mayor)', async () => {
  await inRollback(async (client) => {
    const comic = await addComic(client);
    await addChapter(client, comic.id, 5, { madrid: '2099-04-01 10:00' });
    await addChapter(client, comic.id, 2, { madrid: '2099-04-03 10:00' }); // republicado después: es el último
    await addChapter(client, comic.id, 3, { madrid: '2099-04-02 10:00' });
    const page = await listNewChapters(1, client);
    const cards = page.chapters.filter((card) => card.comic.slug === comic.slug);
    assert.equal(cards.length, 1);
    assert.equal(cards[0]!.number, 2);
    assert.equal(cards[0]!.moreSameDay, 0);
  });
});

test('RN-06: con el mismo published_at (mismo now() al importar) gana el número mayor, aunque se insertara antes', async () => {
  await inRollback(async (client) => {
    const comic = await addComic(client);
    await addChapter(client, comic.id, 2, { offsetDays: 30_000 });
    await addChapter(client, comic.id, 1, { offsetDays: 30_000 }); // id mayor, número menor
    const card = cardOf(await listNewChapters(1, client), comic.slug)!;
    assert.equal(card.number, 2);
    assert.equal(card.moreSameDay, 1);
  });
});

test('RN-06: moreSameDay cuenta los otros capítulos públicos del mismo día de Madrid, no del mismo día UTC', async () => {
  await inRollback(async (client) => {
    const comic = await addComic(client);
    // Enero (UTC+1): las 23:30 del día 1 y las 00:45 del día 2 en Madrid caen ambas el día 1 en UTC.
    await addChapter(client, comic.id, 1, { madrid: '2099-01-01 23:30' }); // otro día de Madrid: no cuenta
    await addChapter(client, comic.id, 2, { madrid: '2099-01-02 00:15' }); // cuenta
    await addChapter(client, comic.id, 3, { madrid: '2099-01-02 00:45' }); // el último
    const card = cardOf(await listNewChapters(1, client), comic.slug)!;
    assert.equal(card.number, 3);
    assert.equal(card.publishedAt, '2099-01-01T23:45:00.000Z');
    assert.equal(card.moreSameDay, 1);
  });
});

test('RN-06: los capítulos pendientes, borradores o retirados no son la tarjeta ni suman en moreSameDay', async () => {
  await inRollback(async (client) => {
    const comic = await addComic(client);
    await addChapter(client, comic.id, 1, { madrid: '2099-05-01 09:00' });
    await addChapter(client, comic.id, 2, { madrid: '2099-05-01 10:00' }); // la tarjeta
    await addChapter(client, comic.id, 3, { madrid: '2099-05-01 11:00' }, { withdrawn: true }); // más nuevo, retirado
    await addChapter(client, comic.id, 4, { madrid: '2099-05-01 12:00' }, { status: 'pending' });
    await addChapter(client, comic.id, 5, { madrid: '2099-05-01 12:30' }, { status: 'draft' });
    const page = await listNewChapters(1, client);
    const cards = page.chapters.filter((card) => card.comic.slug === comic.slug);
    assert.equal(cards.length, 1);
    assert.equal(cards[0]!.number, 2);
    assert.equal(cards[0]!.moreSameDay, 1);
  });
});

test('RN-06: las obras pendientes, rechazadas o retiradas y las que no tienen capítulos públicos no salen ni cuentan en total', async () => {
  await inRollback(async (client) => {
    const before = (await listNewChapters(1, client)).total;
    const visible = [];
    for (let i = 0; i < 3; i++) {
      const comic = await addComic(client);
      await addChapter(client, comic.id, 1, { madrid: '2099-06-01 10:00' });
      if (i === 0) await addChapter(client, comic.id, 2, { madrid: '2099-06-02 10:00' }); // dos capítulos: una tarjeta
      visible.push(comic.slug);
    }
    const hidden = [];
    for (const options of [{ status: 'pending' }, { status: 'rejected' }, { withdrawn: true }] as const) {
      const comic = await addComic(client, options);
      await addChapter(client, comic.id, 1, { madrid: '2099-06-03 10:00' });
      hidden.push(comic.slug);
    }
    const noPublic = await addComic(client);
    await addChapter(client, noPublic.id, 1, { madrid: '2099-06-03 10:00' }, { status: 'pending' });
    await addChapter(client, noPublic.id, 2, { madrid: '2099-06-03 11:00' }, { withdrawn: true });
    hidden.push(noPublic.slug);
    const page = await listNewChapters(1, client);
    assert.equal(page.total, before + 3);
    const slugs = page.chapters.map((card) => card.comic.slug);
    for (const slug of visible) assert.ok(slugs.includes(slug), slug);
    for (const slug of hidden) assert.ok(!slugs.includes(slug), slug);
  });
});

test('RN-06: orden por la fecha del último capítulo y después por su id; páginas de 24 sin repetidos', async () => {
  await inRollback(async (client) => {
    const before = (await listNewChapters(1, client)).total;
    const expected: string[] = [];
    // 26 obras: de dos en dos con la misma fecha, así que el id del capítulo (el segundo, mayor) desempata.
    for (let i = 0; i < 13; i++) {
      const day = String(28 - i).padStart(2, '0');
      const pair = [];
      for (let j = 0; j < 2; j++) {
        const comic = await addComic(client);
        await addChapter(client, comic.id, 1, { madrid: `2099-07-${day} 10:00` });
        pair.push(comic.slug);
      }
      expected.push(pair[1]!, pair[0]!);
    }
    const first = await listNewChapters(1, client);
    const second = await listNewChapters(2, client);
    assert.equal(first.total, before + 26);
    assert.equal(second.total, first.total);
    assert.equal(first.chapters.length, PAGE_SIZE);
    assert.equal(first.page, 1);
    assert.equal(second.page, 2);
    assert.equal(first.pageSize, PAGE_SIZE);
    assert.deepEqual(first.chapters.map((card) => card.comic.slug), expected.slice(0, PAGE_SIZE));
    assert.deepEqual(second.chapters.slice(0, 2).map((card) => card.comic.slug), expected.slice(PAGE_SIZE));
    const all = [...first.chapters, ...second.chapters].map((card) => card.comic.slug);
    assert.equal(new Set(all).size, all.length);
    const far = await listNewChapters(10_000, client);
    assert.deepEqual(far.chapters, []);
    assert.equal(far.total, first.total);
  });
});
