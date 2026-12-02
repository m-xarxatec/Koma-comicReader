import { FAVORITES_PAGE_SIZE } from '../../config/limits.js';
import { pool } from '../../db/pool.js';
import * as authorsRepository from '../authors/authors.repository.js';
import { requirePublicAuthor } from '../authors/authors.service.js';
import * as comicsRepository from '../comics/comics.repository.js';
import { requirePublicComic, toComicCardDto, type ComicCardDto } from '../comics/comics.service.js';
import * as illustrationsRepository from '../illustrations/illustrations.repository.js';
import { requirePublicIllustration, toPublicDto, type IllustrationDto } from '../illustrations/illustrations.service.js';
import type { User } from '../users/users.repository.js';
import * as favoritesRepository from './favorites.repository.js';
import type { FavoriteAuthorRow, FavoriteKind, FavoriteState } from './favorites.repository.js';

// Corazones y favoritos (1-dic). Da corazón cualquier cuenta activa (requireAuth), también el admin y también a lo
// propio. Sin auditoría: no es una acción sensible. Nunca sale quién ha dado un corazón.

// Campos explícitos, como en todos los DTO.
export interface FavoriteDto {
  favorites: number;
  favorited: boolean;
}

export interface FavoriteAuthorDto {
  slug: string;
  name: string;
  kind: 'person' | 'publisher';
  comicsTotal: number;
  illustrationsTotal: number;
}

interface Paged {
  page: number;
  pageSize: number;
  total: number;
}

// Qué recibe el corazón: cómo se busca su id si es público (404 o 410 si no, con la comprobación de su módulo) y en
// cualquier estado (null si no existe).
interface Target {
  kind: FavoriteKind;
  publicId: () => Promise<number>;
  anyId: () => Promise<number | null>;
}

export const comicTarget = (slug: string): Target => ({
  kind: 'comic',
  publicId: async () => (await requirePublicComic(slug)).id,
  anyId: async () => (await comicsRepository.findComicRefBySlug(pool, slug))?.id ?? null,
});

export const illustrationTarget = (id: number): Target => ({
  kind: 'illustration',
  publicId: async () => (await requirePublicIllustration(id)).id,
  anyId: async () => (await illustrationsRepository.findState(pool, id))?.id ?? null,
});

export const authorTarget = (slug: string): Target => ({
  kind: 'author',
  publicId: async () => (await requirePublicAuthor(slug)).id,
  anyId: async () => (await authorsRepository.findBySlug(pool, slug))?.id ?? null,
});

async function stateOf(target: Target, id: number, user: User | null): Promise<FavoriteDto> {
  const state: FavoriteState = await favoritesRepository.findState(pool, target.kind, id, user?.id ?? null);
  return { favorites: state.favorites, favorited: state.favorited };
}

export async function getFavorite(target: Target, user: User | null): Promise<FavoriteDto> {
  return stateOf(target, await target.publicId(), user);
}

export async function addFavorite(target: Target, user: User): Promise<FavoriteDto> {
  const id = await target.publicId();
  await favoritesRepository.add(pool, target.kind, id, user.id);
  return stateOf(target, id, user);
}

// Un corazón ya puesto se quita aunque el objetivo haya dejado de ser público; sin él, los mismos 404 y 410 que al darlo.
export async function removeFavorite(target: Target, user: User): Promise<FavoriteDto> {
  const id = await target.anyId();
  if (id !== null && (await favoritesRepository.remove(pool, target.kind, id, user.id))) return stateOf(target, id, user);
  return getFavorite(target, user);
}

// --- Listas propias ---

const offsetOf = (page: number) => (page - 1) * FAVORITES_PAGE_SIZE;
const paged = (page: number, total: number): Paged => ({ page, pageSize: FAVORITES_PAGE_SIZE, total });

const toAuthorDto = (row: FavoriteAuthorRow): FavoriteAuthorDto => ({
  slug: row.slug,
  name: row.name,
  kind: row.kind,
  comicsTotal: row.comicsTotal,
  illustrationsTotal: row.illustrationsTotal,
});

export async function listComics(user: User, page: number): Promise<{ comics: ComicCardDto[] } & Paged> {
  const { total, comics } = await favoritesRepository.listComics(pool, user.id, FAVORITES_PAGE_SIZE, offsetOf(page));
  return { comics: await Promise.all(comics.map(toComicCardDto)), ...paged(page, total) };
}

export async function listIllustrations(user: User, page: number): Promise<{ illustrations: IllustrationDto[] } & Paged> {
  const { total, illustrations } = await illustrationsRepository.listFavorites(pool, user.id, { limit: FAVORITES_PAGE_SIZE, offset: offsetOf(page) });
  return { illustrations: await Promise.all(illustrations.map(toPublicDto)), ...paged(page, total) };
}

export async function listAuthors(user: User, page: number): Promise<{ authors: FavoriteAuthorDto[] } & Paged> {
  const { total, authors } = await favoritesRepository.listAuthors(pool, user.id, FAVORITES_PAGE_SIZE, offsetOf(page));
  return { authors: authors.map(toAuthorDto), ...paged(page, total) };
}
