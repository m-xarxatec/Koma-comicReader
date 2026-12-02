import { Router } from 'express';
import { requireAdmin, requirePageAdmin } from '../../middlewares/roles.js';
import { validate } from '../../middlewares/validate.js';
import * as authorRequests from '../author-requests/author-requests.controller.js';
import { authorRequestParams } from '../author-requests/author-requests.schema.js';
import * as authors from '../authors/authors.controller.js';
import { adminAuthorBody, adminAuthorParams, adminAuthorsQuery } from '../authors/authors.schema.js';
import { comicParams } from '../comics/comics.schema.js';
import { commentParams } from '../comments/comments.schema.js';
import * as illustrations from '../illustrations/illustrations.controller.js';
import { adminIllustrationsQuery, illustrationParams } from '../illustrations/illustrations.schema.js';
import { chapterParams } from '../reading/reading.schema.js';
import * as reports from '../reports/reports.controller.js';
import { adminReportsQuery, reportParams } from '../reports/reports.schema.js';
import * as controller from './admin.controller.js';
import { adminCommentsQuery, adminUserBody, adminUsersQuery, auditQuery, readingSettingsBody, rejectBody, userParams } from './admin.schema.js';

// Contratos de la API de los bloques 4, 5 y 6 (docs/plan_mvp.md). Se monta en /api/admin, después de `auth`. requireAdmin va en
// el router (D1): toda ruta de /api/admin/* exige sesión (401) y rol admin (403) antes de mirar nada más.
export const adminRouter = Router();

adminRouter.use(requireAdmin);

const notFound = { notFound: ['params'] } as const;

// Aprobación de contenido (CU-32; RN-05, RN-09, RN-17)
adminRouter.get('/review', controller.getReviewQueue);
adminRouter.post('/comics/:slug/approve', validate({ params: comicParams }, notFound), controller.approveComic);
adminRouter.post('/comics/:slug/reject', validate({ params: comicParams }, notFound), validate({ body: rejectBody }), controller.rejectComic);
adminRouter.post('/comics/:slug/chapters/:number/approve', validate({ params: chapterParams }, notFound), controller.approveChapter);
adminRouter.post(
  '/comics/:slug/chapters/:number/reject',
  validate({ params: chapterParams }, notFound),
  validate({ body: rejectBody }),
  controller.rejectChapter,
);

// Ilustraciones de la comunidad (CU-32; RN-22; contrato del bloque 6, D9). La cola de obras no cambia.
adminRouter.get('/illustrations', validate({ query: adminIllustrationsQuery }), illustrations.listForAdmin);
adminRouter.post('/illustrations/:id/approve', validate({ params: illustrationParams }, notFound), illustrations.approve);
adminRouter.post('/illustrations/:id/reject', validate({ params: illustrationParams }, notFound), validate({ body: rejectBody }), illustrations.reject);

// Fichas de autor (1-dic): todas; en las de cuenta, solo bio y enlaces (moderación)
adminRouter.get('/authors', validate({ query: adminAuthorsQuery }), authors.listForAdmin);
adminRouter.patch('/authors/:id', validate({ params: adminAuthorParams }, notFound), validate({ body: adminAuthorBody }), authors.updateAsAdmin);

// Solicitudes para ser autor (2-dic)
adminRouter.get('/author-requests', authorRequests.listPending);
adminRouter.post('/author-requests/:id/approve', validate({ params: authorRequestParams }, notFound), authorRequests.approve);
adminRouter.post('/author-requests/:id/reject', validate({ params: authorRequestParams }, notFound), validate({ body: rejectBody }), authorRequests.reject);

// Moderación de comentarios (CU-33; RN-11)
adminRouter.get('/comments', validate({ query: adminCommentsQuery }), controller.listComments);
adminRouter.post('/comments/:id/hide', validate({ params: commentParams }, notFound), controller.hideComment);
adminRouter.delete('/comments/:id', validate({ params: commentParams }, notFound), controller.deleteComment);

// Reportes de contenido (2-dic): resolver o descartar (report.resolve, report.dismiss). Ocultar o retirar el objetivo
// usa las rutas de moderación que ya existían.
adminRouter.get('/reports', validate({ query: adminReportsQuery }), reports.listForAdmin);
adminRouter.post('/reports/:id/resolve', validate({ params: reportParams }, notFound), reports.resolve);
adminRouter.post('/reports/:id/dismiss', validate({ params: reportParams }, notFound), reports.dismiss);

// Usuarios (CU-35; RN-14, RN-15)
adminRouter.get('/users', validate({ query: adminUsersQuery }), controller.listUsers);
adminRouter.patch('/users/:id', validate({ params: userParams }, notFound), validate({ body: adminUserBody }), controller.changeUser);

// Parámetros de lectura (CU-36; RN-16)
adminRouter.get('/settings', controller.getSettings);
adminRouter.put('/settings', validate({ body: readingSettingsBody }), controller.updateSettings);

// Auditoría (CU-40): solo lectura
adminRouter.get('/audit', validate({ query: auditQuery }), controller.searchAudit);

// Estadísticas globales (CU-39; RN-20): solo lectura
adminRouter.get('/stats', controller.getStats);

// Página del mapa de rutas HTML. Se monta en la raíz, después de `auth`.
export const adminPagesRouter = Router();

adminPagesRouter.get('/admin', requirePageAdmin, controller.adminPage);
