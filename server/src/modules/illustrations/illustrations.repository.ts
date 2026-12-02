import type { Queryable } from '../../db/pool.js';
import { toSlug } from '../comics/comics.rules.js';
import { escapeLike } from '../comics/comics.repository.js';

// Único lugar con SQL de `illustrations` e `illustration_tags` (migración 010). snake_case en la BD, camelCase
// hacia fuera. "Pública" = aprobada y no retirada (RN-22).

export type IllustrationStatus = 'pending' | 'approved' | 'rejected';

export interface IllustrationRow {
  id: number;
  userId: number;
  authorName: string;
  authorSlug: string | null; // ficha de autor de la cuenta; null sin ficha
  title: string;
  description: string | null;
  imageKey: string; // nunca sale del servidor: la URL se firma en el servicio
  width: number;
  height: number;
  status: IllustrationStatus;
  rejectionReason: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  tags: string[]; // en orden alfabético
}

// Con los corazones (1-dic): los de todas las cuentas y el de quien consulta.
export interface PublicIllustrationRow extends IllustrationRow {
  favorites: number;
  favorited: boolean;
}

interface IllustrationDbRow {
  id: number;
  user_id: number;
  author_name: string;
  author_slug: string | null;
  title: string;
  description: string | null;
  image_key: string;
  width: number;
  height: number;
  status: IllustrationStatus;
  rejection_reason: string | null;
  published_at: Date | null;
  created_at: Date;
  tags: string[];
}

const toRow = (row: IllustrationDbRow): IllustrationRow => ({
  id: row.id,
  userId: row.user_id,
  authorName: row.author_name,
  authorSlug: row.author_slug,
  title: row.title,
  description: row.description,
  imageKey: row.image_key,
  width: row.width,
  height: row.height,
  status: row.status,
  rejectionReason: row.rejection_reason,
  publishedAt: row.published_at,
  createdAt: row.created_at,
  tags: row.tags,
});

const SELECT_COLUMNS = `SELECT i.id, i.user_id, u.display_name AS author_name, a.slug AS author_slug, i.title, i.description, i.image_key, i.width, i.height,
                       i.status, i.rejection_reason, i.published_at, i.created_at,
                       COALESCE((SELECT array_agg(t.tag ORDER BY t.tag) FROM illustration_tags t WHERE t.illustration_id = i.id), '{}') AS tags`;
const FROM = 'FROM illustrations i JOIN users u ON u.id = i.user_id LEFT JOIN authors a ON a.user_id = i.user_id';
const SELECT = `${SELECT_COLUMNS} ${FROM}`;
const PUBLIC = "i.status = 'approved' AND i.deleted_at IS NULL";

export interface Page {
  limit: number;
  offset: number;
}

export interface IllustrationList {
  total: number;
  illustrations: IllustrationRow[];
}

