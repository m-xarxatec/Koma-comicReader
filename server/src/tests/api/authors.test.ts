import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { newImageKey } from '../../utils/image.js';
import { api, startTestServer } from './helpers.js';
import { createComic, createUser, RUN, type TestUser } from './reading-fixtures.js';

// Fichas de autor (1-dic): API pública, /api/me/author, /api/admin/authors, página /autores/:slug, slug en los DTO
// públicos y alta de la ficha al aprobar, contra koma_test. Cada dato lleva el sufijo RUN (los archivos corren en
// paralelo sobre la misma BD).
process.env['STORAGE_DRIVER'] = 'local';

const srv = startTestServer();
const db = async () => (await import('../../db/pool.js')).pool;

interface Links { website: string | null; instagram: string | null; x: string | null; youtube: string | null }
interface Card { slug: string; title: string; authorCredit: string; authorSlug: string | null; coverUrl: string | null; tags: unknown[] }
interface PublicIllustration { id: number; author: { displayName: string; slug: string | null } }
interface AuthorPage {
  author: { slug: string; name: string; kind: 'person' | 'publisher'; bio: string | null; links: Links };
  comics: Card[];
  comicsTotal: number;
  illustrations: PublicIllustration[];
  illustrationsTotal: number;
}
interface MeAuthor { author: { slug: string | null; published: boolean; bio: string | null; links: Links } }
interface AdminAuthor { id: number; slug: string; name: string; kind: string; isAccount: boolean; bio: string | null; links: Links }

const NO_LINKS: Links = { website: null, instagram: null, x: null, youtube: null };
const codeOf = async (res: Response) => `${res.status} ${((await res.json()) as { code: string }).code}`;

async function json<T>(res: Response, status = 200): Promise<T> {
  assert.equal(res.status, status, await res.clone().text());
  return (await res.json()) as T;
}

async function auditOf(res: Response) {
  const { rows } = await (await db()).query<{ action: string; actor_id: number | null; entity_type: string; entity_id: string; before: unknown; after: unknown }>(
    'SELECT action, actor_id, entity_type, entity_id, before, after FROM audit_log WHERE request_id = $1 ORDER BY id',
    [res.headers.get('x-request-id')],
  );
  return rows;
}

const getAuthor = (slug: string) => api(srv, 'GET', `/api/authors/${slug}`);

let admin: TestUser | null = null;
async function theAdmin(): Promise<TestUser> {
  admin ??= await createUser('admin');
  return admin;
}

async function rename(userId: number, displayName: string): Promise<void> {
  await (await db()).query('UPDATE users SET display_name = $2 WHERE id = $1', [userId, displayName]);
}

async function slugOfUser(userId: number): Promise<string | null> {
  const { rows } = await (await db()).query<{ slug: string }>('SELECT slug FROM authors WHERE user_id = $1', [userId]);
  return rows[0]?.slug ?? null;
}

async function slugOfCredit(credit: string): Promise<string | null> {
  const { rows } = await (await db()).query<{ slug: string }>('SELECT slug FROM authors WHERE credit_key = author_credit_key($1)', [credit]);
  return rows[0]?.slug ?? null;
}

