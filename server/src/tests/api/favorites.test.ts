import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { newImageKey } from '../../utils/image.js';
import { api, startTestServer } from './helpers.js';
import { createComic, createUser, RUN, type TestComic, type TestUser } from './reading-fixtures.js';

// Corazones y favoritos (1-dic; docs/plan_mvp.md, «Corazones y favoritos») contra koma_test. Cada dato lleva el sufijo
// RUN (los archivos corren en paralelo sobre la misma BD).
process.env['STORAGE_DRIVER'] = 'local';

const srv = startTestServer();
const db = async () => (await import('../../db/pool.js')).pool;

interface State { favorites: number; favorited: boolean }
interface Illustration { id: number; favorites: number; favorited: boolean }
interface FavoriteAuthor { slug: string; name: string; kind: string; comicsTotal: number; illustrationsTotal: number }
interface Paged { page: number; pageSize: number; total: number }

const codeOf = async (res: Response) => `${res.status} ${((await res.json()) as { code: string }).code}`;

async function json<T>(res: Response, status = 200): Promise<T> {
  assert.equal(res.status, status, await res.clone().text());
  return (await res.json()) as T;
}

type Who = TestUser | null;
const call = (method: string, path: string, user: Who) => api(srv, method, path, user ? { cookie: user.cookie } : {});
const put = (path: string, user: Who) => call('PUT', `${path}/favorite`, user);
const del = (path: string, user: Who) => call('DELETE', `${path}/favorite`, user);
const get = (path: string, user: Who = null) => call('GET', path, user);

const comicPath = (slug: string) => `/api/comics/${slug}`;
const authorPath = (slug: string) => `/api/authors/${slug}`;
const illustrationPath = (id: number | string) => `/api/illustrations/${id}`;

let comicCount = 0;
const newComic = (spec: { status?: 'approved' | 'pending'; withdrawn?: boolean; authorId?: number; title?: string } = {}): Promise<TestComic> =>
  createComic({ name: `fav${++comicCount}`, ...spec });

let illustrationCount = 0;
async function newIllustration(userId: number, status: 'pending' | 'approved' | 'rejected' = 'approved', withdrawn = false): Promise<number> {
  const { rows } = await (await db()).query<{ id: number }>(
    `INSERT INTO illustrations (user_id, title, image_key, width, height, status, rejection_reason, published_at, deleted_at)
     VALUES ($1, $2, $3, 600, 900, $4::text, CASE WHEN $4::text = 'rejected' THEN 'Motivo' END,
             CASE WHEN $4::text = 'approved' THEN now() END, CASE WHEN $5::boolean THEN now() END)
     RETURNING id`,
    [userId, `Favorita ${RUN} ${++illustrationCount}`, newImageKey('png'), status, withdrawn],
  );
  return rows[0]!.id;
}

async function accountAuthor(userId: number): Promise<string> {
  const { withTransaction } = await import('../../db/pool.js');
  const { ensureAccountAuthor } = await import('../../modules/authors/authors.repository.js');
  return withTransaction((client) => ensureAccountAuthor(client, userId));
}

async function creditAuthor(credit: string): Promise<string> {
  const { withTransaction } = await import('../../db/pool.js');
  const { ensureCreditAuthor } = await import('../../modules/authors/authors.repository.js');
  return withTransaction((client) => ensureCreditAuthor(client, credit));
}

const setComic = async (id: number, change: 'withdraw' | 'pending' | 'restore') => {
  const sql = { withdraw: 'deleted_at = now()', pending: "status = 'pending', deleted_at = NULL", restore: "status = 'approved', deleted_at = NULL" }[change];
  await (await db()).query(`UPDATE comics SET ${sql} WHERE id = $1`, [id]);
};
const withdrawIllustration = async (id: number) => {
  await (await db()).query('UPDATE illustrations SET deleted_at = now() WHERE id = $1', [id]);
};

// Un objetivo público de cada tipo: de una cuenta de autor con una obra y una ilustración.
let owner: TestUser;
let ownerSlug: string;
before(async () => {
  owner = await createUser('author');
  ownerSlug = await accountAuthor(owner.id);
  await newComic({ authorId: owner.id });
});
async function targets(): Promise<string[]> {
  return [comicPath((await newComic()).slug), illustrationPath(await newIllustration(owner.id)), authorPath(await freshAuthor())];
}
// Ficha de crédito nueva con una obra pública.
let credits = 0;
async function freshAuthor(kindName = 'Crédito'): Promise<string> {
  const credit = `${kindName} favorito ${RUN} ${++credits}`;
  const comic = await newComic();
  await (await db()).query('UPDATE comics SET author_credit = $2 WHERE id = $1', [comic.id, credit]);
  return creditAuthor(credit);
}

