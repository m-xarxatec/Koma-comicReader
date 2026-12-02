import { ADMIN_PAGE_SIZE } from '../../config/limits.js';
import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../utils/app-error.js';
import * as audit from '../audit/audit.service.js';
import type { RequestContext } from '../auth/auth.service.js';
import { canReport } from '../auth/permissions.js';
import type { User } from '../users/users.repository.js';
import * as reportsRepository from './reports.repository.js';
import type { AdminReportsQuery, ReportInput, ReportReason, ReportStatus, ReportTargetType } from './reports.schema.js';

// Reportes de contenido (2-dic; docs/plan_mvp.md, «Reportes de contenido»). Crear un reporte no se audita (como un
// comentario); resolverlo o descartarlo, sí, en la misma transacción.

const EXCERPT_MAX = 200;
const NOT_FOUND: Record<ReportTargetType, string> = {
  comment: 'El comentario no existe',
  comic: 'La obra no existe',
  illustration: 'La ilustración no existe',
};

// Orden: objetivo público (404) → permiso (403: admin o contenido propio) → uno por cuenta y objetivo (409).
export async function createReport(input: ReportInput, user: User): Promise<{ id: number; status: ReportStatus }> {
  const target =
    input.targetType === 'comic'
      ? await reportsRepository.findComicTarget(pool, input.slug)
      : input.targetType === 'comment'
        ? await reportsRepository.findCommentTarget(pool, input.targetId)
        : await reportsRepository.findIllustrationTarget(pool, input.targetId);
  if (!target) throw new AppError(404, 'NOT_FOUND', NOT_FOUND[input.targetType]);
  if (!canReport(user, target)) throw new AppError(403, 'FORBIDDEN', 'No puedes reportar este contenido');
  const report = await reportsRepository.insert(pool, {
    targetType: input.targetType,
    targetId: target.id,
    reporterId: user.id,
    reason: input.reason,
    details: input.details,
  });
  if (!report) throw new AppError(409, 'CONFLICT', 'Ya reportaste este contenido');
  return report;
}

export interface AdminReportDto {
  id: number;
  targetType: ReportTargetType;
  targetId: number;
  reason: ReportReason;
  details: string | null; // texto plano; el cliente lo pinta con textContent
  status: ReportStatus;
  createdAt: string;
  resolvedAt: string | null;
  reporter: { id: number; displayName: string };
  target: { label: string; href: string | null; excerpt: string | null; hidden: boolean; comicSlug: string | null };
}

function targetOf(row: reportsRepository.AdminReportRow): AdminReportDto['target'] {
  const excerpt = row.body === null ? null : [...row.body].slice(0, EXCERPT_MAX).join('');
  const slug = row.comicSlug ? encodeURIComponent(row.comicSlug) : null;
  if (row.targetType === 'comment') {
    const label = row.title ? `${row.title} · Cap. ${row.chapterNumber} · Viñeta ${row.panelPosition}` : 'Comentario';
    return { label, href: slug ? `/leer/${slug}/${row.chapterNumber}#v-${row.panelPosition}` : null, excerpt, hidden: row.hidden, comicSlug: row.comicSlug };
  }
  if (row.targetType === 'comic') return { label: row.title ?? 'Obra', href: slug ? `/obra/${slug}` : null, excerpt: null, hidden: row.hidden, comicSlug: row.comicSlug };
  return { label: row.title ?? 'Ilustración', href: '/comunidad', excerpt, hidden: row.hidden, comicSlug: null };
}

export async function listForAdmin(query: AdminReportsQuery) {
  const { total, reports } = await reportsRepository.listForAdmin(pool, {
    type: query.type ?? null,
    status: query.status,
    limit: ADMIN_PAGE_SIZE,
    offset: (query.page - 1) * ADMIN_PAGE_SIZE,
  });
  const pending = await reportsRepository.countPending(pool);
  const dtos: AdminReportDto[] = reports.map((row) => ({
    id: row.id,
    targetType: row.targetType,
    targetId: row.targetId,
    reason: row.reason,
    details: row.details,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    reporter: { id: row.reporterId, displayName: row.reporterName },
    target: targetOf(row),
  }));
  return { reports: dtos, page: query.page, pageSize: ADMIN_PAGE_SIZE, total, pending };
}

// Resolver (report.resolve) o descartar (report.dismiss): 404 si no existe, 409 si ya no está pendiente.
export async function closeReport(admin: User, id: number, decision: 'resolve' | 'dismiss', ctx: RequestContext): Promise<{ id: number; status: ReportStatus }> {
  return withTransaction(async (client) => {
    const status = await reportsRepository.findStatusForUpdate(client, id);
    if (!status) throw new AppError(404, 'NOT_FOUND', 'El reporte no existe');
    if (status !== 'pending') throw new AppError(409, 'CONFLICT', 'El reporte ya se revisó');
    const next = decision === 'resolve' ? 'resolved' : 'dismissed';
    const resolvedAt = await reportsRepository.close(client, id, next, admin.id);
    await audit.record(client, {
      action: decision === 'resolve' ? 'report.resolve' : 'report.dismiss',
      actorId: admin.id,
      entityType: 'reports',
      entityId: String(id),
      before: { status: 'pending' },
      after: { status: next, resolvedAt: resolvedAt.toISOString() },
      ...ctx,
    });
    return { id, status: next };
  });
}
