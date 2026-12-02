import { Router } from 'express';
import { uploadRateLimit } from '../../middlewares/rate-limit.js';
import { requireAuth, requirePageAuth } from '../../middlewares/roles.js';
import { uploadImage } from '../../middlewares/upload.js';
import { validate } from '../../middlewares/validate.js';
import * as controller from './users.controller.js';
import { profileBody } from './users.schema.js';

// Contrato de la API del bloque 3 (docs/plan_mvp.md, "Perfil"). Se monta en /api, después de `auth`.
// GET /api/me sigue en auth.routes.ts (responde también al invitado); el cambio de contraseña, en /api/auth.
export const usersRouter = Router();

usersRouter.patch('/me', requireAuth, validate({ body: profileBody }), controller.updateProfile);
// Perfil ampliado (2-dic): foto, «Sobre mí» y redes. La foto, como la portada: sesión → limitador de subidas → multer.
usersRouter.get('/me/profile', requireAuth, controller.getProfile);
usersRouter.put('/me/avatar', requireAuth, uploadRateLimit, uploadImage, controller.setAvatar);
usersRouter.delete('/me/avatar', requireAuth, controller.removeAvatar);

// Páginas del mapa de rutas HTML. Se montan en la raíz, después de `auth`.
export const usersPagesRouter = Router();

usersPagesRouter.get('/perfil', requirePageAuth, controller.profilePage);