test('RN-06: dar y quitar el corazón a una obra, una ilustración y un autor es idempotente y devuelve el número y el propio', async () => {
  const reader = await createUser('reader');
  for (const path of await targets()) {
    for (const [send, expected] of [
      [put, { favorites: 1, favorited: true }],
      [put, { favorites: 1, favorited: true }],
      [del, { favorites: 0, favorited: false }],
      [del, { favorites: 0, favorited: false }],
    ] as const) {
      // deepEqual del cuerpo entero: nada más que el número y lo propio (nunca quién).
      assert.deepEqual(await json<State>(await send(path, reader)), expected, path);
    }
  }
});

test('RN-06: el número cuenta todas las cuentas y `favorited` es el de quien consulta (también el autor, el dueño, el premium y el admin)', async () => {
  const users: TestUser[] = [];
  for (const kind of ['reader', 'premium', 'author', 'admin'] as const) users.push(await createUser(kind));
  users.push(owner);
  const outsider = await createUser('reader');
  for (const path of [comicPath((await newComic({ authorId: owner.id })).slug), illustrationPath(await newIllustration(owner.id)), authorPath(ownerSlug)]) {
    for (const [index, user] of users.entries()) assert.deepEqual(await json<State>(await put(path, user)), { favorites: index + 1, favorited: true }, path);
    assert.deepEqual(await json<State>(await del(path, users[0]!)), { favorites: 4, favorited: false });
    assert.deepEqual(await json<State>(await del(path, outsider)), { favorites: 4, favorited: false });
    if (path.startsWith('/api/illustrations')) continue;
    for (const [user, favorited] of [[users[1]!, true], [users[0]!, false], [outsider, false], [null, false]] as const) {
      const res = await get(`${path}/favorite`, user);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await json<State>(res), { favorites: 4, favorited });
    }
  }
});

test('RN-06: el corazón de un suspendido sigue contando', async () => {
  const reader = await createUser('reader');
  const path = comicPath((await newComic()).slug);
  await json(await put(path, reader));
  await (await db()).query("UPDATE users SET status = 'suspended' WHERE id = $1", [reader.id]);
  assert.deepEqual(await json<State>(await get(`${path}/favorite`)), { favorites: 1, favorited: false });
});

test('RN-06: a la vez, el mismo usuario cuenta una vez, ocho usuarios cuentan ocho y dar y quitar mezclados nunca fallan', async () => {
  const reader = await createUser('reader');
  const crowd: TestUser[] = [];
  for (let i = 0; i < 8; i++) crowd.push(await createUser('reader'));
  for (const path of await targets()) {
    const same = await Promise.all(Array.from({ length: 6 }, () => put(path, reader)));
    for (const res of same) assert.deepEqual(await json<State>(res), { favorites: 1, favorited: true });
    const many = await Promise.all(crowd.map((user) => put(path, user)));
    for (const res of many) assert.equal((await json<State>(res)).favorited, true);
    assert.equal((await json<State>(await put(path, reader))).favorites, 9, path);
    const mixed = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? put : del)(path, reader)));
    for (const res of mixed) assert.equal(res.status, 200);
    assert.equal((await json<State>(await del(path, reader))).favorites, 8);
  }
});

test('Seguridad: sin sesión o con la cuenta suspendida, dar o quitar el corazón y las listas propias dan 401', async () => {
  const suspended = await createUser('reader');
  await (await db()).query("UPDATE users SET status = 'suspended' WHERE id = $1", [suspended.id]);
  const paths = await targets();
  for (const user of [null, suspended]) {
    for (const path of paths) {
      assert.equal(await codeOf(await put(path, user)), '401 UNAUTHENTICATED');
      assert.equal(await codeOf(await del(path, user)), '401 UNAUTHENTICATED');
    }
    for (const list of ['comics', 'illustrations', 'authors']) assert.equal(await codeOf(await get(`/api/me/favorites/${list}`, user)), '401 UNAUTHENTICATED');
  }
});

