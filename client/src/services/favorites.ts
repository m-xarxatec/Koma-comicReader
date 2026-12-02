import type { ComicCardDto } from '../components/comic-card.js';
import type { PageDto } from './admin.js';
import { api } from './api.js';
import type { AuthorKind } from './authors.js';
import type { IllustrationDto } from './illustrations.js';

// Corazones y favoritos (docs/plan_mvp.md, «Corazones y favoritos (1-dic)»). Duplicado explícito de los DTO del servidor
// (modules/favorites/favorites.service.ts).

export interface FavoriteDto {
  favorites: number; // todas las cuentas
  favorited: boolean; // quien consulta
}

export interface FavoriteAuthorDto {
  slug: string;
  name: string;
  kind: AuthorKind;
  comicsTotal: number;
  illustrationsTotal: number;
}

export const comicFavoritePath = (slug: string) => `/api/comics/${encodeURIComponent(slug)}/favorite`;
export const authorFavoritePath = (slug: string) => `/api/authors/${encodeURIComponent(slug)}/favorite`;
export const illustrationFavoritePath = (id: number) => `/api/illustrations/${id}/favorite`;

export const getFavorite = (path: string) => api.get<FavoriteDto>(path); // las ilustraciones lo traen en su DTO
export const setFavorite = (path: string, favorited: boolean) => (favorited ? api.put<FavoriteDto>(path) : api.delete<FavoriteDto>(path));

// Los favoritos propios.
export const getFavoriteAuthors = (page: number) => api.get<PageDto & { authors: FavoriteAuthorDto[] }>(`/api/me/favorites/authors?page=${page}`);
export const getFavoriteIllustrations = (page: number) =>
  api.get<PageDto & { illustrations: IllustrationDto[] }>(`/api/me/favorites/illustrations?page=${page}`);
export const getFavoriteComics = (page: number) => api.get<PageDto & { comics: ComicCardDto[] }>(`/api/me/favorites/comics?page=${page}`);
