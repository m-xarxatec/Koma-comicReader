import type { PoolClient } from 'pg';
import { ADMIN_PAGE_SIZE } from '../../config/limits.js';
import { storage } from '../../integrations/storage/index.js';
import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../utils/app-error.js';
import { initials } from '../../utils/text.js';
import * as audit from '../audit/audit.service.js';
import type { RequestContext } from '../auth/auth.service.js';
import { adminUserChangeProblem, isPremium, type AdminUserChange } from '../auth/permissions.js';
import { escapeLike } from '../comics/comics.repository.js';
import { removeStoredImage, withUpload, type UploadedFile } from '../comics/comics.service.js';
import type { ProfileInput } from './users.schema.js';
import * as usersRepository from './users.repository.js';
import { PROFILE_FIELDS, type ProfileField } from './users.repository.js';
import type { User } from './users.repository.js';

// Lo único que sale del servidor sobre un usuario (contrato de la API del bloque 1).
export interface UserDto {
  id: number;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  isAuthor: boolean;
  isPremium: boolean;
  premiumUntil: string | null; // ISO 8601
}

export function toUserDto(user: User, now: Date = new Date()): UserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isAuthor: user.isAuthor,
    isPremium: isPremium(user, now),
    premiumUntil: user.premiumUntil?.toISOString() ?? null,
  };
}

const ACCOUNT_LABELS = { reader: 'Cuenta de lectura', author: 'Cuenta de autoría', admin: 'Cuenta de administración' } as const;

// Valores de profile.html (CU-23); sendPage los escapa. La fecha va en ISO 8601 y el cliente la formatea.
export function profilePageValues(user: User, now: Date = new Date()): Record<string, string> {
  const dto = toUserDto(user, now);
  const kind = dto.role === 'admin' ? 'admin' : dto.isAuthor ? 'author' : 'reader';
  return {
    displayName: dto.displayName,
    email: dto.email,
    initials: initials(dto.displayName),
    accountLabel: ACCOUNT_LABELS[kind],
    plan: kind === 'admin' ? 'admin' : dto.isPremium ? 'premium' : 'free', // el admin no se hace premium (D18)
    premiumUntil: dto.isPremium ? dto.premiumUntil! : '',
    premiumUntilDate: dto.isPremium ? dto.premiumUntil!.slice(0, 10) : '',
  };
}

// Perfil ampliado de la propia cuenta (2-dic): sin correo ni datos de la cuenta; la foto, solo como URL firmada.
export interface ProfileDto {
  avatarUrl: string | null;
  about: string | null;
  website: string | null;
  instagram: string | null;
  x: string | null;
  youtube: string | null;
  tiktok: string | null;
}

export async function toProfileDto(user: User): Promise<ProfileDto> {
  return {
    avatarUrl: user.avatarKey ? await storage.signedUrl(user.avatarKey) : null,
    about: user.about,
    website: user.website,
    instagram: user.instagram,
    x: user.x,
    youtube: user.youtube,
    tiktok: user.tiktok,
  };
}

async function lockCurrent(client: Parameters<typeof usersRepository.findByIdForUpdate>[0], id: number): Promise<User> {
  const current = await usersRepository.findByIdForUpdate(client, id);
  // Las cuentas no se borran: sin fila, la sesión ya no vale.
  if (!current) throw new AppError(401, 'UNAUTHENTICATED', 'Inicia sesión para continuar');
  return current;
}

// CU-23 · RN-12. Nombre visible y, desde el 2-dic, «Sobre mí» y redes de la propia cuenta. Solo escribe y audita lo
// que cambia (en before/after, solo esos campos); sin cambios, ni escribe ni audita (contrato del bloque 3).
export async function updateProfile(user: User, input: ProfileInput, ctx: RequestContext): Promise<User> {
  return withTransaction(async (client) => {
    let current = await lockCurrent(client, user.id);
    const before: Record<string, string | null> = {};
    const after: Record<string, string | null> = {};
    if (current.displayName !== input.displayName) {
      before['displayName'] = current.displayName;
      after['displayName'] = input.displayName;
      current = (await usersRepository.updateDisplayName(client, user.id, input.displayName))!;
    }
    const changed: Partial<Record<ProfileField, string | null>> = {};
    for (const field of PROFILE_FIELDS) {
      const value = input[field];
      if (value === undefined || value === current[field]) continue;
      before[field] = current[field];
      after[field] = value;
      changed[field] = value;
    }
    if (Object.keys(changed).length > 0) current = await usersRepository.updateProfileFields(client, user.id, changed);
    if (Object.keys(after).length === 0) return current;
    await audit.record(client, {
      action: 'user.update_profile',
      actorId: user.id,
      entityType: 'users',
      entityId: String(user.id),
      before,
      after,
      ...ctx,
    });
    return current;
  });
}

// PUT /api/me/avatar (2-dic; RN-10): la imagen se comprueba por su firma (400 sin archivo, 415 si no es JPEG, PNG o
// WebP) y se guarda con clave nueva; la anterior se borra después del COMMIT. Siempre la cuenta de la sesión.
export async function setAvatar(user: User, file: UploadedFile | undefined, ctx: RequestContext): Promise<User> {
  const { updated, previous } = await withUpload(file, ctx.requestId, (image) =>
    withTransaction(async (client) => {
      const current = await lockCurrent(client, user.id);
      const updated = await usersRepository.updateAvatarKey(client, user.id, image.key);
      await audit.record(client, {
        action: 'user.update_profile',
        actorId: user.id,
        entityType: 'users',
        entityId: String(user.id),
        before: { avatarKey: current.avatarKey },
        after: { avatarKey: image.key },
        ...ctx,
      });
      return { updated, previous: current.avatarKey };
    }),
  );
  if (previous) await removeStoredImage(previous, ctx.requestId, 'foto de perfil sustituida');
  return updated;
}

