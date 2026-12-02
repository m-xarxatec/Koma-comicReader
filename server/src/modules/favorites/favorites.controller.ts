import type { Request, Response } from 'express';
import type { AuthorParams } from '../authors/authors.schema.js';
import type { ComicParams } from '../comics/comics.schema.js';
import type { IllustrationParams } from '../illustrations/illustrations.schema.js';
import type { FavoritesQuery } from './favorites.schema.js';
import * as favoritesService from './favorites.service.js';

// Traduce HTTP ↔ servicio; sin lógica de negocio. Todo depende de quien consulta: nada se guarda en caché.

type Target = ReturnType<typeof favoritesService.comicTarget>;
type TargetOf = (res: Response) => Target;

export const comicOf: TargetOf = (res) => favoritesService.comicTarget((res.locals.validated.params as ComicParams).slug);
export const illustrationOf: TargetOf = (res) => favoritesService.illustrationTarget((res.locals.validated.params as IllustrationParams).id);
export const authorOf: TargetOf = (res) => favoritesService.authorTarget((res.locals.validated.params as AuthorParams).slug);

const send = (res: Response, body: object) => res.set('Cache-Control', 'no-store').json(body);

export const getFavorite = (targetOf: TargetOf) => async (_req: Request, res: Response): Promise<void> => {
  send(res, await favoritesService.getFavorite(targetOf(res), res.locals.user));
};

// requireAuth va antes en la ruta: aquí siempre hay usuario (también en las listas).
export const addFavorite = (targetOf: TargetOf) => async (_req: Request, res: Response): Promise<void> => {
  send(res, await favoritesService.addFavorite(targetOf(res), res.locals.user!));
};

export const removeFavorite = (targetOf: TargetOf) => async (_req: Request, res: Response): Promise<void> => {
  send(res, await favoritesService.removeFavorite(targetOf(res), res.locals.user!));
};

const pageOf = (res: Response) => (res.locals.validated.query as FavoritesQuery).page;

export async function listComics(_req: Request, res: Response): Promise<void> {
  send(res, await favoritesService.listComics(res.locals.user!, pageOf(res)));
}

export async function listIllustrations(_req: Request, res: Response): Promise<void> {
  send(res, await favoritesService.listIllustrations(res.locals.user!, pageOf(res)));
}

export async function listAuthors(_req: Request, res: Response): Promise<void> {
  send(res, await favoritesService.listAuthors(res.locals.user!, pageOf(res)));
}