// Obra importada (author_id NULL) con su crédito, insertada por SQL: sin ficha hasta que algo la asegure.
let imported = 0;
async function importedComic(credit: string, spec: { withdrawn?: boolean; chapter?: boolean } = {}): Promise<string> {
  const pool = await db();
  const slug = `au${RUN}-i${++imported}`;
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO comics (slug, title, synopsis, author_credit, license, status, deleted_at)
     VALUES ($1, $2, 'Sinopsis', $3, 'CC BY 4.0', 'approved', CASE WHEN $4::boolean THEN now() END) RETURNING id`,
    [slug, `Importada ${imported}`, credit, spec.withdrawn ?? false],
  );
  if (spec.chapter) {
    await pool.query(
      `INSERT INTO chapters (comic_id, number, title, status, published_at) VALUES ($1, 1, 'Uno', 'approved', now())`,
      [rows[0]!.id],
    );
  }
  return slug;
}

async function creditAuthor(credit: string): Promise<string> {
  const { withTransaction } = await import('../../db/pool.js');
  const { ensureCreditAuthor } = await import('../../modules/authors/authors.repository.js');
  return withTransaction((client) => ensureCreditAuthor(client, credit));
}

let illustrations = 0;
async function seedIllustration(userId: number, status: 'pending' | 'approved' | 'rejected' = 'approved', withdrawn = false): Promise<number> {
  const { rows } = await (await db()).query<{ id: number }>(
    `INSERT INTO illustrations (user_id, title, image_key, width, height, status, rejection_reason, published_at, deleted_at)
     VALUES ($1, $2, $3, 600, 900, $4::text, CASE WHEN $4::text = 'rejected' THEN 'Motivo' END,
             CASE WHEN $4::text = 'approved' THEN now() - make_interval(secs => $6::int) END, CASE WHEN $5::boolean THEN now() END)
     RETURNING id`,
    [userId, `Ilustración ${RUN} ${++illustrations}`, newImageKey('png'), status, withdrawn, 100_000 - illustrations],
  );
  return rows[0]!.id;
}

// Una obra pendiente de la cuenta, aprobada por el admin por la API (asegura la ficha de la cuenta).
let accountComics = 0;
async function approvedAccountComic(author: TestUser, credit?: string): Promise<string> {
  const comic = await createComic({ name: `ac${++accountComics}`, authorId: author.id, status: 'pending' });
  if (credit) await (await db()).query('UPDATE comics SET author_credit = $2 WHERE id = $1', [comic.id, credit]);
  const res = await api(srv, 'POST', `/api/admin/comics/${comic.slug}/approve`, { cookie: (await theAdmin()).cookie });
  assert.equal(res.status, 204, await res.text());
  return comic.slug;
}

// --- Ficha pública ---

test('RN-07: la ficha de un crédito importado lista sus obras públicas, con su nombre y sin enlaces', async () => {
  const credit = `Crédito Público ${RUN}`;
  const visible = await importedComic(credit, { chapter: true });
  const noChapters = await importedComic(`  crédito   PÚBLICO ${RUN} `); // misma clave; sin capítulos también cuenta
  await importedComic(credit, { withdrawn: true });
  const slug = await creditAuthor(credit);
  assert.equal(slug, `credito-publico-${RUN}`);

  const page = await json<AuthorPage>(await getAuthor(slug));
  assert.deepEqual(Object.keys(page).sort(), ['author', 'comics', 'comicsTotal', 'illustrations', 'illustrationsTotal']);
  assert.deepEqual(page.author, { slug, name: credit, kind: 'person', bio: null, links: NO_LINKS });
  assert.deepEqual(page.comics.map((comic) => comic.slug).sort(), [visible, noChapters].sort());
  assert.equal(page.comicsTotal, 2);
  assert.deepEqual([page.illustrations, page.illustrationsTotal], [[], 0]);
  assert.ok(page.comics.every((comic) => comic.authorSlug === slug));
});

test('Seguridad: (suplantación) una cuenta con el nombre de un crédito importado nunca se une a su ficha', async () => {
  const credit = `Firma Famosa ${RUN}`;
  const importedSlug = await importedComic(credit);
  const creditSlug = await creditAuthor(credit);
  const impostor = await createUser('author');
  await rename(impostor.id, credit);
  // La obra de la cuenta dice el mismo crédito: aun así enlaza a la ficha de la cuenta.
  const own = await approvedAccountComic(impostor, credit);
  const accountSlug = await slugOfUser(impostor.id);
  assert.ok(accountSlug);
  assert.notEqual(accountSlug, creditSlug);
  assert.equal(accountSlug, `${creditSlug}-2`);

  const creditPage = await json<AuthorPage>(await getAuthor(creditSlug));
  assert.deepEqual(creditPage.comics.map((comic) => comic.slug), [importedSlug]);
  const accountPage = await json<AuthorPage>(await getAuthor(accountSlug));
  assert.deepEqual(accountPage.comics.map((comic) => comic.slug), [own]);
  assert.equal(accountPage.author.name, credit);

  const ficha = await json<{ comic: { authorSlug: string | null } }>(await api(srv, 'GET', `/api/comics/${own}`));
  assert.equal(ficha.comic.authorSlug, accountSlug);
  const search = await json<{ comics: Card[] }>(await api(srv, 'GET', `/api/comics?q=${encodeURIComponent(credit)}`));
  assert.deepEqual(
    Object.fromEntries(search.comics.map((comic) => [comic.slug, comic.authorSlug])),
    { [importedSlug]: creditSlug, [own]: accountSlug },
  );
});

test('RN-22: la ficha de una cuenta lista solo sus obras e ilustraciones aprobadas y no retiradas', async () => {
  const author = await createUser('author');
  const approved = await approvedAccountComic(author);
  await createComic({ name: `pend${RUN}a`, authorId: author.id, status: 'pending' });
  await createComic({ name: `ret${RUN}a`, authorId: author.id, withdrawn: true });
  const older = await seedIllustration(author.id);
  const newer = await seedIllustration(author.id);
  await seedIllustration(author.id, 'pending');
  await seedIllustration(author.id, 'rejected');
  await seedIllustration(author.id, 'approved', true);
  const slug = (await slugOfUser(author.id))!;

  const page = await json<AuthorPage>(await getAuthor(slug));
  assert.deepEqual(page.author, { slug, name: `author ${RUN}`, kind: 'person', bio: null, links: NO_LINKS });
  assert.deepEqual(page.comics.map((comic) => comic.slug), [approved]);
  assert.equal(page.comicsTotal, 1);
  assert.deepEqual(page.illustrations.map((item) => item.id), [newer, older]);
  assert.equal(page.illustrationsTotal, 2);
  assert.deepEqual(page.illustrations[0]!.author, { displayName: `author ${RUN}`, slug });
});

test('RN-06: 404 si la ficha no existe, si el slug no es válido o si no tiene nada público', async () => {
  assert.equal(await codeOf(await getAuthor(`no-existe-${RUN}`)), '404 NOT_FOUND');
  assert.equal(await codeOf(await getAuthor('Mayúsculas')), '404 NOT_FOUND');
  assert.equal(await codeOf(await api(srv, 'GET', `/api/authors/no-existe-${RUN}/comics`)), '404 NOT_FOUND');
  // Una cuenta con ficha cuya única obra se retiró y con una ilustración solo pendiente.
  const author = await createUser('author');
  const slug = await approvedAccountComic(author);
  await (await db()).query('UPDATE comics SET deleted_at = now() WHERE slug = $1', [slug]);
  await seedIllustration(author.id, 'pending');
  const authorSlug = (await slugOfUser(author.id))!;
  assert.equal(await codeOf(await getAuthor(authorSlug)), '404 NOT_FOUND');
  assert.equal(await codeOf(await api(srv, 'GET', `/api/authors/${authorSlug}/illustrations`)), '404 NOT_FOUND');
});

test('RN-15: la ficha de una cuenta suspendida se ve con sus obras, con la bio y los enlaces en null', async () => {
  const author = await createUser('author');
  const comic = await approvedAccountComic(author);
  const slug = (await slugOfUser(author.id))!;
  await (await db()).query(`UPDATE authors SET bio = 'Bio', website = 'https://example.com/' WHERE user_id = $1`, [author.id]);
  await (await db()).query(`UPDATE users SET status = 'suspended' WHERE id = $1`, [author.id]);
  const page = await json<AuthorPage>(await getAuthor(slug));
  assert.deepEqual(page.comics.map((item) => item.slug), [comic]);
  assert.equal(page.author.bio, null);
  assert.deepEqual(page.author.links, NO_LINKS);
});

test('RN-07: la ficha pagina obras e ilustraciones de 24 en 24', async () => {
  const credit = `Prolífica ${RUN}`;
  for (let n = 0; n < 25; n++) await importedComic(credit);
  const slug = await creditAuthor(credit);
  const first = await json<AuthorPage>(await getAuthor(slug));
  assert.equal(first.comics.length, 24);
  assert.equal(first.comicsTotal, 25);
  const second = await json<{ comics: Card[]; page: number; pageSize: number; total: number }>(await api(srv, 'GET', `/api/authors/${slug}/comics?page=2`));
  assert.deepEqual([second.comics.length, second.page, second.pageSize, second.total], [1, 2, 24, 25]);
  const all = new Set([...first.comics, ...second.comics].map((comic) => comic.slug));
  assert.equal(all.size, 25, 'sin repetir obras entre páginas');
  assert.equal(await codeOf(await api(srv, 'GET', `/api/authors/${slug}/comics?page=0`)), '400 VALIDATION_ERROR');

  const illustrator = await createUser('reader');
  for (let n = 0; n < 25; n++) await seedIllustration(illustrator.id);
  const { withTransaction } = await import('../../db/pool.js');
  const { ensureAccountAuthor } = await import('../../modules/authors/authors.repository.js');
  const illustratorSlug = await withTransaction((client) => ensureAccountAuthor(client, illustrator.id));
  const board = await json<AuthorPage>(await getAuthor(illustratorSlug));
  assert.deepEqual([board.illustrations.length, board.illustrationsTotal, board.comicsTotal], [24, 25, 0]);
  const rest = await json<{ illustrations: PublicIllustration[]; page: number; pageSize: number; total: number }>(
    await api(srv, 'GET', `/api/authors/${illustratorSlug}/illustrations?page=2`),
  );
  assert.deepEqual([rest.illustrations.length, rest.page, rest.pageSize, rest.total], [1, 2, 24, 25]);
});

// --- Alta de la ficha: slugs, aprobación e idempotencia ---

test('RN-09: dos cuentas con el mismo nombre con acentos reciben -2; el slug no cambia al renombrar y el nombre sí', async () => {
  const name = `Ñandú Pérez ${RUN}`;
  const first = await createUser('author');
  const second = await createUser('author');
  await rename(first.id, name);
  await rename(second.id, name);
  await approvedAccountComic(first);
  await approvedAccountComic(second);
  const firstSlug = await slugOfUser(first.id);
  assert.equal(firstSlug, `nandu-perez-${RUN}`);
  assert.equal(await slugOfUser(second.id), `nandu-perez-${RUN}-2`);

  await rename(first.id, `Otro Nombre ${RUN}`);
  await approvedAccountComic(first); // vuelve a asegurar: no crea otra ni cambia el slug
  const { rows } = await (await db()).query('SELECT slug FROM authors WHERE user_id = $1', [first.id]);
  assert.deepEqual(rows, [{ slug: firstSlug }]);
  assert.equal((await json<AuthorPage>(await getAuthor(firstSlug))).author.name, `Otro Nombre ${RUN}`);
});

test('RN-22: aprobar una ilustración asegura la ficha de su cuenta, en la misma transacción y sin auditoría propia', async () => {
  const reader = await createUser('reader');
  const id = await seedIllustration(reader.id, 'pending');
  assert.equal(await slugOfUser(reader.id), null);
  const res = await api(srv, 'POST', `/api/admin/illustrations/${id}/approve`, { cookie: (await theAdmin()).cookie });
  assert.equal(res.status, 204);
  assert.ok((await slugOfUser(reader.id))?.startsWith(`reader-${RUN}`));
  assert.deepEqual((await auditOf(res)).map((row) => row.action), ['illustration.approve']);
});

test('RN-05: aprobar una obra asegura la ficha de su cuenta; rechazarla no', async () => {
  const author = await createUser('author');
  const comic = await createComic({ name: `rej${RUN}`, authorId: author.id, status: 'pending' });
  const rejected = await api(srv, 'POST', `/api/admin/comics/${comic.slug}/reject`, { cookie: (await theAdmin()).cookie, body: { reason: 'No' } });
  assert.equal(rejected.status, 204);
  assert.equal(await slugOfUser(author.id), null);
  const res = await api(srv, 'POST', `/api/admin/comics/${(await createComic({ name: `apr${RUN}`, authorId: author.id, status: 'pending' })).slug}/approve`, {
    cookie: (await theAdmin()).cookie,
  });
  assert.equal(res.status, 204);
  assert.ok(await slugOfUser(author.id));
  assert.deepEqual((await auditOf(res)).map((row) => row.action), ['comic.approve']);
});

test('RN-05: demo:data, que aprueba por SQL, también asegura la ficha de la cuenta', async () => {
  const { moderate } = await import('../../scripts/demo-data.js');
  const audit = await import('../../modules/audit/audit.service.js');
  const author = await createUser('author');
  const comic = await createComic({ name: `demo${RUN}`, authorId: author.id, status: 'pending' });
  const summary = { approved: { comics: 0, chapters: 0 }, rejected: 0 };
  const client = await (await db()).connect();
  try {
    await client.query('BEGIN');
    await moderate(client, audit, randomUUID(), [{ title: 'Faro de medianoche', slug: comic.slug }], summary);
    assert.equal(summary.approved.comics, 1);
    assert.equal((await client.query('SELECT 1 FROM authors WHERE user_id = $1', [author.id])).rowCount, 1);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('RN-07: asegurar la ficha es idempotente y a prueba de concurrencia (una sola fila)', async () => {
  const { withTransaction } = await import('../../db/pool.js');
  const { ensureAccountAuthor } = await import('../../modules/authors/authors.repository.js');
  const reader = await createUser('reader');
  await rename(reader.id, `Concurrente ${RUN}`);
  const slugs = await Promise.all(Array.from({ length: 6 }, () => withTransaction((client: PoolClient) => ensureAccountAuthor(client, reader.id))));
  assert.equal(new Set(slugs).size, 1);
  assert.equal(slugs[0], `concurrente-${RUN}`);
  // Cuatro cuentas con el mismo nombre a la vez: cuatro fichas con slugs distintos.
  const namesakes: TestUser[] = [];
  for (let n = 0; n < 4; n++) {
    namesakes.push(await createUser('reader'));
    await rename(namesakes[n]!.id, `Homónimo ${RUN}`);
  }
  const taken = await Promise.all(namesakes.map((user) => withTransaction((client: PoolClient) => ensureAccountAuthor(client, user.id))));
  assert.deepEqual(taken.sort(), [`homonimo-${RUN}`, `homonimo-${RUN}-2`, `homonimo-${RUN}-3`, `homonimo-${RUN}-4`]);
  const credit = `Crédito Concurrente ${RUN}`;
  const creditSlugs = await Promise.all(Array.from({ length: 6 }, (_, n) => creditAuthor(n % 2 ? credit.toUpperCase() : credit)));
  assert.equal(new Set(creditSlugs).size, 1);
  const { rows } = await (await db()).query('SELECT count(*)::int AS n FROM authors WHERE credit_key = author_credit_key($1)', [credit]);
  assert.equal(rows[0].n, 1);
});

test('Seguridad: ningún GET crea fichas', async () => {
  const credit = `Sin Ficha ${RUN}`;
  const slug = await importedComic(credit);
  await api(srv, 'GET', `/api/comics/${slug}`);
  await api(srv, 'GET', `/api/comics?q=${encodeURIComponent(credit)}`);
  await api(srv, 'GET', `/api/authors/sin-ficha-${RUN}`);
  await api(srv, 'GET', `/autores/sin-ficha-${RUN}`);
  assert.equal(await slugOfCredit(credit), null);
});

// --- Slug del autor en los DTO públicos ---

test('RN-07: el catálogo, la ficha, las novedades, los más leídos y el tablero llevan el slug del autor (null sin ficha)', async () => {
  const credit = `Enlazada ${RUN}`;
  const linked = await importedComic(credit, { chapter: true });
  const creditSlug = await creditAuthor(credit);
  const orphan = await importedComic(`Sin Enlace ${RUN}`, { chapter: true });

  const catalog = await json<{ comics: Card[] }>(await api(srv, 'GET', `/api/comics?q=${RUN}`));
  const bySlug = Object.fromEntries(catalog.comics.map((comic) => [comic.slug, comic.authorSlug]));
  assert.equal(bySlug[linked], creditSlug);
  assert.equal(bySlug[orphan], null);
  assert.equal((await json<{ comic: Card }>(await api(srv, 'GET', `/api/comics/${linked}`))).comic.authorSlug, creditSlug);
  assert.equal((await json<{ comic: Card }>(await api(srv, 'GET', `/api/comics/${orphan}`))).comic.authorSlug, null);

  // Novedades: el capítulo más reciente es el de `orphan` o `linked`; se recorren las páginas hasta encontrarlos.
  const found: Record<string, string | null> = {};
  for (let page = 1; page <= 50 && Object.keys(found).length < 2; page++) {
    const body = await json<{ chapters: { comic: { slug: string; authorSlug: string | null } }[] }>(await api(srv, 'GET', `/api/new-chapters?page=${page}`));
    for (const card of body.chapters) if (card.comic.slug === linked || card.comic.slug === orphan) found[card.comic.slug] = card.comic.authorSlug;
    if (body.chapters.length === 0) break;
  }
  assert.deepEqual(found, { [linked]: creditSlug, [orphan]: null });

  // Los más leídos, en una transacción que se deshace con lecturas muy por encima de las de otros archivos.
  const { pool } = await import('../../db/pool.js');
  const { listFeaturedComics } = await import('../../modules/comics/comics.service.js');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO chapter_read_counts (chapter_id, day, guest_reads)
       SELECT ch.id, (now() AT TIME ZONE 'Europe/Madrid')::date, 1000000000 FROM chapters ch JOIN comics c ON c.id = ch.comic_id WHERE c.slug = $1`,
      [linked],
    );
    const featured = await listFeaturedComics(client);
    assert.equal(featured[0]!.slug, linked);
    assert.equal(featured[0]!.authorSlug, creditSlug);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }

  // Tablero: una ilustración de una cuenta con ficha y otra sin ella.
  const withProfile = await createUser('reader');
  const withoutProfile = await createUser('reader');
  const tagged = `enlace-${RUN}`;
  const a = await seedIllustration(withProfile.id);
  const b = await seedIllustration(withoutProfile.id);
  await (await db()).query('INSERT INTO illustration_tags (illustration_id, tag) VALUES ($1, $3), ($2, $3)', [a, b, tagged]);
  const { withTransaction } = await import('../../db/pool.js');
  const { ensureAccountAuthor } = await import('../../modules/authors/authors.repository.js');
  const profileSlug = await withTransaction((tx) => ensureAccountAuthor(tx, withProfile.id));
  const board = await json<{ illustrations: PublicIllustration[] }>(await api(srv, 'GET', `/api/illustrations?tag=${tagged}`));
  assert.deepEqual(Object.fromEntries(board.illustrations.map((item) => [item.id, item.author.slug])), { [a]: profileSlug, [b]: null });
});

