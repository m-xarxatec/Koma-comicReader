import type { ComicCardDto } from '../components/comic-card.js';
import type { PageDto } from './admin.js';
import { api } from './api.js';
import type { IllustrationDto } from './illustrations.js';

// Fichas de autor (docs/plan_mvp.md, «Fichas de autor (1-dic)»). Duplicado explícito de los DTO del servidor
// (modules/authors/authors.service.ts).

export type AuthorKind = 'person' | 'publisher';

export interface AuthorLinks {
  website: string | null;
  instagram: string | null;
  x: string | null;
  youtube: string | null;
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
  published: boolean; // tiene algo público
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

// Cuerpo de los PATCH: '' borra el campo.
export type AuthorInput = { bio: string } & Record<keyof AuthorLinks, string>;

const path = (slug: string) => `/api/authors/${encodeURIComponent(slug)}`;

export const getAuthor = (slug: string) => api.get<AuthorPageDto>(path(slug));
export const getAuthorComics = (slug: string, page: number) =>
  api.get<PageDto & { comics: ComicCardDto[] }>(`${path(slug)}/comics?page=${page}`);
export const getAuthorIllustrations = (slug: string, page: number) =>
  api.get<PageDto & { illustrations: IllustrationDto[] }>(`${path(slug)}/illustrations?page=${page}`);

export const getOwnAuthor = () => api.get<{ author: OwnAuthorDto }>('/api/me/author');
export const saveOwnAuthor = (input: AuthorInput) => api.patch<{ author: OwnAuthorDto }>('/api/me/author', input);

export const listAuthors = (page: number) => api.get<PageDto & { authors: AdminAuthorDto[] }>(`/api/admin/authors?page=${page}`);
// `kind`, solo en las fichas importadas (409 en las de cuenta).
export const saveAuthor = (id: number, input: AuthorInput & { kind?: AuthorKind }) =>
  api.patch<{ author: AdminAuthorDto }>(`/api/admin/authors/${id}`, input);
