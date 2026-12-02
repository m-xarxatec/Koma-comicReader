import type { Queryable } from '../../db/pool.js';
import type { ReportReason, ReportStatus, ReportTargetType } from './reports.schema.js';

// Único lugar con SQL de los reportes (parametrizado).

export interface ReportTarget {
  id: number;
  ownerId: number | null;
}

// Objetivo público y visible: comentario sin ocultar ni borrar; obra aprobada y no retirada; ilustración aprobada y no
// retirada. null = no existe para quien reporta (404).
export async function findCommentTarget(db: Queryable, id: number): Promise<ReportTarget | null> {
  const { rows } = await db.query<{ id: number; owner_id: number }>(
    'SELECT id, user_id AS owner_id FROM comments WHERE id = $1 AND hidden_at IS NULL AND deleted_at IS NULL',
    [id],
  );
  return rows[0] ? { id: rows[0].id, ownerId: rows[0].owner_id } : null;
}

export async function findComicTarget(db: Queryable, slug: string): Promise<ReportTarget | null> {
  const { rows } = await db.query<{ id: number; owner_id: number | null }>(
    "SELECT id, author_id AS owner_id FROM comics WHERE slug = $1 AND status = 'approved' AND deleted_at IS NULL",
    [slug],
  );
  return rows[0] ? { id: rows[0].id, ownerId: rows[0].owner_id } : null;
}

export async function findIllustrationTarget(db: Queryable, id: number): Promise<ReportTarget | null> {
  const { rows } = await db.query<{ id: number; owner_id: number }>(
    "SELECT id, user_id AS owner_id FROM illustrations WHERE id = $1 AND status = 'approved' AND deleted_at IS NULL",
    [id],
  );
  return rows[0] ? { id: rows[0].id, ownerId: rows[0].owner_id } : null;
}

// null = ya había un reporte de esta cuenta para el objetivo (índice único).
export async function insert(
  db: Queryable,
  report: { targetType: ReportTargetType; targetId: number; reporterId: number; reason: ReportReason; details: string | null },
): Promise<{ id: number; status: ReportStatus } | null> {
  const { rows } = await db.query<{ id: number; status: ReportStatus }>(
    `INSERT INTO reports (target_type, target_id, reporter_id, reason, details) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT ON CONSTRAINT reports_one_per_target DO NOTHING
     RETURNING id, status`,
    [report.targetType, report.targetId, report.reporterId, report.reason, report.details],
  );
  return rows[0] ?? null;
}

export interface AdminReportRow {
  id: number;
  targetType: ReportTargetType;
  targetId: number;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  createdAt: Date;
  resolvedAt: Date | null;
  reporterId: number;
  reporterName: string;
  // Del objetivo (NULL si ya no existe)
  title: string | null; // obra o ilustración; en un comentario, el título de su obra
  body: string | null; // texto del comentario o descripción de la ilustración
  comicSlug: string | null;
  chapterNumber: number | null;
  panelPosition: number | null;
  hidden: boolean; // comentario oculto o borrado, obra o ilustración retirada
}

interface Raw {
  id: number;
  target_type: ReportTargetType;
  target_id: number;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  created_at: Date;
  resolved_at: Date | null;
  reporter_id: number;
  reporter_name: string;
  title: string | null;
  body: string | null;
  comic_slug: string | null;
  chapter_number: number | null;
  panel_position: number | null;
  hidden: boolean;
  total: string;
}

export async function listForAdmin(
  db: Queryable,
  filter: { type: ReportTargetType | null; status: ReportStatus; limit: number; offset: number },
): Promise<{ total: number; reports: AdminReportRow[] }> {
  const { rows } = await db.query<Raw>(
    `SELECT r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.created_at, r.resolved_at,
            r.reporter_id, u.display_name AS reporter_name,
            COALESCE(cc.title, co.title, il.title) AS title,
            COALESCE(cm.body, il.description) AS body,
            COALESCE(cc.slug, co.slug) AS comic_slug,
            ch.number AS chapter_number, p.position AS panel_position,
            CASE r.target_type
              WHEN 'comment' THEN cm.id IS NULL OR cm.hidden_at IS NOT NULL OR cm.deleted_at IS NOT NULL
              WHEN 'comic' THEN co.id IS NULL OR co.deleted_at IS NOT NULL
              ELSE il.id IS NULL OR il.deleted_at IS NOT NULL
            END AS hidden,
            count(*) OVER () AS total
       FROM reports r
       JOIN users u ON u.id = r.reporter_id
       LEFT JOIN comments cm ON r.target_type = 'comment' AND cm.id = r.target_id
       LEFT JOIN panels p ON p.id = cm.panel_id
       LEFT JOIN chapters ch ON ch.id = p.chapter_id
       LEFT JOIN comics cc ON cc.id = ch.comic_id
       LEFT JOIN comics co ON r.target_type = 'comic' AND co.id = r.target_id
       LEFT JOIN illustrations il ON r.target_type = 'illustration' AND il.id = r.target_id
      WHERE ($1::text IS NULL OR r.target_type = $1) AND r.status = $2
      ORDER BY r.created_at DESC, r.id DESC
      LIMIT $3 OFFSET $4`,
    [filter.type, filter.status, filter.limit, filter.offset],
  );
  return {
    total: rows[0] ? Number(rows[0].total) : 0,
    reports: rows.map((row) => ({
      id: row.id,
      targetType: row.target_type,
      targetId: row.target_id,
      reason: row.reason,
      details: row.details,
      status: row.status,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
      reporterId: row.reporter_id,
      reporterName: row.reporter_name,
      title: row.title,
      body: row.body,
      comicSlug: row.comic_slug,
      chapterNumber: row.chapter_number,
      panelPosition: row.panel_position,
      hidden: row.hidden,
    })),
  };
}

// Pendientes de cada tipo (contador de cada pestaña de /admin).
export async function countPending(db: Queryable): Promise<Record<ReportTargetType, number>> {
  const { rows } = await db.query<{ target_type: ReportTargetType; total: string }>(
    "SELECT target_type, count(*) AS total FROM reports WHERE status = 'pending' GROUP BY target_type",
  );
  const counts: Record<ReportTargetType, number> = { comment: 0, comic: 0, illustration: 0 };
  for (const row of rows) counts[row.target_type] = Number(row.total);
  return counts;
}

export async function findStatusForUpdate(db: Queryable, id: number): Promise<ReportStatus | null> {
  const { rows } = await db.query<{ status: ReportStatus }>('SELECT status FROM reports WHERE id = $1 FOR UPDATE', [id]);
  return rows[0]?.status ?? null;
}

export async function close(db: Queryable, id: number, status: 'resolved' | 'dismissed', adminId: number): Promise<Date> {
  const { rows } = await db.query<{ resolved_at: Date }>(
    'UPDATE reports SET status = $2, resolved_by = $3, resolved_at = now() WHERE id = $1 RETURNING resolved_at',
    [id, status, adminId],
  );
  return rows[0]!.resolved_at;
}
