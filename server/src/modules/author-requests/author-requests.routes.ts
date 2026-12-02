import { Router } from 'express';
import { uploadRateLimit } from '../../middlewares/rate-limit.js';
import { requireAuth } from '../../middlewares/roles.js';
import { discardAuthorRequestUpload, uploadAuthorRequest } from '../../middlewares/upload.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './author-requests.controller.js';
import { authorRequestBody } from './author-requests.schema.js';

// Solicitud para ser autor (2-dic; docs/plan_mvp.md, «Pulido»). Se monta en /api, después de `auth`. La revisión del
// admin va en admin.routes.ts (/api/admin/author-requests).
export const authorRequestsRouter = Router();

authorRequestsRouter.get('/me/author-request', requireAuth, controller.getOwn);
// Orden: sesión → permiso y pendiente → limitador de subidas (RN-13) → multer → textos con zod → servicio.
authorRequestsRouter.post(
  '/me/author-request',
  requireAuth,
  controller.checkRequester,
  uploadRateLimit,
  uploadAuthorRequest,
  validate({ body: authorRequestBody }),
  controller.submit,
  discardAuthorRequestUpload,
);
