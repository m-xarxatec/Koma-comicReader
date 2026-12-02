import { Router } from 'express';
import { requireAuth } from '../../middlewares/roles.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './authors.controller.js';
import { authorBody, authorPageQuery, authorParams } from './authors.schema.js';

// Fichas de autor (docs/plan_mvp.md, «Fichas de autor (1-dic)»). Se monta en /api, después de `auth`. La ficha es
// pública; la moderación del admin va en admin.routes.ts (/api/admin/authors).
export const authorsRouter = Router();

const notFound = { notFound: ['params'] } as const;

authorsRouter.get('/authors/:slug', validate({ params: authorParams }, notFound), controller.getAuthor);
authorsRouter.get('/authors/:slug/comics', validate({ params: authorParams, query: authorPageQuery }, notFound), controller.listComics);
authorsRouter.get('/authors/:slug/illustrations', validate({ params: authorParams, query: authorPageQuery }, notFound), controller.listIllustrations);
authorsRouter.get('/me/author', requireAuth, controller.checkOwnAuthor, controller.getOwnAuthor);
authorsRouter.patch('/me/author', requireAuth, controller.checkOwnAuthor, validate({ body: authorBody }), controller.updateOwnAuthor);

// Página del mapa de rutas HTML.
export const authorsPagesRouter = Router();

authorsPagesRouter.get('/autores/:slug', validate({ params: authorParams }, notFound), controller.authorPage);