// --- /api/me/author ---

test('Seguridad: /api/me/author exige sesión (401) y no es para el admin (403)', async () => {
  assert.equal(await codeOf(await api(srv, 'GET', '/api/me/author')), '401 UNAUTHENTICATED');
  assert.equal(await codeOf(await api(srv, 'PATCH', '/api/me/author', { body: { bio: 'Hola' } })), '401 UNAUTHENTICATED');
  const adminUser = await theAdmin();
  assert.equal(await codeOf(await api(srv, 'GET', '/api/me/author', { cookie: adminUser.cookie })), '403 FORBIDDEN');
  assert.equal(await codeOf(await api(srv, 'PATCH', '/api/me/author', { cookie: adminUser.cookie, body: { bio: 'Hola' } })), '403 FORBIDDEN');
  // Al admin, 403 aunque el cuerpo no sea válido.
  assert.equal(await codeOf(await api(srv, 'PATCH', '/api/me/author', { cookie: adminUser.cookie, body: { bio: 3 } })), '403 FORBIDDEN');
  const { rows } = await (await db()).query('SELECT 1 FROM authors WHERE user_id = $1', [adminUser.id]);
  assert.equal(rows.length, 0);
});

test('RN-07: PATCH /api/me/author crea la ficha si falta y audita solo los campos cambiados, en la misma transacción', async () => {
  const reader = await createUser('reader');
  await rename(reader.id, `Mi Ficha ${RUN}`);
  const empty = await json<MeAuthor>(await api(srv, 'GET', '/api/me/author', { cookie: reader.cookie }));
  assert.deepEqual(empty, { author: { slug: null, published: false, bio: null, links: NO_LINKS } });

  const res = await api(srv, 'PATCH', '/api/me/author', {
    cookie: reader.cookie,
    body: { bio: ' Dibujo cómics.\r\nY café. ', website: '', instagram: 'https://www.instagram.com/koma' },
  });
  const body = await json<MeAuthor>(res);
  const slug = `mi-ficha-${RUN}`;
  assert.deepEqual(body, {
    author: { slug, published: false, bio: 'Dibujo cómics.\nY café.', links: { ...NO_LINKS, instagram: 'https://www.instagram.com/koma' } },
  });
  const audit = await auditOf(res);
  assert.equal(audit.length, 1);
  const { rows } = await (await db()).query<{ id: number }>('SELECT id FROM authors WHERE user_id = $1', [reader.id]);
  assert.deepEqual(audit[0], {
    action: 'author.update',
    actor_id: reader.id,
    entity_type: 'authors',
    entity_id: String(rows[0]!.id),
    before: { bio: null, instagram: null },
    after: { bio: 'Dibujo cómics.\nY café.', instagram: 'https://www.instagram.com/koma' },
  });

  // Sin cambios: 200 y sin auditoría.
  const same = await api(srv, 'PATCH', '/api/me/author', { cookie: reader.cookie, body: { instagram: 'https://www.instagram.com/koma' } });
  assert.equal(same.status, 200);
  assert.deepEqual(await auditOf(same), []);

  // '' vuelve a null.
  const cleared = await api(srv, 'PATCH', '/api/me/author', { cookie: reader.cookie, body: { bio: '', instagram: '' } });
  assert.deepEqual((await json<MeAuthor>(cleared)).author, { slug, published: false, bio: null, links: NO_LINKS });
  assert.deepEqual((await auditOf(cleared))[0]!.after, { bio: null, instagram: null });

  // Con una ilustración pública, published = true.
  await seedIllustration(reader.id);
  assert.equal((await json<MeAuthor>(await api(srv, 'GET', '/api/me/author', { cookie: reader.cookie }))).author.published, true);
});

