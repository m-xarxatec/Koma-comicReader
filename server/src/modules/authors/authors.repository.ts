import { PUBLISHER_CREDITS } from '../../config/limits.js';
import type { Queryable } from '../../db/pool.js';
import { COMIC_TAGS_JSON, escapeLike, type ComicCardRow, type TagInput } from '../comics/comics.repository.js';
import { nextFreeSlug } from '../comics/comics.rules.js';
import { authorSlugBase } from './authors.rules.js';

// Único lugar con SQL de `authors` (migración 011). snake_case en la BD, camelCase hacia fuera. Una ficha es de una
// cuenta (user_id; el nombre es siempre users.display_name) o de un crédito importado (credit_key =
// author_credit_key(author_credit) de las obras con author_id NULL). Nunca se unen por el nombre.

export type AuthorKind = 'person' | 'publisher';

export interface AuthorLinks {
  website: string | null;
  instagram: string | null;
  x: string | null;
  youtube: string | null;
}

export interface AuthorRow {
  id: number;
  slug: string;
  kind: AuthorKind;
  userId: number | null; // ficha de cuenta
  creditKey: string | null; // ficha de crédito
  name: string; // display_name en vivo (cuenta) o credit_name (crédito)
  suspended: boolean; // la cuenta está suspendida (RN-15); false en las de crédito
  bio: string | null;
  links: AuthorLinks;
}

interface AuthorDbRow {
  id: number;
  slug: string;
  kind: AuthorKind;
  user_id: number | null;
  credit_key: string | null;
  name: string;
  suspended: boolean;
  bio: string | null;
  website: string | null;
  instagram: string | null;
  x: string | null;
  youtube: string | null;
}

const toRow = (row: AuthorDbRow): AuthorRow => ({
  id: row.id,
  slug: row.slug,
  kind: row.kind,
  userId: row.user_id,
  creditKey: row.credit_key,
  name: row.name,
  suspended: row.suspended,
  bio: row.bio,
  links: { website: row.website, instagram: row.instagram, x: row.x, youtube: row.youtube },
});

const SELECT = `SELECT a.id, a.slug, a.kind, a.user_id, a.credit_key, COALESCE(u.display_name, a.credit_name) AS name,
                       COALESCE(u.status = 'suspended', false) AS suspended, a.bio, a.website, a.instagram, a.x, a.youtube
                FROM authors a LEFT JOIN users u ON u.id = a.user_id`;

