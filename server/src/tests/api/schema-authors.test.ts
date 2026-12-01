import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, test } from 'node:test';
import type { PoolClient } from 'pg';
import { paths } from '../../config/paths.js';
import { pool } from '../../db/pool.js';
import { authorSlugBase } from '../../modules/authors/authors.rules.js';
import { newImageKey } from '../../utils/image.js';

// Migración 011 (fichas de autor, 1-dic) sobre koma_test: restricciones y relleno. Cada test corre en una
// transacción que se deshace al final; el relleno se vuelve a ejecutar dentro de ella (es idempotente).

after(() => pool.end());

const RUN = randomBytes(3).toString('hex');
const CHECK = '23514';
const UNIQUE = '23505';

async function inRolledBackTransaction(fn: (client: PoolClient) => Promise<void>): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await fn(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

async function expectViolation(client: PoolClient, sql: string, params: unknown[], code: string, constraint: string) {
  await client.query('SAVEPOINT expected_failure');
  await assert.rejects(client.query(sql, params), { code, constraint });
  await client.query('ROLLBACK TO SAVEPOINT expected_failure');
}

let users = 0;
async function insertUser(client: PoolClient, displayName: string): Promise<number> {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO users (email, password_hash, display_name, is_author) VALUES ($1, 'sin-uso', $2, true) RETURNING id`,
    [`autores-${RUN}-${++users}@lectura.test`, displayName],
  );
  return rows[0]!.id;
}

let comics = 0;
async function insertComic(client: PoolClient, spec: { authorId?: number; credit: string; status?: string; createdAt?: string }): Promise<void> {
  await client.query(
    `INSERT INTO comics (slug, title, synopsis, author_id, authorship_declared, author_credit, license, status, created_at)
     VALUES ($1, 'Obra', 'Sinopsis', $2::int, $2::int IS NOT NULL, $3, 'CC BY 4.0', $4, COALESCE($5::timestamptz, now()))`,
    [`a${RUN}-${++comics}`, spec.authorId ?? null, spec.credit, spec.status ?? 'approved', spec.createdAt ?? null],
  );
}

async function insertIllustration(client: PoolClient, userId: number, status: 'pending' | 'approved', withdrawn = false): Promise<void> {
  await client.query(
    `INSERT INTO illustrations (user_id, title, image_key, width, height, status, published_at, deleted_at)
     VALUES ($1, 'Ilustración', $2, 10, 10, $3::text, CASE WHEN $3::text = 'approved' THEN now() END, CASE WHEN $4::boolean THEN now() END)`,
    [userId, newImageKey('png'), status, withdrawn],
  );
}

// La parte de relleno de la migración, tal cual (después del marcador).
async function backfillSql(): Promise<string> {
  const sql = await readFile(path.join(paths.migrationsDir, '011_authors.sql'), 'utf8');
  const marker = sql.indexOf('-- @relleno');
  assert.ok(marker > 0, 'la migración separa el relleno con «-- @relleno»');
  return sql.slice(marker);
}

// El relleno recorre también lo que crean otros archivos a la vez: sin fichas nuevas mientras tanto.
async function lockAuthors(client: PoolClient): Promise<void> {
  await client.query('LOCK TABLE authors IN SHARE ROW EXCLUSIVE MODE');
}

const INSERT = 'INSERT INTO authors (slug, kind, user_id, credit_name, credit_key) VALUES ($1, $2, $3, $4, $5)';

test('RN-07: authors exige exactamente una cuenta o un crédito, con su clave normalizada, slug válido y tipo conocido', async () => {
  await inRolledBackTransaction(async (client) => {
    const user = await insertUser(client, 'Esquema');
    await expectViolation(client, INSERT, [`s${RUN}-1`, 'person', user, 'Ana', 'ana'], CHECK, 'authors_one_owner');
    await expectViolation(client, INSERT, [`s${RUN}-2`, 'person', null, null, null], CHECK, 'authors_one_owner');
    await expectViolation(client, INSERT, [`s${RUN}-3`, 'person', null, 'Ana', 'otra'], CHECK, 'authors_credit_key');
    await expectViolation(client, INSERT, [`s${RUN}-4`, 'person', null, null, 'ana'], CHECK, 'authors_credit_pair');
    await expectViolation(client, INSERT, [`S${RUN}-5`, 'person', user, null, null], CHECK, 'authors_slug_check');
    await expectViolation(client, INSERT, [`s${RUN}-6`, 'empresa', null, 'Ana', 'ana'], CHECK, 'authors_kind_check');
    await expectViolation(client, INSERT, [`s${RUN}-7`, 'publisher', user, null, null], CHECK, 'authors_account_person');

    const { rows } = await client.query<{ kind: string; bio: null; created_at: Date; updated_at: Date }>(
      `INSERT INTO authors (slug, user_id) VALUES ($1, $2) RETURNING kind, bio, created_at, updated_at`,
      [`s${RUN}-ok`, user],
    );
    assert.equal(rows[0]!.kind, 'person');
    assert.equal(rows[0]!.bio, null);
    await expectViolation(client, 'INSERT INTO authors (slug, user_id) VALUES ($1, $2)', [`s${RUN}-ok2`, user], UNIQUE, 'authors_user_id_key');
    await expectViolation(client, 'INSERT INTO authors (slug, user_id) VALUES ($1, $2)', [`s${RUN}-ok`, await insertUser(client, 'Otro')], UNIQUE, 'authors_slug_key');

    await client.query(INSERT, [`s${RUN}-c1`, 'publisher', null, `Ana ${RUN}`, `ana ${RUN}`]);
    await expectViolation(client, INSERT, [`s${RUN}-c2`, 'person', null, `ANA  ${RUN}`, `ana ${RUN}`], UNIQUE, 'authors_credit_key_key');

    // updated_at con el trigger común.
    // (now() no cambia dentro de la transacción: se parte de una fecha antigua).
    await client.query(`INSERT INTO authors (slug, credit_name, credit_key, created_at, updated_at) VALUES ($1, $2, $2, '2020-01-01', '2020-01-01')`, [`s${RUN}-t`, `trigger ${RUN}`]);
    const { rows: updated } = await client.query<{ changed: boolean }>(
      `UPDATE authors SET bio = 'Hola' WHERE slug = $1 RETURNING updated_at > created_at AS changed`,
      [`s${RUN}-t`],
    );
    assert.equal(updated[0]!.changed, true);
  });
});

test('RN-07: author_credit_key recorta, colapsa los espacios y pasa a minúsculas', async () => {
  const { rows } = await pool.query<{ key: string }>(`SELECT author_credit_key($1) AS key`, ['  Ánima \t  PÉREZ\n ']);
  assert.equal(rows[0]!.key, 'ánima pérez');
});

test('RN-07: author_credit_key trata los espacios Unicode como String.trim y \\s de JS', async () => {
  // Todo lo que JS considera espacio: entre palabras cuenta como uno y en los extremos se recorta.
  const spaces = Array.from({ length: 0x10000 }, (_, code) => String.fromCharCode(code)).filter((char) => /\s/.test(char));
  assert.ok(spaces.includes('\u00a0') && spaces.includes('\u3000'));
  for (const space of spaces) {
    const { rows } = await pool.query<{ key: string }>('SELECT author_credit_key($1) AS key', [`${space}ANA${space}${space} PÉREZ${space}`]);
    assert.equal(rows[0]!.key, 'ana pérez', `U+${space.charCodeAt(0).toString(16).padStart(4, '0')}`);
  }
});

test('RN-09: el relleno y el alta en JS dan el mismo slug: acentos, ñ, ü, marcas combinantes y nombres no latinos', async () => {
  const credits = [
    'Ñandú Pingüino', 'Álvaro Núñez-Íñigo', 'ÀÈÌÒÙ âêîôû äëïöü', 'Çedilla Ãõ', 'Nguyễn Thị Ánh', 'I\u0307stanbul İzmir', 'Zoe\u0308 Cafe\u0301',
    'A\u0335B a\u20ddb a\u1dc4b a\ufe20b a\ufe0fb a\u0483b', 'Straße Ærø Łódź', '漫画 太郎', 'Комикс Автор', 'かが ガギ', 'علي', 'O’Brien & Cía. 2', '¡¡!!', 'x'.repeat(100),
    `${'a'.repeat(79)} b`, 'K\u212aelvin',
  ];
  await inRolledBackTransaction(async (client) => {
    await lockAuthors(client);
    await client.query(await backfillSql()); // define pg_temp.author_slug_base
    for (const credit of credits) {
      const { rows } = await client.query<{ slug: string }>('SELECT pg_temp.author_slug_base($1) AS slug', [credit]);
      assert.equal(rows[0]!.slug, authorSlugBase(credit), credit);
    }
  });
});

test('RN-07: el relleno crea una ficha por crédito importado y por cuenta con obra o ilustración aprobada alguna vez, sin unirlas por el nombre', async () => {
  await inRolledBackTransaction(async (client) => {
    await lockAuthors(client);
    const name = `Ánima Pérez ${RUN}`;
    const base = `anima-perez-${RUN}`;
    // El crédito importado es el más antiguo: se queda con el slug sin sufijo.
    await insertComic(client, { credit: name, createdAt: '2020-01-01T00:00:00Z' });
    await insertComic(client, { credit: `  ánima   PÉREZ ${RUN} `, createdAt: '2020-01-02T00:00:00Z' });
    await insertComic(client, { credit: 'KOMA Original' });
    await insertComic(client, { credit: 'koma  originals' });
    // Cuenta con el mismo nombre visible que el crédito y una obra aprobada (y con otro crédito en la obra).
    const impostor = await insertUser(client, name);
    await insertComic(client, { authorId: impostor, credit: 'Otro crédito', createdAt: '2021-01-01T00:00:00Z' });
    // Solo con una pendiente: no tiene ficha.
    const pendingOnly = await insertUser(client, `Pendiente ${RUN}`);
    await insertComic(client, { authorId: pendingOnly, credit: 'X', status: 'pending' });
    // Ilustración aprobada y después retirada: sí (aprobada alguna vez); solo pendiente: no.
    const illustrator = await insertUser(client, `Ilustra ${RUN}`);
    await insertIllustration(client, illustrator, 'approved', true);
    const pendingIllustrator = await insertUser(client, `Boceto ${RUN}`);
    await insertIllustration(client, pendingIllustrator, 'pending');

    const sql = await backfillSql();
    await client.query(sql);
    await client.query(sql); // idempotente

    const { rows } = await client.query<{ slug: string; kind: string; user_id: number | null; credit_name: string | null; credit_key: string | null }>(
      `SELECT slug, kind, user_id, credit_name, credit_key FROM authors
       WHERE user_id = ANY($1::int[]) OR credit_key = ANY($2::text[]) ORDER BY id`,
      [[impostor, pendingOnly, illustrator, pendingIllustrator], [`ánima pérez ${RUN}`, 'koma original', 'koma originals']],
    );
    const credit = rows.find((row) => row.credit_key === `ánima pérez ${RUN}`);
    const account = rows.find((row) => row.user_id === impostor);
    assert.deepEqual(credit, { slug: base, kind: 'person', user_id: null, credit_name: name, credit_key: `ánima pérez ${RUN}` });
    assert.deepEqual(account, { slug: `${base}-2`, kind: 'person', user_id: impostor, credit_name: null, credit_key: null });
    assert.equal(rows.filter((row) => row.credit_key === `ánima pérez ${RUN}`).length, 1, 'una ficha por crédito normalizado');
    assert.ok(rows.some((row) => row.user_id === illustrator));
    assert.ok(!rows.some((row) => row.user_id === pendingOnly || row.user_id === pendingIllustrator));
    for (const key of ['koma original', 'koma originals']) {
      assert.equal(rows.find((row) => row.credit_key === key)?.kind, 'publisher', key);
    }
  });
});
