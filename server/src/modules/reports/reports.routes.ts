import { Router } from 'express';
import { reportRateLimit } from '../../middlewares/rate-limit.js';
import { requireAuth } from '../../middlewares/roles.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './reports.controller.js';
import { reportBody } from './reports.schema.js';

// Reportes de contenido (2-dic; docs/plan_mvp.md, «Reportes de contenido»). Se monta en /api, después de `auth`. Orden:
// sesión (401) → cuerpo (400) → limitador por usuario (RN-13) → servicio. Las rutas del admin, en admin.routes.ts.
export const reportsRouter = Router();

reportsRouter.post('/reports', requireAuth, validate({ body: reportBody }), reportRateLimit, controller.createReport);
