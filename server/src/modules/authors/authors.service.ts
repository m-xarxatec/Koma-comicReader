import { ADMIN_PAGE_SIZE, AUTHOR_PAGE_SIZE } from '../../config/limits.js';
import { pool, withTransaction, type Queryable } from '../../db/pool.js';
import { AppError } from '../../utils/app-error.js';
import * as audit from '../audit/audit.service.js';
import type { RequestContext } from '../auth/auth.service.js';
import { canChangeAuthorKind, canEditOwnAuthor } from '../auth/permissions.js';
import { toComicCardDto, type ComicCardDto } from '../comics/comics.service.js';
import * as illustrationsRepository from '../illustrations/illustrations.repository.js';
import { toPublicDto, type IllustrationDto } from '../illustrations/illustrations.service.js';
import type { User } from '../users/users.repository.js';
import * as authorsRepository from './authors.repository.js';
import type { AuthorKind, AuthorLinks, AuthorRow } from './authors.repository.js';
import { AUTHOR_LINK_FIELDS } from './authors.rules.js';
import type { AdminAuthorInput, AuthorInput } from './authors.schema.js';

// Fichas de autor (1-dic): la pública, la propia (/api/me/author) y la moderación del admin. Ningún GET crea filas:
// las asegura el repositorio al importar o aprobar, y aquí al editar la propia.

interface Paged {
  page: number;
  pageSize: number;
  total: number;
}

export interface PublicAuthorDto {
  slug: string;
  name: string;
  kind: AuthorKind;
  bio: string | null;
  links: AuthorLinks;
}

export interface AuthorPageDto {
  author: PublicAuthorDto;
  comics: ComicCardDto[]; // primera página
  comicsTotal: number;
  illustrations: IllustrationDto[]; // primera página
  illustrationsTotal: number;
}

export interface OwnAuthorDto {
  slug: string | null; // null = aún sin ficha
  published: boolean; // tiene algo público: /autores/:slug responde 200
  bio: string | null;
  links: AuthorLinks;
}

export interface AdminAuthorDto {
  id: number;
  slug: string;
  name: string;
  kind: AuthorKind;
  isAccount: boolean;
  bio: string | null;
  links: AuthorLinks;
}

const NO_LINKS: AuthorLinks = { website: null, instagram: null, x: null, youtube: null };
const notFound = () => new AppError(404, 'NOT_FOUND', 'El autor no existe');
const pageOf = (page: number) => ({ limit: AUTHOR_PAGE_SIZE, offset: (page - 1) * AUTHOR_PAGE_SIZE });

async function comicsPage(author: AuthorRow, page: number): Promise<{ total: number; comics: ComicCardDto[] }> {
  const { limit, offset } = pageOf(page);
  const [total, rows] = await Promise.all([authorsRepository.countPublicComics(pool, author), authorsRepository.listPublicComics(pool, author, limit, offset)]);
  return { total, comics: await Promise.all(rows.map(toComicCardDto)) };
}

// Solo las cuentas publican ilustraciones.
async function illustrationsPage(author: AuthorRow, page: number, viewer: User | null): Promise<{ total: number; illustrations: IllustrationDto[] }> {
  if (author.userId === null) return { total: 0, illustrations: [] };
  const { total, illustrations } = await illustrationsRepository.listPublicByUser(pool, author.userId, viewer?.id ?? null, pageOf(page));
  return { total, illustrations: await Promise.all(illustrations.map(toPublicDto)) };
}

// La ficha de ese slug si es pública: 404 si no existe o no tiene nada público. La de una cuenta suspendida también lo
// es (RN-15). La usan también los favoritos.
export async function requirePublicAuthor(slug: string): Promise<AuthorRow> {
  const author = await authorsRepository.findBySlug(pool, slug);
  if (!author || !(await authorsRepository.hasPublicContent(pool, author))) throw notFound();
  return author;
}

// GET /api/authors/:slug. Con la cuenta suspendida, sin bio ni enlaces.
export async function getAuthor(slug: string, viewer: User | null): Promise<AuthorPageDto> {
  const author = await requirePublicAuthor(slug);
  const [comics, illustrations] = await Promise.all([comicsPage(author, 1), illustrationsPage(author, 1, viewer)]);
  return {
    author: {
      slug: author.slug,
      name: author.name,
      kind: author.kind,
      bio: author.suspended ? null : author.bio,
      links: author.suspended ? NO_LINKS : author.links,
    },
    comics: comics.comics,
    comicsTotal: comics.total,
    illustrations: illustrations.illustrations,
    illustrationsTotal: illustrations.total,
  };
}