export async function findBySlug(db: Queryable, slug: string): Promise<AuthorRow | null> {
  const { rows } = await db.query<AuthorDbRow>(`${SELECT} WHERE a.slug = $1`, [slug]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function findByUserId(db: Queryable, userId: number, lock = false): Promise<AuthorRow | null> {
  const { rows } = await db.query<AuthorDbRow>(`${SELECT} WHERE a.user_id = $1${lock ? ' FOR UPDATE OF a' : ''}`, [userId]);
  return rows[0] ? toRow(rows[0]) : null;
}

// Fila bloqueada hasta el final de la transacción (edición del admin).
export async function findByIdForUpdate(db: Queryable, id: number): Promise<AuthorRow | null> {
  const { rows } = await db.query<AuthorDbRow>(`${SELECT} WHERE a.id = $1 FOR UPDATE OF a`, [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

// --- Alta: idempotente y a prueba de concurrencia ---

const ENSURE_ATTEMPTS = 20;

// Slugs de fichas que podrían chocar con `base` o con sus sufijos.
async function findSlugsLike(db: Queryable, base: string): Promise<Set<string>> {
  const { rows } = await db.query<{ slug: string }>('SELECT slug FROM authors WHERE slug = $1 OR slug LIKE $2', [base, `${escapeLike(base)}-%`]);
  return new Set(rows.map((row) => row.slug));
}

// Si ya existe, su slug; si no, la crea con el primer slug libre. ON CONFLICT DO NOTHING (sin destino) cubre la ficha
// que otra transacción acaba de crear y el slug que otra acaba de ocupar: en los dos casos espera a que termine y
// vuelve a mirar. El slug no cambia nunca, aunque cambie el nombre.
async function ensure(db: Queryable, name: string, existing: () => Promise<string | null>, insert: (slug: string) => Promise<string | null>): Promise<string> {
  const base = authorSlugBase(name);
  for (let attempt = 0; attempt < ENSURE_ATTEMPTS; attempt++) {
    const found = await existing();
    if (found) return found;
    const inserted = await insert(nextFreeSlug(base, await findSlugsLike(db, base)));
    if (inserted) return inserted;
  }
  throw new Error(`No se pudo crear la ficha de autor de «${name}»`);
}

// Ficha de una cuenta (al aprobar una obra o una ilustración suya, o al editar su ficha).
export async function ensureAccountAuthor(db: Queryable, userId: number): Promise<string> {
  const { rows } = await db.query<{ display_name: string }>('SELECT display_name FROM users WHERE id = $1', [userId]);
  if (!rows[0]) throw new Error(`La cuenta ${userId} no existe`);
  return ensure(
    db,
    rows[0].display_name,
    async () => (await db.query<{ slug: string }>('SELECT slug FROM authors WHERE user_id = $1', [userId])).rows[0]?.slug ?? null,
    async (slug) =>
      (await db.query<{ slug: string }>('INSERT INTO authors (slug, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING slug', [slug, userId])).rows[0]
        ?.slug ?? null,
  );
}

// Ficha de un crédito importado (al importar). Los de PUBLISHER_CREDITS nacen como editorial.
export async function ensureCreditAuthor(db: Queryable, credit: string): Promise<string> {
  return ensure(
    db,
    credit,
    async () => (await db.query<{ slug: string }>('SELECT slug FROM authors WHERE credit_key = author_credit_key($1)', [credit])).rows[0]?.slug ?? null,
    async (slug) =>
      (
        await db.query<{ slug: string }>(
          `INSERT INTO authors (slug, kind, credit_name, credit_key)
           VALUES ($1, CASE WHEN author_credit_key($2) IN (SELECT author_credit_key(p) FROM unnest($3::text[]) p) THEN 'publisher' ELSE 'person' END,
                   $2, author_credit_key($2))
           ON CONFLICT DO NOTHING RETURNING slug`,
          [slug, credit, PUBLISHER_CREDITS],
        )
      ).rows[0]?.slug ?? null,
  );
}

// La ficha a la que enlaza una obra: la de su cuenta si tiene author_id (aunque author_credit diga otra cosa) o la
// de su crédito si es importada.
export async function ensureComicAuthor(db: Queryable, comicId: number): Promise<string> {
  const { rows } = await db.query<{ author_id: number | null; author_credit: string }>('SELECT author_id, author_credit FROM comics WHERE id = $1', [comicId]);
  const comic = rows[0];
  if (!comic) throw new Error(`La obra ${comicId} no existe`);
  return comic.author_id !== null ? ensureAccountAuthor(db, comic.author_id) : ensureCreditAuthor(db, comic.author_credit);
}

// --- Contenido público de una ficha ---

// Obras de la ficha (fragmentos fijos; el dato va en $1): las de la cuenta o las importadas de ese crédito.
function comicsOf(author: AuthorRow): { where: string; param: number | string } {
  return author.userId !== null
    ? { where: 'c.author_id = $1', param: author.userId }
    : { where: 'c.author_id IS NULL AND author_credit_key(c.author_credit) = $1', param: author.creditKey! };
}
const PUBLIC_COMIC = "c.status = 'approved' AND c.deleted_at IS NULL";

export async function countPublicComics(db: Queryable, author: AuthorRow): Promise<number> {
  const { where, param } = comicsOf(author);
  const { rows } = await db.query<{ total: number }>(`SELECT count(*)::int AS total FROM comics c WHERE ${PUBLIC_COMIC} AND ${where}`, [param]);
  return rows[0]?.total ?? 0;
}

// ¿Tiene algo público? Alguna obra o, si es de una cuenta, alguna ilustración (RN-22).
export async function hasPublicContent(db: Queryable, author: AuthorRow): Promise<boolean> {
  const { where, param } = comicsOf(author);
  const { rows } = await db.query<{ ok: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM comics c WHERE ${PUBLIC_COMIC} AND ${where})
         OR EXISTS (SELECT 1 FROM illustrations i WHERE i.user_id = $2::int AND i.status = 'approved' AND i.deleted_at IS NULL) AS ok`,
    [param, author.userId],
  );
  return rows[0]!.ok;
}

// De la más reciente a la más antigua, como el catálogo. `authorSlug` es siempre el de esta ficha.
export async function listPublicComics(db: Queryable, author: AuthorRow, limit: number, offset: number): Promise<ComicCardRow[]> {
  const { where, param } = comicsOf(author);
  const { rows } = await db.query<{ slug: string; title: string; author_credit: string; cover_key: string | null; tags: TagInput[] }>(
    `SELECT c.slug, c.title, c.author_credit, c.cover_key, ${COMIC_TAGS_JSON} AS tags
     FROM comics c WHERE ${PUBLIC_COMIC} AND ${where}
     ORDER BY c.created_at DESC, c.id DESC
     LIMIT $2 OFFSET $3`,
    [param, limit, offset],
  );
  return rows.map((row) => ({ slug: row.slug, title: row.title, authorCredit: row.author_credit, authorSlug: author.slug, coverKey: row.cover_key, tags: row.tags }));
}

// --- Edición (la propia ficha y el admin) ---

export interface AuthorFieldsUpdate {
  kind?: AuthorKind;
  bio?: string | null;
  website?: string | null;
  instagram?: string | null;
  x?: string | null;
  youtube?: string | null;
}

// Lista blanca: cada campo editable con su columna; los valores van siempre como parámetros.
const EDITABLE_COLUMNS: Readonly<Record<keyof AuthorFieldsUpdate, string>> = {
  kind: 'kind',
  bio: 'bio',
  website: 'website',
  instagram: 'instagram',
  x: 'x',
  youtube: 'youtube',
};

export async function updateFields(db: Queryable, id: number, fields: AuthorFieldsUpdate): Promise<void> {
  const keys = (Object.keys(EDITABLE_COLUMNS) as (keyof AuthorFieldsUpdate)[]).filter((key) => fields[key] !== undefined);
  if (keys.length === 0) return;
  const assignments = keys.map((key, index) => `${EDITABLE_COLUMNS[key]} = $${index + 2}`);
  await db.query(`UPDATE authors SET ${assignments.join(', ')} WHERE id = $1`, [id, ...keys.map((key) => fields[key])]);
}

// Admin: todas las fichas por nombre (y por id, para que la paginación sea estable).
export async function listAll(db: Queryable, limit: number, offset: number): Promise<{ total: number; authors: AuthorRow[] }> {
  const count = await db.query<{ total: number }>('SELECT count(*)::int AS total FROM authors');
  const { rows } = await db.query<AuthorDbRow>(`${SELECT} ORDER BY COALESCE(u.display_name, a.credit_name), a.id LIMIT $1 OFFSET $2`, [limit, offset]);
  return { total: count.rows[0]?.total ?? 0, authors: rows.map(toRow) };
}