async function list(db: Queryable, where: string, params: unknown[], orderBy: string, page: Page): Promise<IllustrationList> {
  const count = await db.query<{ total: number }>(`SELECT count(*)::int AS total FROM illustrations i WHERE ${where}`, params);
  const { rows } = await db.query<IllustrationDbRow>(
    `${SELECT} WHERE ${where} ORDER BY ${orderBy} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page.limit, page.offset],
  );
  return { total: count.rows[0]?.total ?? 0, illustrations: rows.map(toRow) };
}

export interface PublicIllustrationList {
  total: number;
  illustrations: PublicIllustrationRow[];
}

// Solo las públicas que cumplen `where`, con sus corazones en la misma consulta (sin N+1). `viewerId`: quien consulta;
// null sin sesión.
async function listWithFavorites(db: Queryable, where: string, params: unknown[], orderBy: string, viewerId: number | null, page: Page): Promise<PublicIllustrationList> {
  const n = params.length;
  const count = await db.query<{ total: number }>(`SELECT count(*)::int AS total FROM illustrations i WHERE ${PUBLIC} AND ${where}`, params);
  const { rows } = await db.query<IllustrationDbRow & { favorites: number; favorited: boolean }>(
    `${SELECT_COLUMNS},
       (SELECT count(*)::int FROM favorite_illustrations f WHERE f.illustration_id = i.id) AS favorites,
       EXISTS (SELECT 1 FROM favorite_illustrations f WHERE f.illustration_id = i.id AND f.user_id = $${n + 1}::int) AS favorited
     ${FROM} WHERE ${PUBLIC} AND ${where} ORDER BY ${orderBy} LIMIT $${n + 2} OFFSET $${n + 3}`,
    [...params, viewerId, page.limit, page.offset],
  );
  return { total: count.rows[0]?.total ?? 0, illustrations: rows.map((row) => ({ ...toRow(row), favorites: row.favorites, favorited: row.favorited })) };
}

export interface BoardFilter {
  q: string; // '' = sin búsqueda
  tag: string | null;
}

// Tablero público: de la más reciente a la más antigua; `tag` filtra por una sola etiqueta y `q` busca en el título, la
// descripción, el nombre visible del autor y las etiquetas (con la regla del slug: sin acentos ni mayúsculas). La cuenta de quien la
// publicó no se mira: la de un suspendido sigue visible (RN-15).
export function listPublic(db: Queryable, { q, tag }: BoardFilter, viewerId: number | null, page: Page): Promise<PublicIllustrationList> {
  return listWithFavorites(
    db,
    `($1::text IS NULL OR EXISTS (SELECT 1 FROM illustration_tags t WHERE t.illustration_id = i.id AND t.tag = $1::text))
     AND ($2::text = ''
          OR i.title ILIKE '%' || $2::text || '%'
          OR i.description ILIKE '%' || $2::text || '%'
          OR EXISTS (SELECT 1 FROM users su WHERE su.id = i.user_id AND su.display_name ILIKE '%' || $2::text || '%')
          OR ($3::text <> '' AND EXISTS (SELECT 1 FROM illustration_tags t WHERE t.illustration_id = i.id AND t.tag LIKE '%' || $3::text || '%')))`,
    [tag, escapeLike(q), toSlug(q)], // el slug solo lleva a-z, 0-9 y guiones: sin comodines
    'i.published_at DESC, i.id DESC',
    viewerId,
    page,
  );
}

// Las públicas de una cuenta (su ficha de autor), en el orden del tablero.
export function listPublicByUser(db: Queryable, userId: number, viewerId: number | null, page: Page): Promise<PublicIllustrationList> {
  return listWithFavorites(db, 'i.user_id = $1', [userId], 'i.published_at DESC, i.id DESC', viewerId, page);
}

// Las públicas con el corazón de un usuario, del corazón más reciente al más antiguo (1-dic).
export function listFavorites(db: Queryable, userId: number, page: Page): Promise<PublicIllustrationList> {
  return listWithFavorites(
    db,
    'EXISTS (SELECT 1 FROM favorite_illustrations f WHERE f.user_id = $1 AND f.illustration_id = i.id)',
    [userId],
    '(SELECT f.created_at FROM favorite_illustrations f WHERE f.user_id = $1 AND f.illustration_id = i.id) DESC, i.id DESC',
    userId,
    page,
  );
}

// Etiquetas más usadas entre las ilustraciones públicas (a igual uso, por orden alfabético).
export async function listTopTags(db: Queryable, limit: number): Promise<{ tag: string; count: number }[]> {
  const { rows } = await db.query<{ tag: string; count: number }>(
    `SELECT t.tag, count(*)::int AS count
     FROM illustration_tags t JOIN illustrations i ON i.id = t.illustration_id
     WHERE ${PUBLIC}
     GROUP BY t.tag
     ORDER BY count DESC, t.tag
     LIMIT $1`,
    [limit],
  );
  return rows;
}

// «Mis ilustraciones»: las propias en cualquier estado, sin las retiradas, de la más reciente a la más antigua.
export function listOwn(db: Queryable, userId: number, page: Page): Promise<IllustrationList> {
  return list(db, 'i.user_id = $1 AND i.deleted_at IS NULL', [userId], 'i.created_at DESC, i.id DESC', page);
}

// Admin (D9): pendientes de la más antigua a la más reciente (la que más espera, primero); publicadas, de la más
// reciente a la más antigua. Sin las retiradas.
export function listForAdmin(db: Queryable, status: 'pending' | 'approved', page: Page): Promise<IllustrationList> {
  const orderBy = status === 'pending' ? 'i.created_at, i.id' : 'i.published_at DESC, i.id DESC';
  return list(db, 'i.status = $1 AND i.deleted_at IS NULL', [status], orderBy, page);
}

export async function findById(db: Queryable, id: number): Promise<IllustrationRow | null> {
  const { rows } = await db.query<IllustrationDbRow>(`${SELECT} WHERE i.id = $1`, [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

export interface IllustrationState {
  id: number;
  userId: number;
  status: IllustrationStatus;
  deletedAt: Date | null;
}

export async function findState(db: Queryable, id: number, lock = false): Promise<IllustrationState | null> {
  const { rows } = await db.query<{ id: number; user_id: number; status: IllustrationStatus; deleted_at: Date | null }>(
    `SELECT id, user_id, status, deleted_at FROM illustrations WHERE id = $1${lock ? ' FOR UPDATE' : ''}`,
    [id],
  );
  const row = rows[0];
  return row ? { id: row.id, userId: row.user_id, status: row.status, deletedAt: row.deleted_at } : null;
}

// Con su fila bloqueada para decidir y cambiarla en la misma transacción.
export function findStateForUpdate(db: Queryable, id: number): Promise<IllustrationState | null> {
  return findState(db, id, true);
}

// Bloquea la fila del usuario: dos altas a la vez del mismo usuario pasan una detrás de otra y el tope de pendientes
// no se supera (modelo_datos.md, 010).
export async function lockUser(db: Queryable, userId: number): Promise<void> {
  await db.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
}

// Pendientes de revisión de un usuario (sin las retiradas).
export async function countPending(db: Queryable, userId: number): Promise<number> {
  const { rows } = await db.query<{ total: number }>(
    "SELECT count(*)::int AS total FROM illustrations WHERE user_id = $1 AND status = 'pending' AND deleted_at IS NULL",
    [userId],
  );
  return rows[0]?.total ?? 0;
}

export interface NewIllustration {
  userId: number;
  title: string;
  description: string | null;
  imageKey: string;
  width: number;
  height: number;
  tags: readonly string[];
}

// Nace `pending` (valor por defecto de la columna). Devuelve su id.
export async function insert(db: Queryable, input: NewIllustration): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO illustrations (user_id, title, description, image_key, width, height) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [input.userId, input.title, input.description, input.imageKey, input.width, input.height],
  );
  const id = rows[0]!.id;
  if (input.tags.length > 0) {
    await db.query('INSERT INTO illustration_tags (illustration_id, tag) SELECT $1, unnest($2::text[])', [id, input.tags]);
  }
  return id;
}

// Retirada lógica. Devuelve el instante guardado (para la auditoría).
export async function withdraw(db: Queryable, id: number): Promise<Date> {
  const { rows } = await db.query<{ deleted_at: Date }>('UPDATE illustrations SET deleted_at = now() WHERE id = $1 RETURNING deleted_at', [id]);
  return rows[0]!.deleted_at;
}

// Aprobar fija published_at. Devuelve el instante guardado (para la auditoría).
export async function approve(db: Queryable, id: number): Promise<Date> {
  const { rows } = await db.query<{ published_at: Date }>(
    "UPDATE illustrations SET status = 'approved', published_at = now() WHERE id = $1 RETURNING published_at",
    [id],
  );
  return rows[0]!.published_at;
}

export async function reject(db: Queryable, id: number, reason: string): Promise<void> {
  await db.query("UPDATE illustrations SET status = 'rejected', rejection_reason = $2 WHERE id = $1", [id, reason]);
}
