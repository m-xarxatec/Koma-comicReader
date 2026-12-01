import type { NextFunction, Request, Response } from 'express';
import { sendPage } from '../../utils/page.js';
import type { AdminAuthorInput, AdminAuthorParams, AdminAuthorsQuery, AuthorInput, AuthorPageQuery, AuthorParams } from './authors.schema.js';
import * as authorsService from './authors.service.js';

// Traduce HTTP ↔ servicio; sin lógica de negocio.

const context = (req: Request, res: Response) => ({ ip: req.ip ?? null, requestId: res.locals.requestId });

// Con los corazones de quien consulta (IllustrationDto): no se guarda en caché. Tampoco listIllustrations.
export async function getAuthor(_req: Request, res: Response): Promise<void> {
  const { slug } = res.locals.validated.params as AuthorParams;
  res.set('Cache-Control', 'no-store').json(await authorsService.getAuthor(slug, res.locals.user));
}

export async function listComics(_req: Request, res: Response): Promise<void> {
  const { slug } = res.locals.validated.params as AuthorParams;
  const { page } = res.locals.validated.query as AuthorPageQuery;
  res.json(await authorsService.listComics(slug, page));
}

export async function listIllustrations(_req: Request, res: Response): Promise<void> {
  const { slug } = res.locals.validated.params as AuthorParams;
  const { page } = res.locals.validated.query as AuthorPageQuery;
  res.set('Cache-Control', 'no-store').json(await authorsService.listIllustrations(slug, page, res.locals.user));
}

// /autores/:slug (mapa de rutas HTML): 404 como la API; el nombre va escapado en <title> y <h1>.
export async function authorPage(_req: Request, res: Response): Promise<void> {
  const { slug } = res.locals.validated.params as AuthorParams;
  await sendPage(res, 'author-profile', await authorsService.getAuthorPage(slug));
}

// --- La propia ficha: requireAuth va antes en la ruta, aquí siempre hay usuario ---

// Antes de validar el cuerpo: al admin, 403 aunque el cuerpo no sea válido.
export function checkOwnAuthor(_req: Request, res: Response, next: NextFunction): void {
  authorsService.requireOwnAuthor(res.locals.user!);
  next();
}

export async function getOwnAuthor(_req: Request, res: Response): Promise<void> {
  res.set('Cache-Control', 'no-store').json({ author: await authorsService.getOwnAuthor(res.locals.user!) });
}

export async function updateOwnAuthor(req: Request, res: Response): Promise<void> {
  const input = res.locals.validated.body as AuthorInput;
  res.json({ author: await authorsService.updateOwnAuthor(res.locals.user!, input, context(req, res)) });
}

// --- Admin (requireAdmin va en el router de /api/admin) ---

export async function listForAdmin(_req: Request, res: Response): Promise<void> {
  const { page } = res.locals.validated.query as AdminAuthorsQuery;
  res.set('Cache-Control', 'no-store').json(await authorsService.listForAdmin(page));
}

export async function updateAsAdmin(req: Request, res: Response): Promise<void> {
  const { id } = res.locals.validated.params as AdminAuthorParams;
  const input = res.locals.validated.body as AdminAuthorInput;
  res.json({ author: await authorsService.updateAsAdmin(res.locals.user!, id, input, context(req, res)) });
}
