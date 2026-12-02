import type { Request, Response } from 'express';
import type { AdminReportsQuery, ReportInput, ReportParams } from './reports.schema.js';
import * as reportsService from './reports.service.js';

// Traduce HTTP ↔ servicio; sin lógica de negocio. requireAuth/requireAdmin van antes: siempre hay usuario.

export async function createReport(_req: Request, res: Response): Promise<void> {
  const report = await reportsService.createReport(res.locals.validated.body as ReportInput, res.locals.user!);
  res.status(201).json({ report });
}

export async function listForAdmin(_req: Request, res: Response): Promise<void> {
  res.set('Cache-Control', 'no-store').json(await reportsService.listForAdmin(res.locals.validated.query as AdminReportsQuery));
}

const close = (decision: 'resolve' | 'dismiss') => async (req: Request, res: Response): Promise<void> => {
  const { id } = res.locals.validated.params as ReportParams;
  const report = await reportsService.closeReport(res.locals.user!, id, decision, { ip: req.ip ?? null, requestId: res.locals.requestId });
  res.json({ report });
};
export const resolve = close('resolve');
export const dismiss = close('dismiss');