// DELETE /api/me/avatar (2-dic): sin foto, 200 sin escribir ni auditar.
export async function removeAvatar(user: User, ctx: RequestContext): Promise<User> {
  const { updated, previous } = await withTransaction(async (client) => {
    const current = await lockCurrent(client, user.id);
    if (!current.avatarKey) return { updated: current, previous: null };
    const updated = await usersRepository.updateAvatarKey(client, user.id, null);
    await audit.record(client, {
      action: 'user.update_profile',
      actorId: user.id,
      entityType: 'users',
      entityId: String(user.id),
      before: { avatarKey: current.avatarKey },
      after: { avatarKey: null },
      ...ctx,
    });
    return { updated, previous: current.avatarKey };
  });
  if (previous) await removeStoredImage(previous, ctx.requestId, 'foto de perfil quitada');
  return updated;
}

// --- Bloque 4: gestión de usuarios (CU-35; RN-14, RN-15; contrato del bloque 4) ---

export interface AdminUserDto {
  id: number;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  isAuthor: boolean;
  status: 'active' | 'suspended';
  isPremium: boolean;
  premiumUntil: string | null; // ISO 8601
  createdAt: string;
  isSelf: boolean; // el cliente desactiva sus botones de rol y estado
}

export function toAdminUserDto(user: User, admin: User, now: Date = new Date()): AdminUserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isAuthor: user.isAuthor,
    status: user.status,
    isPremium: isPremium(user, now),
    premiumUntil: user.premiumUntil?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    isSelf: user.id === admin.id,
  };
}

export interface AdminUsersPageDto {
  users: AdminUserDto[];
  page: number;
  pageSize: number;
  total: number;
}

export async function listUsers(
  admin: User,
  query: { q: string; role?: 'user' | 'author' | 'admin' | undefined; status?: 'active' | 'suspended' | undefined; page: number },
): Promise<AdminUsersPageDto> {
  const { total, users } = await usersRepository.search(pool, {
    q: escapeLike(query.q),
    role: query.role ?? null,
    status: query.status ?? null,
    limit: ADMIN_PAGE_SIZE,
    offset: (query.page - 1) * ADMIN_PAGE_SIZE,
  });
  const now = new Date();
  return { users: users.map((user) => toAdminUserDto(user, admin, now)), page: query.page, pageSize: ADMIN_PAGE_SIZE, total };
}

const PROBLEMS = {
  self: () => new AppError(403, 'FORBIDDEN', 'No puedes cambiar tu propio rol ni suspenderte'),
  unchanged: () => new AppError(409, 'CONFLICT', 'La cuenta ya tiene ese valor'),
  admin_author: () => new AppError(409, 'CONFLICT', 'Un admin no puede ser autor; quita antes el rol de autor'),
  last_admin: () => new AppError(409, 'CONFLICT', 'Debe quedar al menos un admin activo'),
} as const;

// Un cambio por petición (D6), con su acción de auditoría. Se bloquean primero los admins activos (en orden de id) y
// luego la cuenta: dos admins que se quitan el rol a la vez no dejan la plataforma sin admins (RN-14). Rol y estado
// incrementan token_version y cierran sus sesiones (RN-15, D8); el de autor, no.
export async function changeUser(admin: User, targetId: number, change: AdminUserChange, ctx: RequestContext): Promise<AdminUserDto> {
  return withTransaction((client) => changeUserIn(client, admin, targetId, change, ctx));
}

// El mismo cambio dentro de una transacción ya abierta (la aprobación de una solicitud de autor, 2-dic).
export async function changeUserIn(client: PoolClient, admin: User, targetId: number, change: AdminUserChange, ctx: RequestContext): Promise<AdminUserDto> {
  {
    const activeAdminIds = await usersRepository.lockActiveAdminIds(client);
    const target = await usersRepository.findByIdForUpdate(client, targetId);
    if (!target) throw new AppError(404, 'NOT_FOUND', 'El usuario no existe');
    const problem = adminUserChangeProblem(admin, target, change, activeAdminIds);
    if (problem) throw PROBLEMS[problem]();

    const base = { actorId: admin.id, entityType: 'users' as const, entityId: String(target.id), ...ctx };
    let updated: User;
    if ('role' in change) {
      updated = await usersRepository.updateRole(client, target.id, change.role);
      await audit.record(client, { ...base, action: 'user.role_change', before: { role: target.role }, after: { role: change.role } });
    } else if ('isAuthor' in change) {
      updated = await usersRepository.updateIsAuthor(client, target.id, change.isAuthor);
      await audit.record(client, {
        ...base,
        action: change.isAuthor ? 'user.author_grant' : 'user.author_revoke',
        before: { isAuthor: target.isAuthor },
        after: { isAuthor: change.isAuthor },
      });
    } else {
      updated = (await usersRepository.updateStatus(client, target.id, change.status))!;
      await audit.record(client, {
        ...base,
        action: change.status === 'suspended' ? 'user.suspend' : 'user.reactivate',
        before: { status: target.status },
        after: { status: change.status },
      });
    }
    return toAdminUserDto(updated, admin);
  }
}