test('Seguridad: dar o quitar el corazón sin un Origin permitido da 403 CSRF y no cambia nada', async () => {
  const reader = await createUser('reader');
  for (const path of await targets()) {
    for (const method of ['PUT', 'DELETE']) {
      for (const headers of [{ Cookie: reader.cookie }, { Cookie: reader.cookie, Origin: 'https://malo.example' }]) {
        const res = await fetch(`${srv.baseUrl}${path}/favorite`, { method, headers: headers as Record<string, string> });
        assert.equal(await codeOf(res), '403 CSRF');
      }
    }
    assert.equal((await json<State>(await put(path, reader))).favorites, 1);
  }
});

test('RN-06: lo que no existe o no es público da 404 y lo retirado 410, al dar, al quitar (sin corazón) y al consultar', async () => {
  const reader = await createUser('reader');
  const cases: [string, string][] = [
    [comicPath(`no-existe-${RUN}`), '404 NOT_FOUND'],
    [comicPath('No_Válido'), '404 NOT_FOUND'],
    [comicPath('%00'), '404 NOT_FOUND'],
    [comicPath((await newComic({ status: 'pending' })).slug), '404 NOT_FOUND'],
    [comicPath((await newComic({ withdrawn: true })).slug), '410 GONE'],
    [illustrationPath(2_147_483_647), '404 NOT_FOUND'],
    [illustrationPath(99_999_999_999), '404 NOT_FOUND'],
    [illustrationPath('abc'), '404 NOT_FOUND'],
    [illustrationPath(await newIllustration(owner.id, 'pending')), '404 NOT_FOUND'],
    [illustrationPath(await newIllustration(owner.id, 'rejected')), '404 NOT_FOUND'],
    [illustrationPath(await newIllustration(owner.id, 'approved', true)), '410 GONE'],
    [illustrationPath(await newIllustration(owner.id, 'pending', true)), '404 NOT_FOUND'],
    [authorPath(`no-existe-${RUN}`), '404 NOT_FOUND'],
    [authorPath('No_Válido'), '404 NOT_FOUND'],
    [authorPath(await accountAuthor((await createUser('author')).id)), '404 NOT_FOUND'], // ficha sin nada público
  ];
  for (const [path, expected] of cases) {
    assert.equal(await codeOf(await put(path, reader)), expected, `PUT ${path}`);
    assert.equal(await codeOf(await del(path, reader)), expected, `DELETE ${path}`);
    if (!path.startsWith('/api/illustrations')) assert.equal(await codeOf(await get(`${path}/favorite`, reader)), expected, `GET ${path}`);
  }
  // Ni el dueño da corazón a su obra pendiente.
  const own = await newComic({ authorId: owner.id, status: 'pending' });
  assert.equal(await codeOf(await put(comicPath(own.slug), owner)), '404 NOT_FOUND');
});

test('RN-06: un corazón ya puesto se puede quitar aunque el objetivo deje de ser público; después, el error de siempre', async () => {
  const reader = await createUser('reader');
  const comic = await newComic();
  const illustration = await newIllustration(owner.id);
  const author = await createUser('author');
  const authorSlug = await accountAuthor(author.id);
  const only = await newComic({ authorId: author.id });
  for (const path of [comicPath(comic.slug), illustrationPath(illustration), authorPath(authorSlug)]) await json(await put(path, reader));

  await setComic(comic.id, 'withdraw');
  await withdrawIllustration(illustration);
  await setComic(only.id, 'withdraw'); // la ficha se queda sin nada público
  for (const [path, expected] of [[comicPath(comic.slug), '410 GONE'], [illustrationPath(illustration), '410 GONE'], [authorPath(authorSlug), '404 NOT_FOUND']] as const) {
    assert.equal(await codeOf(await put(path, reader)), expected);
    assert.deepEqual(await json<State>(await del(path, reader)), { favorites: 0, favorited: false });
    assert.equal(await codeOf(await del(path, reader)), expected);
  }
});