test('Seguridad: si la auditoría falla, no queda ni el cambio de la ficha ni el alta al aprobar', async () => {
  const { updateOwnAuthor } = await import('../../modules/authors/authors.service.js');
  const { reviewComic } = await import('../../modules/admin/admin.service.js');
  const { findById } = await import('../../modules/users/users.repository.js');
  const pool = await db();
  const broken = { ip: 'no-es-una-ip', requestId: `00000000-0000-4000-8000-${RUN.padStart(12, '0')}` }; // audit_log.ip es inet: falla
  const reader = (await findById(pool, (await createUser('reader')).id))!;
  await assert.rejects(updateOwnAuthor(reader, { bio: 'Hola' }, broken), { code: '22P02' });
  assert.equal(await slugOfUser(reader.id), null);

  const author = await createUser('author');
  const comic = await createComic({ name: `aud${RUN}`, authorId: author.id, status: 'pending' });
  const adminUser = (await findById(pool, (await theAdmin()).id))!;
  await assert.rejects(reviewComic(adminUser, comic.slug, { decision: 'approve' }, broken), { code: '22P02' });
  assert.equal(await slugOfUser(author.id), null);
});

test('Seguridad: PATCH /api/me/author rechaza enlaces maliciosos (400 con fields) y no cambia nada', async () => {
  const reader = await createUser('reader');
  for (const [field, value] of [
    ['website', 'javascript:alert(1)'],
    ['website', 'http://example.com/'],
    ['instagram', 'https://instagram.com.evil.tld/koma'],
    ['x', 'https://user:pass@x.com/koma'],
    ['youtube', 'https://evil.tld/youtube.com'],
  ] as const) {
    const res = await api(srv, 'PATCH', '/api/me/author', { cookie: reader.cookie, body: { [field]: value } });
    assert.equal(res.status, 400, `${field}=${value}`);
    const error = (await res.json()) as { code: string; fields: Record<string, string> };
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.ok(error.fields[field], field);
  }
  assert.equal(await slugOfUser(reader.id), null);
});

