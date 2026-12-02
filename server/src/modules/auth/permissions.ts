// ÚNICO archivo con las reglas de permisos (docs/plan_mvp.md, "Modelo de permisos"). Funciones puras:
// reciben el usuario leído de la BD en esta petición, nunca solo lo que dice el JWT.
// El frontend solo oculta botones; quien decide es el servidor con estas funciones.

import { AD_CHAPTER, FREE_CHAPTERS } from '../../config/limits.js';

export interface PermissionSubject {
  id: number;
  role: 'user' | 'admin';
  isAuthor: boolean;
  status: 'active' | 'suspended';
  tokenVersion: number;
  premiumUntil: Date | null;
}

export function isAdmin(user: PermissionSubject): boolean {
  return user.role === 'admin';
}

// Un admin nunca es autor (también lo impide el CHECK users_admin_not_author).
export function isAuthor(user: PermissionSubject): boolean {
  return user.role === 'user' && user.isAuthor;
}

// Es premium si el periodo pagado termina después de ahora.
export function isPremium(user: PermissionSubject, now: Date): boolean {
  return user.premiumUntil !== null && user.premiumUntil.getTime() > now.getTime();
}

// Una sesión vale si la cuenta existe, está activa y el JWT lleva su token_version actual (RN-15).
export function isSessionValid(user: PermissionSubject | null, tokenVersion: number): user is PermissionSubject {
  return user !== null && user.status === 'active' && user.tokenVersion === tokenVersion;
}

// Para iniciar sesión, la cuenta debe estar activa (si no, ACCOUNT_SUSPENDED).
export function canLogIn(user: PermissionSubject): boolean {
  return user.status === 'active';
}

// Qué exige leer un capítulo a quien lo consulta (contrato del bloque 2, `access`; RN-01, RN-02 y la tabla del
// "Modelo de permisos"). Solo para obras y capítulos aprobados y no retirados: eso se comprueba antes.
// - free: caps. 1–2, ya leído, premium, admin o el autor dueño de la obra ("sus propias obras, sin límite").
// - ad: invitado, cap. 3, tras un anuncio.
// - account: invitado, cap. 4 en adelante (401 e invitación a registrarse).
// - balance: registrado sin premium (también un autor en obra ajena): la primera lectura gasta 1 de saldo.
export type ChapterAccess = 'free' | 'ad' | 'account' | 'balance';

export interface ChapterAccessInput {
  number: number;
  alreadyRead: boolean; // fila en chapter_reads; false para el invitado
  ownsComic: boolean; // comics.author_id es este usuario; false para el invitado
}

export function chapterAccess(user: PermissionSubject | null, chapter: ChapterAccessInput, now: Date): ChapterAccess {
  if (chapter.number <= FREE_CHAPTERS) return 'free';
  if (user === null) return chapter.number === AD_CHAPTER ? 'ad' : 'account';
  if (isAdmin(user) || isPremium(user, now) || chapter.ownsComic || chapter.alreadyRead) return 'free';
  return 'balance';
}

// --- Bloque 3: autor, comentarios y vista previa ---

// Lo que hace falta de una obra para decidir sobre ella: de quién es (NULL = importada, RN-18).
export interface ComicOwnership {
  authorId: number | null;
}

// CU-28 a CU-30: gestiona una obra el autor (is_author y no admin) que la creó. Si el admin le retira el rol de
// autor, sus obras siguen publicadas, pero ya no las gestiona.
export function canManageComic(user: PermissionSubject, comic: ComicOwnership): boolean {
  return isAuthor(user) && comic.authorId === user.id;
}

// CU-30 y "Modelo de permisos": retira una obra su autor o, cualquiera, el admin (D13).
export function canWithdrawComic(user: PermissionSubject, comic: ComicOwnership): boolean {
  return isAdmin(user) || canManageComic(user, comic);
}

// Mapa de rutas (D10): el autor dueño y el admin ven la obra en pending y los capítulos en draft o pending.
export function canPreviewComic(user: PermissionSubject | null, comic: ComicOwnership): boolean {
  return user !== null && (isAdmin(user) || canManageComic(user, comic));
}

// CU-13 (D2): comenta quien puede leer el capítulo sin gastar nada (caps. 1–2, ya leído, premium, admin o su
// obra). El invitado no comenta nunca.
export function canComment(user: PermissionSubject | null, chapter: ChapterAccessInput, now: Date): boolean {
  return user !== null && chapterAccess(user, chapter, now) === 'free';
}

