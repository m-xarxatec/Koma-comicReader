import { z } from 'zod';
import { REPORT_DETAILS_MAX } from '../../config/limits.js';
import { textField } from '../../utils/text.js';
import { pageQuery } from '../admin/admin.schema.js';
import { SLUG_PATTERN } from '../comics/comics.schema.js';
import { routeInteger } from '../reading/reading.schema.js';

// Reportes de contenido (2-dic; docs/plan_mvp.md, «Reportes de contenido»). zod es la fuente de verdad; el cliente
// duplica las listas (client/src/utils/reports.ts).

export const REPORT_TARGET_TYPES = ['comment', 'comic', 'illustration'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];
export const REPORT_REASONS = ['spam', 'offensive', 'inappropriate', 'copyright', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_STATUSES = ['pending', 'resolved', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

const reason = z.enum(REPORT_REASONS, { error: 'Elige un motivo de la lista' });
// Texto opcional (regla común de textos): vacío, solo espacios o ausente = sin detalles.
const details = textField({ min: 0, max: REPORT_DETAILS_MAX, multiline: true })
  .optional()
  .transform((value) => (value ? value : null));
const id = z.number({ error: 'Objetivo no válido' }).int({ error: 'Objetivo no válido' }).min(1, { error: 'Objetivo no válido' }).max(2147483647, { error: 'Objetivo no válido' });

// La obra va por su slug (la ficha no expone el id); comentario e ilustración, por su id.
export const reportBody = z.discriminatedUnion(
  'targetType',
  [
    z.object({ targetType: z.literal('comic'), slug: z.string().regex(SLUG_PATTERN, { error: 'La obra no existe' }), reason, details }),
    z.object({ targetType: z.literal('comment'), targetId: id, reason, details }),
    z.object({ targetType: z.literal('illustration'), targetId: id, reason, details }),
  ],
  { error: 'Tipo de contenido no válido' },
);
export type ReportInput = z.infer<typeof reportBody>;

export const adminReportsQuery = z.object({
  type: z.enum(REPORT_TARGET_TYPES, { error: 'Tipo no válido' }).optional(),
  status: z.enum(REPORT_STATUSES, { error: 'Estado no válido' }).default('pending'),
  page: pageQuery,
});
export type AdminReportsQuery = z.infer<typeof adminReportsQuery>;

export const reportParams = z.object({ id: routeInteger('El reporte no existe') });
export type ReportParams = z.infer<typeof reportParams>;