test('Seguridad: PATCH /api/me/author exige el Origin propio (CSRF)', async () => {
  const reader = await createUser('reader');
  for (const origin of [null, 'https://evil.example']) {
    const res = await fetch(`${srv.baseUrl}/api/me/author`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: reader.cookie, ...(origin && { Origin: origin }) },
      body: JSON.stringify({ bio: 'Sin Origin' }),
    });
    assert.equal(await codeOf(res), '403 CSRF');
  }
  assert.equal(await slugOfUser(reader.id), null);
});

// --- Admin ---

test('Seguridad: /api/admin/authors exige sesión (401) y rol admin (403)', async () => {
  assert.equal(await codeOf(await api(srv, 'GET', '/api/admin/authors')), '401 UNAUTHENTICATED');
  for (const kind of ['reader', 'author', 'premium'] as const) {
    const user = await createUser(kind);
    assert.equal(await codeOf(await api(srv, 'GET', '/api/admin/authors', { cookie: user.cookie })), '403 FORBIDDEN', kind);
    assert.equal(await codeOf(await api(srv, 'PATCH', '/api/admin/authors/1', { cookie: user.cookie, body: { bio: 'x' } })), '403 FORBIDDEN', kind);
  }
});

test('RN-07: el admin lista todas las fichas por nombre y modera bio y enlaces; el tipo solo en las de crédito (409 en cuentas)', async () => {
  const adminUser = await theAdmin();
  const credit = `Editorial ${RUN}`;
  await importedComic(credit);
  const creditSlug = await creditAuthor(credit);
  const author = await createUser('author');
  await rename(author.id, `Editorial ${RUN} Cuenta`);
  await approvedAccountComic(author);
  await (await db()).query(`UPDATE authors SET bio = 'Spam', youtube = 'https://youtu.be/x' WHERE user_id = $1`, [author.id]);
  await (await db()).query(`UPDATE users SET status = 'suspended' WHERE id = $1`, [author.id]);

  // Todas, de página en página, por nombre. Otros archivos crean fichas a la vez y pueden correr filas a la página
  // siguiente: se recorre hasta una página vacía y cada ficha cuenta una vez.
  const byId = new Map<number, AdminAuthor>();
  for (let page = 1; ; page++) {
    const body = await json<{ authors: AdminAuthor[]; page: number; pageSize: number; total: number }>(
      await api(srv, 'GET', `/api/admin/authors?page=${page}`, { cookie: adminUser.cookie }),
    );
    assert.deepEqual([body.page, body.pageSize], [page, 50]);
    assert.ok(body.total >= 2);
    for (const item of body.authors) byId.set(item.id, item);
    if (body.authors.length === 0) break;
  }
  const all = [...byId.values()];
  const mine = all.filter((item) => item.name.startsWith(`Editorial ${RUN}`));
  assert.deepEqual(mine.map((item) => [item.slug, item.isAccount]), [
    [creditSlug, false],
    [(await slugOfUser(author.id))!, true],
  ]);
  const account = mine[1]!;
  assert.deepEqual(Object.keys(account).sort(), ['bio', 'id', 'isAccount', 'kind', 'links', 'name', 'slug']);
  assert.equal(account.bio, 'Spam', 'el admin ve la bio de un suspendido para moderarla');

  const creditId = mine[0]!.id;
  const res = await api(srv, 'PATCH', `/api/admin/authors/${creditId}`, { cookie: adminUser.cookie, body: { kind: 'publisher' } });
  assert.equal((await json<{ author: AdminAuthor }>(res)).author.kind, 'publisher');
  assert.deepEqual(await auditOf(res), [
    { action: 'author.update', actor_id: adminUser.id, entity_type: 'authors', entity_id: String(creditId), before: { kind: 'person' }, after: { kind: 'publisher' } },
  ]);
  assert.equal((await json<AuthorPage>(await getAuthor(creditSlug))).author.kind, 'publisher');

  assert.equal(await codeOf(await api(srv, 'PATCH', `/api/admin/authors/${account.id}`, { cookie: adminUser.cookie, body: { kind: 'person' } })), '409 CONFLICT');
  const moderated = await api(srv, 'PATCH', `/api/admin/authors/${account.id}`, { cookie: adminUser.cookie, body: { bio: '', youtube: '' } });
  assert.deepEqual((await json<{ author: AdminAuthor }>(moderated)).author.links, NO_LINKS);
  assert.deepEqual((await auditOf(moderated))[0]!.before, { bio: 'Spam', youtube: 'https://youtu.be/x' });

  assert.equal(await codeOf(await api(srv, 'PATCH', '/api/admin/authors/2147483647', { cookie: adminUser.cookie, body: { bio: 'x' } })), '404 NOT_FOUND');
  assert.equal(await codeOf(await api(srv, 'PATCH', '/api/admin/authors/abc', { cookie: adminUser.cookie, body: { bio: 'x' } })), '404 NOT_FOUND');
  assert.equal(
    await codeOf(await api(srv, 'PATCH', `/api/admin/authors/${creditId}`, { cookie: adminUser.cookie, body: { website: 'javascript:alert(1)' } })),
    '400 VALIDATION_ERROR',
  );
});

