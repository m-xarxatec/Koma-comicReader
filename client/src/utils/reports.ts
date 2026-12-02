import { textProblem } from './validate.js';

// Reportes de contenido (2-dic). Duplica de forma explícita server/src/modules/reports/reports.schema.ts y
// config/limits.ts (lo comprueba tests/unit/client-reports.test.ts).

export const REPORT_DETAILS_MAX = 300;

export const REPORT_REASONS = {
  spam: 'Spam',
  offensive: 'Ofensivo',
  inappropriate: 'Contenido inapropiado',
  copyright: 'Derechos de autor',
  other: 'Otro',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

// Pestañas de /admin, en el orden del servidor.
export const REPORT_TARGET_LABELS = {
  comment: 'Comentarios',
  comic: 'Cómics',
  illustration: 'Imágenes',
} as const;
export type ReportTargetType = keyof typeof REPORT_TARGET_LABELS;

export const REPORT_STATUS_LABELS = { pending: 'Pendiente', resolved: 'Resuelto', dismissed: 'Descartado' } as const;
export type ReportStatus = keyof typeof REPORT_STATUS_LABELS;

export const isReportReason = (value: string): value is ReportReason => Object.hasOwn(REPORT_REASONS, value);
export const isReportTargetType = (value: string): value is ReportTargetType => Object.hasOwn(REPORT_TARGET_LABELS, value);

// Texto opcional: vacío vale; si no, la regla común de textos.
export const detailsProblem = (value: string): string | null => textProblem(value, { min: 0, max: REPORT_DETAILS_MAX, multiline: true });
