import { Router } from 'express';
import { uploadRateLimit } from '../../middlewares/rate-limit.js';
import { redirectAuthorToStudio, requireAuth, requireAuthor, requirePageAuth, requirePageAuthor } from '../../middlewares/roles.js';
import { uploadImage } from '../../middlewares/upload.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './comics.controller.js';
import { catalogQuery, comicParams, createComicBody, newChaptersQuery, updateComicBody } from './comics.schema.js';

// Contrato de la API del bloque 2 (docs/plan_mvp.md). Se monta en /api, después de `auth`.
// Catálogo, etiquetas y ficha son públicos (también para el invitado): solo leen obras aprobadas y no
// retiradas. Un slug no válido es 404 (contrato), no 400.
export const comicsRouter = Router();

comicsRouter.get('/tags', controller.listTags);
comicsRouter.get('/tags/popular', controller.listPopularGenres);
comicsRouter.get('/tags/with-comics', controller.listGenresWithComics);
comicsRouter.get('/featured-comics', controller.listFeaturedComics);
comicsRouter.get('/new-chapters', validate({ query: newChaptersQuery }), controller.listNewChapters);
comicsRouter.get('/comics', validate({ query: catalogQuery }), controller.listComics);
comicsRouter.get('/comics/:slug', validate({ params: comicParams }, { notFound: ['params'] }), controller.getComic);

// Obras del autor (contrato del bloque 3; CU-28). requireAuthor: sesión e is_author (un admin nunca lo es). La
// propiedad de cada obra la comprueba el servicio.
comicsRouter.get('/author/comics', requireAuthor, controller.listAuthorComics);
// Panel del autor (CU-31 recortado; RN-19): solo lectura de lo propio.
comicsRouter.get('/author/dashboard', requireAuthor, controller.getAuthorDashboard);
comicsRouter.post('/author/comics', requireAuthor, validate({ body: createComicBody }), controller.createComic);
// CU-30 (recortable): editar los datos; sin reaprobación y sin cambiar el slug.
comicsRouter.patch(
  '/author/comics/:slug',
  validate({ params: comicParams }, { notFound: ['params'] }),
  requireAuthor,
  validate({ body: updateComicBody }),
  controller.updateComic,
);
// CU-30, RN-06 (D13): una sola ruta para el autor dueño y el admin (el servicio decide).
comicsRouter.post('/comics/:slug/withdraw', validate({ params: comicParams }, { notFound: ['params'] }), requireAuth, controller.withdrawComic);
// D7, RN-10, RN-13: portada opcional. El limitador de subidas (D19) y la comprobación de la obra van antes de multer.
comicsRouter.put(
  '/author/comics/:slug/cover',
  validate({ params: comicParams }, { notFound: ['params'] }),
  requireAuthor,
  uploadRateLimit,
  controller.checkCover,
  uploadImage,
  controller.updateCover,
);

// Página de la ficha (mapa de rutas HTML).
export const comicsPagesRouter = Router();

comicsPagesRouter.get('/autor', requirePageAuthor, controller.authorPage);
// "Crear" de la navegación: sin sesión, 302 al login con next=/crear (al volver se decide de nuevo); el autor va a
// /autor y quien no lo es (también el admin) ve la página informativa.
comicsPagesRouter.get('/crear', requirePageAuth, redirectAuthorToStudio, controller.createPage);
comicsPagesRouter.get('/obra/:slug', validate({ params: comicParams }, { notFound: ['params'] }), controller.comicPage);
