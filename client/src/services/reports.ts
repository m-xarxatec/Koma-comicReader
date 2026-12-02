import type { ReportReason, ReportStatus, ReportTargetType } from '../utils/reports.js';
import { api } from './api.js';

// Reportes de contenido (2-dic). Formas de la API: server/src/modules/reports/reports.service.ts.

export type ReportTarget = { targetType: 'comic'; slug: string } | { targetType: 'comment' | 'illustration'; targetId: number };

export interface AdminReportDto {
  id: number;
  targetType: ReportTargetType;
  targetId: number;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  createdAt: string;
  resolvedAt: string | null;
  reporter: { id: number; displayName: string };
  target: { label: string; href: string | null; excerpt: string | null; hidden: boolean; comicSlug: string | null };
}

export interface AdminReportsPageDto {
  reports: AdminReportDto[];
  page: number;
  pageSize: number;
  total: number;
  pending: Record<ReportTargetType, number>;
}

export const createReport = (target: ReportTarget, reason: ReportReason, details: string) =>
  api.post<{ report: { id: number; status: ReportStatus } }>('/api/reports', { ...target, reason, details });

export const listReports = (params: Readonly<Record<string, string | number>>) =>
  api.get<AdminReportsPageDto>(`/api/admin/reports?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString()}`);

export const closeReport = (id: number, decision: 'resolve' | 'dismiss') =>
  api.post<{ report: { id: number; status: ReportStatus } }>(`/api/admin/reports/${id}/${decision}`);