export async function listComics(slug: string, page: number): Promise<{ comics: ComicCardDto[] } & Paged> {
  const { comics, total } = await comicsPage(await requirePublicAuthor(slug), page);
  return { comics, page, pageSize: AUTHOR_PAGE_SIZE, total };
}

export async function listIllustrations(slug: string, page: number, viewer: User | null): Promise<{ illustrations: IllustrationDto[] } & Paged> {
  const { illustrations, total } = await illustrationsPage(await requirePublicAuthor(slug), page, viewer);
  return { illustrations, page, pageSize: AUTHOR_PAGE_SIZE, total };
}

// Valores de author-profile.html (title = nombre; sendPage lo escapa), con la misma comprobación que la API.
export async function getAuthorPage(slug: string): Promise<{ title: string }> {
  return { title: (await requirePublicAuthor(slug)).name };
}

// --- La propia ficha ---

// 403 para el admin, antes de validar el cuerpo.
export function requireOwnAuthor(user: User): void {
  if (!canEditOwnAuthor(user)) throw new AppError(403, 'FORBIDDEN', 'Un administrador no tiene ficha de autor');
}

async function ownDto(author: AuthorRow | null): Promise<OwnAuthorDto> {
  if (!author) return { slug: null, published: false, bio: null, links: NO_LINKS };
  return { slug: author.slug, published: await authorsRepository.hasPublicContent(pool, author), bio: author.bio, links: author.links };
}

export async function getOwnAuthor(user: User): Promise<OwnAuthorDto> {
  return ownDto(await authorsRepository.findByUserId(pool, user.id));
}

// Solo se guarda y se audita lo que cambia (author.update, en la transacción del cambio); sin cambios, ni escribe ni audita.
async function applyChanges(client: Queryable, actor: User, author: AuthorRow, input: AdminAuthorInput, ctx: RequestContext): Promise<void> {
  const current = { kind: author.kind, bio: author.bio, ...author.links };
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const field of ['kind', 'bio', ...AUTHOR_LINK_FIELDS] as const) {
    if (input[field] === undefined || input[field] === current[field]) continue;
    before[field] = current[field];
    after[field] = input[field];
  }
  if (Object.keys(after).length === 0) return;
  await authorsRepository.updateFields(client, author.id, after);
  await audit.record(client, { action: 'author.update', actorId: actor.id, entityType: 'authors', entityId: String(author.id), before, after, ...ctx });
}

// PATCH /api/me/author: crea la ficha si falta (el alta no tiene acción de auditoría propia).
export async function updateOwnAuthor(user: User, input: AuthorInput, ctx: RequestContext): Promise<OwnAuthorDto> {
  await withTransaction(async (client) => {
    await authorsRepository.ensureAccountAuthor(client, user.id);
    const author = (await authorsRepository.findByUserId(client, user.id, true))!;
    await applyChanges(client, user, author, input, ctx);
  });
  return getOwnAuthor(user);
}

// --- Admin (requireAdmin va en el router de /api/admin) ---

const adminDto = (row: AuthorRow): AdminAuthorDto => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  kind: row.kind,
  isAccount: row.userId !== null,
  bio: row.bio,
  links: row.links,
});

export async function listForAdmin(page: number): Promise<{ authors: AdminAuthorDto[] } & Paged> {
  const { total, authors } = await authorsRepository.listAll(pool, ADMIN_PAGE_SIZE, (page - 1) * ADMIN_PAGE_SIZE);
  return { authors: authors.map(adminDto), page, pageSize: ADMIN_PAGE_SIZE, total };
}

// PATCH /api/admin/authors/:id: 404 si no existe; 409 si cambia el tipo de una ficha de cuenta.
export async function updateAsAdmin(admin: User, id: number, input: AdminAuthorInput, ctx: RequestContext): Promise<AdminAuthorDto> {
  return withTransaction(async (client) => {
    const author = await authorsRepository.findByIdForUpdate(client, id);
    if (!author) throw notFound();
    if (input.kind !== undefined && !canChangeAuthorKind(admin, author)) {
      throw new AppError(409, 'CONFLICT', 'El tipo solo se cambia en las fichas de crédito, no en las de una cuenta');
    }
    await applyChanges(client, admin, author, input, ctx);
    return adminDto((await authorsRepository.findByIdForUpdate(client, id))!);
  });
}
