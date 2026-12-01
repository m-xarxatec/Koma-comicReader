import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, test } from 'node:test';
import type { PoolClient } from 'pg';
import { pool } from '../../db/pool.js';
import { newImageKey } from '../../utils/image.js';

// Migración 012 (corazones y favoritos, 1-dic) sobre koma_test. Cada test corre en una transacción que se deshace.

after(() => pool.end());

const RUN = randomBytes(3).toString('hex');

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

async function expectCode(client: PoolClient, sql: string, params: unknown[], code: string) {
  await client.query('SAVEPOINT expected_failure');
  await assert.rejects(client.query(sql, params), { code });
  await client.query('ROLLBACK TO SAVEPOINT expected_failure');
}

const TABLES = [
  ['favorite_comics', 'comic_id', 'comics'],
  ['favorite_illustrations', 'illustration_id', 'illustrations'],
  ['favorite_authors', 'author_id', 'authors'],
] as const;

async function seedTargets(client: PoolClient): Promise<{ userId: number; targets: Record<string, number> }> {
  const id = async (sql: string, params: unknown[]) => (await client.query<{ id: number }>(sql, params)).rows[0]!.id;
  const userId = await id(`INSERT INTO users (email, password_hash, display_name) VALUES ($1, 'sin-uso', 'Favoritos') RETURNING id`, [`fav-${RUN}@lectura.test`]);
  return {
    userId,
    targets: {
      comic_id: await id(
        `INSERT INTO comics (slug, title, synopsis, author_credit, license, status) VALUES ($1, 'Obra', 'Sinopsis', 'Crédito', 'CC BY 4.0', 'approved') RETURNING id`,
        [`fav-${RUN}`],
      ),
      illustration_id: await id(`INSERT INTO illustrations (user_id, title, image_key, width, height) VALUES ($1, 'Ilustración', $2, 10, 10) RETURNING id`, [userId, newImageKey('png')]),
      author_id: await id('INSERT INTO authors (slug, user_id) VALUES ($1, $2) RETURNING id', [`fav-${RUN}`, userId]),
    },
  };
}

test('RN-06: cada tabla de favoritos admite una fila por cuenta y objetivo, con su fecha; y exige que existan los dos', async () => {
  await inRolledBackTransaction(async (client) => {
    const { userId, targets } = await seedTargets(client);
    for (const [table, column] of TABLES) {
      const insert = `INSERT INTO ${table} (user_id, ${column}) VALUES ($1, $2) RETURNING created_at`;
      const { rows } = await client.query<{ created_at: Date }>(insert, [userId, targets[column]]);
      assert.ok(rows[0]!.created_at instanceof Date, table);
      await expectCode(client, insert, [userId, targets[column]], '23505');
      await expectCode(client, insert, [2_147_483_647, targets[column]], '23503');
      await expectCode(client, insert, [userId, 2_147_483_647], '23503');
      await expectCode(client, insert, [null, targets[column]], '23502');
      await expectCode(client, insert, [userId, null], '23502');
    }
  });
});

test('RN-06: los favoritos tienen clave primaria (cuenta, objetivo), claves ajenas a su tabla e índice por objetivo', async () => {
  for (const [table, column, target] of TABLES) {
    const { rows: columns } = await pool.query<{ column_name: string }>(
      'SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position',
      [table],
    );
    assert.deepEqual(columns.map((row) => row.column_name), ['user_id', column, 'created_at'], table);
    const { rows: constraints } = await pool.query<{ def: string }>(
      "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = $1::regclass AND contype IN ('p', 'f') ORDER BY def",
      [table],
    );
    assert.deepEqual(
      constraints.map((row) => row.def),
      [`FOREIGN KEY (${column}) REFERENCES ${target}(id)`, 'FOREIGN KEY (user_id) REFERENCES users(id)', `PRIMARY KEY (user_id, ${column})`].sort(),
      table,
    );
    const { rows: indexes } = await pool.query<{ def: string }>('SELECT indexdef AS def FROM pg_indexes WHERE tablename = $1', [table]);
    assert.ok(indexes.some((row) => row.def.includes(`(${column})`)), `${table}: índice por ${column}`);
  }
});