// RN-11: un usuario borra solo sus comentarios (el admin los oculta o elimina en el bloque 4, como moderación).
export function canDeleteOwnComment(user: PermissionSubject, comment: { userId: number }): boolean {
  return comment.userId === user.id;
}

// --- Bloque 4: premium y administración ---

// "Modelo de permisos": se hace premium cualquier cuenta con sesión salvo el admin, que ya lee sin límites ni anuncios.
export function canSubscribe(user: PermissionSubject): boolean {
  return !isAdmin(user);
}

// CU-35 (RN-14, D6, D7): un cambio de la gestión de usuarios, de uno en uno.
export type AdminUserChange = { role: 'user' | 'admin' } | { isAuthor: boolean } | { status: 'active' | 'suspended' };

export type AdminUserChangeProblem = 'self' | 'unchanged' | 'admin_author' | 'last_admin';

// null = se puede. Orden: sobre sí mismo no cambia rol ni estado (403, RN-14); el mismo valor (409); un admin no es
// autor (409, D7: primero se quita el rol de autor); y nunca dejar la plataforma sin admins activos (409, RN-14).
// `activeAdminIds`: los admins activos, leídos con sus filas bloqueadas.
export function adminUserChangeProblem(
  actor: PermissionSubject,
  target: PermissionSubject,
  change: AdminUserChange,
  activeAdminIds: readonly number[],
): AdminUserChangeProblem | null {
  if (target.id === actor.id && ('role' in change || 'status' in change)) return 'self';
  if ('role' in change && change.role === target.role) return 'unchanged';
  if ('status' in change && change.status === target.status) return 'unchanged';
  if ('isAuthor' in change && change.isAuthor === target.isAuthor) return 'unchanged';
  if ('isAuthor' in change && change.isAuthor && target.role === 'admin') return 'admin_author';
  if ('role' in change && change.role === 'admin' && target.isAuthor) return 'admin_author';
  const losesAdmin = ('role' in change && change.role === 'user') || ('status' in change && change.status === 'suspended');
  const isActiveAdmin = activeAdminIds.includes(target.id);
  if (losesAdmin && isActiveAdmin && activeAdminIds.length <= 1) return 'last_admin';
  return null;
}

// --- Bloque 6: ilustraciones de la comunidad (RN-22) ---

// Lo que hace falta de una ilustración para decidir sobre ella: de quién es.
export interface IllustrationOwnership {
  userId: number;
}

// RN-22 (D4): publica cualquier cuenta registrada activa (la sesión ya exige cuenta activa), también autores y
// premium; el admin no publica: modera.
export function canPublishIllustration(user: PermissionSubject): boolean {
  return !isAdmin(user);
}

// RN-22: la retira su dueño o, la de cualquiera, el admin.
export function canWithdrawIllustration(user: PermissionSubject, illustration: IllustrationOwnership): boolean {
  return isAdmin(user) || illustration.userId === user.id;
}

// --- Fichas de autor (1-dic) ---

// Lo que hace falta de una ficha para decidir sobre ella: de qué cuenta es (NULL = de un crédito importado).
export interface AuthorOwnership {
  userId: number | null;
}

// /api/me/author: cualquier cuenta con sesión salvo el admin, que modera las de todos desde /api/admin/authors.
export function canEditOwnAuthor(user: PermissionSubject): boolean {
  return !isAdmin(user);
}

// El tipo (persona o editorial) solo se cambia en las fichas de crédito: la de una cuenta es siempre de persona.
export function canChangeAuthorKind(user: PermissionSubject, author: AuthorOwnership): boolean {
  return isAdmin(user) && author.userId === null;
}

// --- Reportes de contenido (2-dic) ---

// Reporta cualquier cuenta con sesión (activa: la sesión ya lo exige) salvo el admin, que modera; nunca su propio
// contenido (`ownerId`: quien escribió el comentario, autor de la obra o de la ilustración; NULL = obra importada).
export function canReport(user: PermissionSubject, target: { ownerId: number | null }): boolean {
  return !isAdmin(user) && target.ownerId !== user.id;
}

// --- Solicitud para ser autor (2-dic) ---

// Pide el rol de autor una cuenta con sesión que aún no es autor; el admin nunca es autor (D7).
export function canRequestAuthorRole(user: PermissionSubject): boolean {
  return !isAdmin(user) && !user.isAuthor;
}