test('RN-22: el tablero y la ficha de autor dan el número de corazones de cada ilustración y el propio, sin caché', async () => {
  const [artist, fan, other] = [await createUser('author'), await createUser('reader'), await createUser('reader')];
  const slug = await accountAuthor(artist.id);
  const [plain, loved] = [await newIllustration(artist.id), await newIllustration(artist.id)];
  const tag = `fav${RUN}`;
  await (await db()).query('INSERT INTO illustration_tags (illustration_id, tag) SELECT unnest($1::int[]), $2', [[plain, loved], tag]);
  await json(await put(illustrationPath(loved), fan));
  await json(await put(illustrationPath(loved), other));
  await json(await put(illustrationPath(plain), other));
  await json(await del(illustrationPath(plain), other));

  for (const path of [`/api/illustrations?tag=${tag}`, authorPath(slug), `${authorPath(slug)}/illustrations`]) {
    for (const [user, favorited] of [[fan, true], [other, true], [artist, false], [null, false]] as const) {
      const res = await get(path, user);
      assert.equal(res.headers.get('cache-control'), 'no-store', path);
      const { illustrations } = await json<{ illustrations: Illustration[] }>(res);
      assert.deepEqual(
        illustrations.map(({ id, favorites, favorited: mine }) => [id, favorites, mine]).sort((a, b) => Number(a[0]) - Number(b[0])),
        [[plain, 0, false], [loved, 2, favorited]],
        path,
      );
    }
  }
});

test('RN-22: «Mis ilustraciones» y la lista del admin no llevan corazones', async () => {
  const artist = await createUser('author');
  await newIllustration(artist.id);
  const { illustrations } = await json<{ illustrations: object[] }>(await get('/api/me/illustrations', artist));
  const admin = await createUser('admin');
  const { illustrations: reviewed } = await json<{ illustrations: object[] }>(await get('/api/admin/illustrations?status=approved', admin));
  for (const item of [...illustrations, ...reviewed]) assert.ok(!('favorites' in item) && !('favorited' in item));
  assert.ok(illustrations.length > 0 && reviewed.length > 0);
});

test('RN-06: las listas propias van del corazón más reciente al más antiguo, con su forma exacta y sin caché; repetir el corazón no mueve nada', async () => {
  const [reader, artist, other] = [await createUser('reader'), await createUser('author'), await createUser('reader')];
  const comics = [await newComic({ title: 'Primera' }), await newComic(), await newComic({ authorId: artist.id })];
  const drawings = [await newIllustration(artist.id), await newIllustration(owner.id)];
  const artistSlug = await accountAuthor(artist.id);
  await newIllustration(artist.id, 'pending');
  const credit = await freshAuthor('Editorial');
  // En un orden distinto al de creación, y el primero repetido al final.
  for (const slug of [comics[2]!.slug, comics[0]!.slug, comics[1]!.slug, comics[2]!.slug]) await json(await put(comicPath(slug), reader));
  for (const id of [drawings[1]!, drawings[0]!]) await json(await put(illustrationPath(id), reader));
  for (const slug of [credit, artistSlug]) await json(await put(authorPath(slug), reader));
  await json(await put(illustrationPath(drawings[0]!), other));

  const comicRes = await get('/api/me/favorites/comics', reader);
  assert.equal(comicRes.headers.get('cache-control'), 'no-store');
  const comicPage = await json<{ comics: Record<string, unknown>[] } & Paged>(comicRes);
  assert.deepEqual(Object.keys(comicPage).sort(), ['comics', 'page', 'pageSize', 'total']);
  assert.deepEqual(comicPage.comics.map((card) => card['slug']), [comics[1]!.slug, comics[0]!.slug, comics[2]!.slug]);
  assert.deepEqual([comicPage.page, comicPage.pageSize, comicPage.total], [1, 24, 3]);
  // ComicCardDto, igual que en el catálogo.
  const card = comicPage.comics[2]!;
  assert.deepEqual(Object.keys(card).sort(), ['authorCredit', 'authorSlug', 'coverUrl', 'slug', 'tags', 'title']);
  assert.equal(card['authorSlug'], artistSlug);

  const drawingRes = await get('/api/me/favorites/illustrations', reader);
  assert.equal(drawingRes.headers.get('cache-control'), 'no-store');
  const drawingPage = await json<{ illustrations: Illustration[] } & Paged>(drawingRes);
  assert.deepEqual(Object.keys(drawingPage).sort(), ['illustrations', 'page', 'pageSize', 'total']);
  assert.deepEqual(
    drawingPage.illustrations.map((item) => [item.id, item.favorites, item.favorited]),
    [[drawings[0], 2, true], [drawings[1], 1, true]],
  );
  assert.deepEqual(
    Object.keys(drawingPage.illustrations[0]!).sort(),
    ['author', 'description', 'favorited', 'favorites', 'height', 'id', 'publishedAt', 'tags', 'title', 'url', 'width'],
  );
  assert.equal(drawingPage.total, 2);

  const authorRes = await get('/api/me/favorites/authors', reader);
  assert.equal(authorRes.headers.get('cache-control'), 'no-store');
  const authorPage = await json<{ authors: FavoriteAuthor[] } & Paged>(authorRes);
  assert.deepEqual(authorPage, {
    authors: [
      { slug: artistSlug, name: `author ${RUN}`, kind: 'person', comicsTotal: 1, illustrationsTotal: 1 },
      { slug: credit, name: `Editorial favorito ${RUN} ${credits}`, kind: 'person', comicsTotal: 1, illustrationsTotal: 0 },
    ],
    page: 1,
    pageSize: 24,
    total: 2,
  });

  // Son las propias: las de otra cuenta no se mezclan.
  assert.equal((await json<Paged>(await get('/api/me/favorites/comics', other))).total, 0);
  // Quitar el corazón saca de la lista; volver a darlo lo pone el primero.
  await json(await del(comicPath(comics[2]!.slug), reader));
  assert.equal((await json<Paged>(await get('/api/me/favorites/comics', reader))).total, 2);
  await json(await put(comicPath(comics[2]!.slug), reader));
  const again = await json<{ comics: { slug: string }[] }>(await get('/api/me/favorites/comics', reader));
  assert.equal(again.comics[0]!.slug, comics[2]!.slug);
});