// --- Página /autores/:slug ---

test('Seguridad: /autores/:slug sirve la página con el nombre escapado por el servidor; 404 si no existe o no tiene nada público', async () => {
  const author = await createUser('author');
  await rename(author.id, `<b>Ana</b> & ${RUN}`);
  await approvedAccountComic(author);
  const slug = (await slugOfUser(author.id))!;
  const res = await fetch(`${srv.baseUrl}/autores/${slug}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /^text\/html/);
  const html = await res.text();
  assert.ok(html.includes(`&lt;b&gt;Ana&lt;/b&gt; &amp; ${RUN}`));
  assert.ok(!html.includes('<b>Ana</b>'));
  assert.match(html, /<h1[^>]*>&lt;b&gt;Ana&lt;\/b&gt; &amp; [0-9a-f]+<\/h1>/);
  assert.ok(html.includes('<script type="module" src="/js/pages/author-profile.js"></script>'));
  assert.ok(html.includes('class="site-header"') && html.includes('site-footer'));

  assert.equal((await fetch(`${srv.baseUrl}/autores/no-existe-${RUN}`)).status, 404);
  assert.equal((await fetch(`${srv.baseUrl}/autores/Mal%20Slug`)).status, 404);
  await (await db()).query('UPDATE comics SET deleted_at = now() WHERE author_id = $1', [author.id]);
  const gone = await fetch(`${srv.baseUrl}/autores/${slug}`);
  assert.equal(gone.status, 404);
  assert.match(gone.headers.get('content-type') ?? '', /^text\/html/);
});
