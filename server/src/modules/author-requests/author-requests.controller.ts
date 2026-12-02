import type { NextFunction, Request, Response } from 'express';
import type { RejectInput } from '../admin/admin.schema.js';
import type { AuthorRequestInput, AuthorRequestParams } from './author-requests.schema.js';
import * as service from './author-requests.service.js';

// Traduce HTTP ↔ servicio; sin lógica de negocio.

const context = (req: Request, res: Response) => ({ ip: req.ip ?? null, requestId: res.locals.requestId });

export async function getOwn(_req: Request, res: Response): Promise<void> {
  res.set('Cache-Control', 'no-store').json({ request: await service.getOwn(res.locals.user!) });
}

export async function checkRequester(_req: Request, res: Response, next: NextFunction): Promise<void> {
  await service.checkRequester(res.locals.user!);
  next();
}

export async function submit(req: Request, res: Response): Promise<void> {
  const files = Array.isArray(req.files) ? req.files : [];
  const request = await service.submit(res.locals.user!, res.locals.validated.body as AuthorRequestInput, files, context(req, res));
  res.status(201).json({ request });
}

export async function listPending(_req: Request, res: Response): Promise<void> {
  res.set('Cache-Control', 'no-store').json({ requests: await service.listPending() });
}

export async function approve(req: Request, res: Response): Promise<void> {
  const { id } = res.locals.validated.params as AuthorRequestParams;
  await service.review(res.locals.user!, id, { decision: 'approve' }, context(req, res));
  res.status(204).end();
}

export async function reject(req: Request, res: Response): Promise<void> {
  const { id } = res.locals.validated.params as AuthorRequestParams;
  const { reason } = res.locals.validated.body as RejectInput;
  await service.review(res.locals.user!, id, { decision: 'reject', reason }, context(req, res));
  res.status(204).end();
}