test('RN-06: lo retirado, lo pendiente y las fichas sin nada público no salen ni cuentan en las listas propias', async () => {
  const [reader, artist] = [await createUser('reader'), await createUser('author')];
  const [kept, withdrawn, pending] = [await newComic(), await newComic(), await newComic()];
  const [keptDrawing, withdrawnDrawing] = [await newIllustration(owner.id), await newIllustration(owner.id)];
  const artistSlug = await accountAuthor(artist.id);
  const only = await newComic({ authorId: artist.id });
  for (const comic of [kept, withdrawn, pending]) await json(await put(comicPath(comic.slug), reader));
  for (const id of [keptDrawing, withdrawnDrawing]) await json(await put(illustrationPath(id), reader));
  for (const slug of [ownerSlug, artistSlug]) await json(await put(authorPath(slug), reader));

  await setComic(withdrawn.id, 'withdraw');
  await setComic(pending.id, 'pending');
  await withdrawIllustration(withdrawnDrawing);
  await setComic(only.id, 'withdraw');

  const comics = await json<{ comics: { slug: string }[] } & Paged>(await get('/api/me/favorites/comics', reader));
  assert.deepEqual([comics.comics.map((card) => card.slug), comics.total], [[kept.slug], 1]);
  const drawings = await json<{ illustrations: Illustration[] } & Paged>(await get('/api/me/favorites/illustrations', reader));
  assert.deepEqual([drawings.illustrations.map((item) => item.id), drawings.total], [[keptDrawing], 1]);
  const authors = await json<{ authors: FavoriteAuthor[] } & Paged>(await get('/api/me/favorites/authors', reader));
  assert.deepEqual([authors.authors.map((item) => item.slug), authors.total], [[ownerSlug], 1]);

  await setComic(only.id, 'restore'); // vuelve a ser pública: el corazón seguía ahí
  assert.equal((await json<Paged>(await get('/api/me/favorites/authors', reader))).total, 2);
});

