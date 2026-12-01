import { Router } from 'express';
import { favoriteRateLimit } from '../../middlewares/rate-limit.js';
import { requireAuth } from '../../middlewares/roles.js';
import { validate } from '../../middlewares/validate.js';
import { authorParams } from '../authors/authors.schema.js';
import { comicParams } from '../comics/comics.schema.js';
import { illustrationParams } from '../illustrations/illustrations.schema.js';
import * as controller from './favorites.controller.js';
import { favoritesQuery } from './favorites.schema.js';

// Corazones y favoritos (docs/plan_mvp.md, «Corazones y favoritos (1-dic)»). Se monta en /api, después de `auth`. Orden
// al escribir: parámetros (404) → sesión (401) → limitador por usuario, compartido por las seis rutas (RN-13) → servicio.
export const favoritesRouter = Router();

const notFound = { notFound: ['params'] } as const;
const comic = validate({ params: comicParams }, notFound);
const illustration = validate({ params: illustrationParams }, notFound);
const author = validate({ params: authorParams }, notFound);

favoritesRouter.get('/comics/:slug/favorite', comic, controller.getFavorite(controller.comicOf));
favoritesRouter.put('/comics/:slug/favorite', comic, requireAuth, favoriteRateLimit, controller.addFavorite(controller.comicOf));
favoritesRouter.delete('/comics/:slug/favorite', comic, requireAuth, favoriteRateLimit, controller.removeFavorite(controller.comicOf));

// El número de cada ilustración va en IllustrationDto: no hace falta su GET.
favoritesRouter.put('/illustrations/:id/favorite', illustration, requireAuth, favoriteRateLimit, controller.addFavorite(controller.illustrationOf));
favoritesRouter.delete('/illustrations/:id/favorite', illustration, requireAuth, favoriteRateLimit, controller.removeFavorite(controller.illustrationOf));

favoritesRouter.get('/authors/:slug/favorite', author, controller.getFavorite(controller.authorOf));
favoritesRouter.put('/authors/:slug/favorite', author, requireAuth, favoriteRateLimit, controller.addFavorite(controller.authorOf));
favoritesRouter.delete('/authors/:slug/favorite', author, requireAuth, favoriteRateLimit, controller.removeFavorite(controller.authorOf));

favoritesRouter.get('/me/favorites/comics', requireAuth, validate({ query: favoritesQuery }), controller.listComics);
favoritesRouter.get('/me/favorites/illustrations', requireAuth, validate({ query: favoritesQuery }), controller.listIllustrations);
favoritesRouter.get('/me/favorites/authors', requireAuth, validate({ query: favoritesQuery }), controller.listAuthors);
