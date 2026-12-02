import type { Queryable } from '../../db/pool.js';

// Único lugar con SQL de las solicitudes de autor (parametrizado).

export type AuthorRequestStatus = 'pending' | 'approved' | 'rejected';

export interface AuthorRequestRow {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  artistName: string;
  motivation: string;
  portfolioUrl: string | null;
  comicTitle: string;
  synopsis: string;
  genre: { slug: string; name: string };
  sampleKeys: string[];
  status: AuthorRequestStatus;
  rejectionReason: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

interface DbRow {
  id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  artist_name: string;
  motivation: string;
  portfolio_url: string | null;
  comic_title: string;
  synopsis: string;
  genre_slug: string;
  genre_name: string;
  sample_keys: string[];
  status: AuthorRequestStatus;
  rejection_reason: string | null;
  reviewed_at: Date | null;
  created_at: Date;
}

const SELECT = `SELECT r.id, r.user_id, u.display_name AS user_name, u.email AS user_email, r.artist_name, r.motivation,
       r.portfolio_url, r.comic_title, r.synopsis, t.slug AS genre_slug, t.name AS genre_name, r.sample_keys, r.status,
       r.rejection_reason, r.reviewed_at, r.created_at
  FROM author_requests r JOIN users u ON u.id = r.user_id JOIN tags t ON t.id = r.genre_tag_id`;

const toRow = (r: DbRow): AuthorRequestRow => ({
  id: r.id,
  userId: r.user_id,
  userName: r.user_name,
  userEmail: r.user_email,
  artistName: r.artist_name,
  motivation: r.motivation,
  portfolioUrl: r.portfolio_url,
  comicTitle: r.comic_title,
  synopsis: r.synopsis,
  genre: { slug: r.genre_slug, name: r.genre_name },
  sampleKeys: r.sample_keys,
  status: r.status,
  rejectionReason: r.rejection_reason,
  reviewedAt: r.reviewed_at,
  createdAt: r.created_at,
});

export async function findLatestByUser(db: Queryable, userId: number): Promise<AuthorRequestRow | null> {
  const { rows } = await db.query<DbRow>(`${SELECT} WHERE r.user_id = $1 ORDER BY r.created_at DESC, r.id DESC LIMIT 1`, [userId]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function findById(db: Queryable, id: number): Promise<AuthorRequestRow | null> {
  const { rows } = await db.query<DbRow>(`${SELECT} WHERE r.id = $1`, [id]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function findStateForUpdate(db: Queryable, id: number): Promise<{ id: number; userId: number; status: AuthorRequestStatus } | null> {
  const { rows } = await db.query<{ id: number; user_id: number; status: AuthorRequestStatus }>(
    'SELECT id, user_id, status FROM author_requests WHERE id = $1 FOR UPDATE',
    [id],
  );
  return rows[0] ? { id: rows[0].id, userId: rows[0].user_id, status: rows[0].status } : null;
}

export async function hasPending(db: Queryable, userId: number): Promise<boolean> {
  const { rows } = await db.query('SELECT 1 FROM author_requests WHERE user_id = $1 AND status = $2', [userId, 'pending']);
  return rows.length > 0;
}

export async function listPending(db: Queryable, limit: number): Promise<AuthorRequestRow[]> {
  const { rows } = await db.query<DbRow>(`${SELECT} WHERE r.status = 'pending' ORDER BY r.created_at, r.id LIMIT $1`, [limit]);
  return rows.map(toRow);
}

export async function findGenreId(db: Queryable, slug: string): Promise<number | null> {
  const { rows } = await db.query<{ id: number }>(`SELECT id FROM tags WHERE slug = $1 AND type = 'genre'`, [slug]);
  return rows[0]?.id ?? null;
}

export interface NewAuthorRequest {
  userId: number;
  artistName: string;
  motivation: string;
  portfolioUrl: string | null;
  comicTitle: string;
  synopsis: string;
  genreTagId: number;
  sampleKeys: string[];
}

export async function insert(db: Queryable, r: NewAuthorRequest): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO author_requests (user_id, artist_name, motivation, portfolio_url, comic_title, synopsis, genre_tag_id, sample_keys)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [r.userId, r.artistName, r.motivation, r.portfolioUrl, r.comicTitle, r.synopsis, r.genreTagId, r.sampleKeys],
  );
  return rows[0]!.id;
}

export async function review(db: Queryable, id: number, adminId: number, status: 'approved' | 'rejected', reason: string | null): Promise<void> {
  await db.query(
    `UPDATE author_requests SET status = $2, rejection_reason = $3, reviewed_by = $4, reviewed_at = now() WHERE id = $1`,
    [id, status, reason, adminId],
  );
}