test('RN-06: las listas propias van de 24 en 24, con el total; página no válida 400 y página de más, vacía', async () => {
  const reader = await createUser('reader');
  const pool = await db();
  const { rows } = await pool.query<{ id: number; slug: string }>(
    `INSERT INTO comics (slug, title, synopsis, author_credit, license, status)
     SELECT 'fp${RUN}-' || n, 'Obra', 'Sinopsis', 'Página ${RUN} ' || n, 'CC BY 4.0', 'approved' FROM generate_series(1, 25) n RETURNING id, slug`,
  );
  await pool.query(
    `INSERT INTO authors (slug, credit_name, credit_key) SELECT 'fp${RUN}-' || n, 'Página ${RUN} ' || n, author_credit_key('Página ${RUN} ' || n) FROM generate_series(1, 25) n`,
  );
  await pool.query(`INSERT INTO favorite_comics (user_id, comic_id) SELECT $1, id FROM unnest($2::int[]) id`, [reader.id, rows.map((row) => row.id)]);
  await pool.query(`INSERT INTO favorite_authors (user_id, author_id) SELECT $1, id FROM authors WHERE slug LIKE $2`, [reader.id, `fp${RUN}-%`]);
  const drawings: number[] = [];
  for (let i = 0; i < 25; i++) drawings.push(await newIllustration(owner.id));
  await pool.query(`INSERT INTO favorite_illustrations (user_id, illustration_id) SELECT $1, id FROM unnest($2::int[]) id`, [reader.id, drawings]);

  for (const list of ['comics', 'authors', 'illustrations'] as const) {
    const path = `/api/me/favorites/${list}`;
    const key = list === 'illustrations' ? 'id' : 'slug';
    type Page = Paged & Record<string, Record<string, unknown>[]>;
    const [first, second, third] = [await json<Page>(await get(path, reader)), await json<Page>(await get(`${path}?page=2`, reader)), await json<Page>(await get(`${path}?page=3`, reader))];
    assert.deepEqual([first[list]!.length, second[list]!.length, third[list]!.length], [24, 1, 0], list);
    for (const [index, page] of [first, second, third].entries()) assert.deepEqual([page.page, page.pageSize, page.total], [index + 1, 24, 25]);
    // Con la misma fecha, el orden es estable: sin repetidos entre páginas.
    assert.equal(new Set([...first[list]!, ...second[list]!].map((item) => item[key])).size, 25, list);
    for (const page of ['0', '-1', 'x', '1.5']) assert.equal(await codeOf(await get(`${path}?page=${page}`, reader)), '400 VALIDATION_ERROR');
  }
});

// Consultas a la BD de una petición (la app corre en este mismo proceso).
async function countQueries(run: () => Promise<Response>): Promise<number> {
  const pool = await db();
  const original = pool.query;
  let count = 0;
  pool.query = ((...args: unknown[]) => {
    count++;
    return Reflect.apply(original, pool, args) as unknown;
  }) as typeof pool.query;
  try {
    assert.equal((await run()).status, 200);
  } finally {
    pool.query = original;
  }
  return count;
}

test('RN-22: los corazones no añaden consultas por cada elemento (sin N+1)', async () => {
  const [one, many, artist] = [await createUser('reader'), await createUser('reader'), await createUser('author')];
  const slug = await accountAuthor(artist.id);
  const measure = async (path: string, user: TestUser) => countQueries(() => get(path, user));
  const paths: string[] = ['comics', 'illustrations', 'authors'].map((list) => `/api/me/favorites/${list}`);
  for (let i = 0; i < 4; i++) {
    for (const path of await targets()) {
      await json(await put(path, many));
      if (i === 0) await json(await put(path, one));
    }
  }
  for (const path of paths) assert.equal(await measure(path, many), await measure(path, one), path);
  await newIllustration(artist.id);
  const before = await measure(authorPath(slug), many);
  for (let i = 0; i < 4; i++) await newIllustration(artist.id);
  assert.equal(await measure(authorPath(slug), many), before);
});

test('Seguridad: dar y quitar corazones no escribe en la auditoría y ninguna respuesta dice de quién son', async () => {
  const fan = await createUser('reader');
  const secret = `Nombre secreto ${RUN}`.slice(0, 30);
  await (await db()).query('UPDATE users SET display_name = $2 WHERE id = $1', [fan.id, secret]);
  const artist = await createUser('author');
  const slug = await accountAuthor(artist.id);
  const comic = await newComic({ authorId: artist.id });
  const drawing = await newIllustration(artist.id);
  for (const path of [comicPath(comic.slug), illustrationPath(drawing), authorPath(slug)]) {
    for (const send of [put, del, put]) {
      const res = await send(path, fan);
      assert.equal(res.status, 200, await res.clone().text());
      const { rows } = await (await db()).query('SELECT 1 FROM audit_log WHERE request_id = $1', [res.headers.get('x-request-id')]);
      assert.equal(rows.length, 0);
    }
  }
  const viewer = await createUser('reader');
  const drawings = `/api/illustrations?page=1`;
  for (const path of [`${comicPath(comic.slug)}/favorite`, `${authorPath(slug)}/favorite`, comicPath(comic.slug), authorPath(slug), `${authorPath(slug)}/illustrations`, drawings]) {
    for (const user of [viewer, artist, null]) {
      const text = await (await get(path, user)).text();
      assert.ok(!text.includes(secret) && !/user_?id/i.test(text), path);
    }
  }
  for (const path of [`${illustrationPath(drawing)}/favorites`, `${comicPath(comic.slug)}/favorites`, `${authorPath(slug)}/favorites`]) {
    assert.equal((await get(path, viewer)).status, 404, path);
  }
});
