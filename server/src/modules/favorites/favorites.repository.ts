import type { Queryable } from '../../db/pool.js';
import type { AuthorKind } from '../authors/authors.repository.js';
import { COMIC_AUTHOR_SLUG, COMIC_TAGS_JSON, type ComicCardRow, type TagInput } from '../comics/comics.repository.js';

// SQL de `favorite_comics`, `favorite_illustrations` y `favorite_authors` (migración 012). snake_case en la BD, camelCase
// hacia fuera. De aquí solo salen cifras y lo propio: nunca quién ha dado un corazón. Las ilustraciones favoritas las
// lista illustrations.repository (mismo SELECT que el tablero).

export type FavoriteKind = 'comic' | 'illustration' | 'author';

// Lista blanca de identificadores; los datos van siempre como parámetros.
const TABLES: Readonly<Record<FavoriteKind, { table: string; column: string }>> = {
  comic: { table: 'favorite_comics', column: 'comic_id' },
  illustration: { table: 'favorite_illustrations', column: 'illustration_id' },
  author: { table: 'favorite_authors', column: 'author_id' },
};

export interface FavoriteState {
  favorites: number; // todas las cuentas
  favorited: boolean; // la que consulta; false sin sesión
}

export async function findState(db: Queryable, kind: FavoriteKind, targetId: number, userId: number | null): Promise<FavoriteState> {
  const { table, column } = TABLES[kind];
  const { rows } = await db.query<FavoriteState>(
    `SELECT count(*)::int AS favorites, COALESCE(bool_or(user_id = $2::int), false) AS favorited FROM ${table} WHERE ${column} = $1`,
    [targetId, userId],
  );
  return rows[0]!;
}

// Idempotente y a prueba de concurrencia: repetirlo conserva la fecha del primero.
export async function add(db: Queryable, kind: FavoriteKind, targetId: number, userId: number): Promise<void> {
  const { table, column } = TABLES[kind];
  await db.query(`INSERT INTO ${table} (user_id, ${column}) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [userId, targetId]);
}

// ¿Había corazón que quitar?
export async function remove(db: Queryable, kind: FavoriteKind, targetId: number, userId: number): Promise<boolean> {
  const { table, column } = TABLES[kind];
  const { rowCount } = await db.query(`DELETE FROM ${table} WHERE user_id = $1 AND ${column} = $2`, [userId, targetId]);
  return rowCount === 1;
}

// --- Listas propias: solo lo público (RN-06), del corazón más reciente al más antiguo (el id desempata) ---

export async function listComics(db: Queryable, userId: number, limit: number, offset: number): Promise<{ total: number; comics: ComicCardRow[] }> {
  const from = `FROM favorite_comics f JOIN comics c ON c.id = f.comic_id
     WHERE f.user_id = $1 AND c.status = 'approved' AND c.deleted_at IS NULL`;
  const count = await db.query<{ total: number }>(`SELECT count(*)::int AS total ${from}`, [userId]);
  const { rows } = await db.query<{ slug: string; title: string; author_credit: string; author_slug: string | null; cover_key: string | null; tags: TagInput[] }>(
    `SELECT c.slug, c.title, c.author_credit, ${COMIC_AUTHOR_SLUG} AS author_slug, c.cover_key, ${COMIC_TAGS_JSON} AS tags
     ${from}
     ORDER BY f.created_at DESC, c.id DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset],
  );
  return {
    total: count.rows[0]?.total ?? 0,
    comics: rows.map((row) => ({ slug: row.slug, title: row.title, authorCredit: row.author_credit, authorSlug: row.author_slug, coverKey: row.cover_key, tags: row.tags })),
  };
}

export interface FavoriteAuthorRow {
  slug: string;
  name: string; // display_name en vivo (cuenta) o credit_name (crédito)
  kind: AuthorKind;
  comicsTotal: number; // obras públicas
  illustrationsTotal: number; // ilustraciones públicas; 0 en las fichas de crédito
}

// Cada ficha con sus totales públicos, por las mismas reglas que su página (authors.repository: cuenta o crédito).
const AUTHORS = `SELECT a.id, a.slug, a.kind, COALESCE(u.display_name, a.credit_name) AS name, f.created_at,
     CASE WHEN a.user_id IS NOT NULL
       THEN (SELECT count(*)::int FROM comics c WHERE c.author_id = a.user_id AND c.status = 'approved' AND c.deleted_at IS NULL)
       ELSE (SELECT count(*)::int FROM comics c WHERE c.author_id IS NULL AND author_credit_key(c.author_credit) = a.credit_key
               AND c.status = 'approved' AND c.deleted_at IS NULL) END AS comics_total,
     (SELECT count(*)::int FROM illustrations i WHERE i.user_id = a.user_id AND i.status = 'approved' AND i.deleted_at IS NULL) AS illustrations_total
   FROM favorite_authors f JOIN authors a ON a.id = f.author_id LEFT JOIN users u ON u.id = a.user_id
   WHERE f.user_id = $1`;

export async function listAuthors(db: Queryable, userId: number, limit: number, offset: number): Promise<{ total: number; authors: FavoriteAuthorRow[] }> {
  const from = `FROM (${AUTHORS}) t WHERE t.comics_total > 0 OR t.illustrations_total > 0`;
  const count = await db.query<{ total: number }>(`SELECT count(*)::int AS total ${from}`, [userId]);
  const { rows } = await db.query<{ slug: string; name: string; kind: AuthorKind; comics_total: number; illustrations_total: number }>(
    `SELECT t.slug, t.name, t.kind, t.comics_total, t.illustrations_total ${from} ORDER BY t.created_at DESC, t.id DESC LIMIT $2 OFFSET $3`,
    [userId, limit, offset],
  );
  return {
    total: count.rows[0]?.total ?? 0,
    authors: rows.map((row) => ({ slug: row.slug, name: row.name, kind: row.kind, comicsTotal: row.comics_total, illustrationsTotal: row.illustrations_total })),
  };
}
