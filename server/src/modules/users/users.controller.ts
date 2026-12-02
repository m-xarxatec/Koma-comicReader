import type { Request, Response } from 'express';
import { sendPage } from '../../utils/page.js';
import type { ProfileInput } from './users.schema.js';
import * as usersService from './users.service.js';

// Traduce HTTP ↔ servicio; sin lógica de negocio.

// requireAuth va antes en la ruta: aquí siempre hay usuario.
export async function updateProfile(req: Request, res: Response): Promise<void> {
  const input = res.locals.validated.body as ProfileInput;
  const user = await usersService.updateProfile(res.locals.user!, input, { ip: req.ip ?? null, requestId: res.locals.requestId });
  res.locals.user = user;
  res.json({ user: usersService.toUserDto(user), profile: await usersService.toProfileDto(user) });
}

// GET /api/me/profile (2-dic): foto, «Sobre mí» y redes de la propia cuenta, sin el correo.
export async function getProfile(_req: Request, res: Response): Promise<void> {
  res.json({ profile: await usersService.toProfileDto(res.locals.user!) });
}

export async function setAvatar(req: Request, res: Response): Promise<void> {
  const user = await usersService.setAvatar(res.locals.user!, req.file, { ip: req.ip ?? null, requestId: res.locals.requestId });
  res.json({ profile: await usersService.toProfileDto(user) });
}

export async function removeAvatar(req: Request, res: Response): Promise<void> {
  const user = await usersService.removeAvatar(res.locals.user!, { ip: req.ip ?? null, requestId: res.locals.requestId });
  res.json({ profile: await usersService.toProfileDto(user) });
}

// /perfil: requirePageAuth va antes en la ruta (sin sesión, 302 a /entrar).
export async function profilePage(_req: Request, res: Response): Promise<void> {
  await sendPage(res, 'profile', usersService.profilePageValues(res.locals.user!));
}
