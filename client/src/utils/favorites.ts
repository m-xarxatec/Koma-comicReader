import type { FavoriteAuthorDto, FavoriteDto } from '../services/favorites.js';
import { countLabel } from './catalog.js';

// Corazones y favoritos (1-dic): reglas puras, sin DOM. FAVORITES_PAGE_SIZE duplica de forma explícita config/limits.ts
// (tests/unit/client-favorites.test.ts comprueba que coinciden).

export const FAVORITES_PAGE_SIZE = 24;

export function toggledFavorite({ favorites, favorited }: FavoriteDto): FavoriteDto {
  return { favorites: Math.max(0, favorites + (favorited ? -1 : 1)), favorited: !favorited };
}

export const favoriteName = (title: string) => `Me gusta: ${title}`;
export const favoriteCount = (favorites: number) => favorites.toLocaleString('es-ES');

// Sin sesión: entrar y volver a la misma página, con su consulta y su fragmento.
export function loginHref({ pathname, search, hash }: { pathname: string; search: string; hash: string }): string {
  return `/entrar?${new URLSearchParams({ next: `${pathname}${search}${hash}` }).toString()}`;
}

// Pestaña a la que lleva una tecla (patrón tabs de la APG); null si la tecla no es de las pestañas.
export function tabAfter(key: string, index: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight': return (index + 1) % count;
    case 'ArrowLeft': return (index - 1 + count) % count;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return null;
  }
}

// Páginas que pide «Ver más». Al quitar favoritos los siguientes se corren hacia delante: con una página a medias se
// vuelve a pedir, y la siguiente para completar; lo repetido lo descarta mergeBy.
export function pagesAfter(shown: number): number[] {
  const page = Math.floor(shown / FAVORITES_PAGE_SIZE) + 1;
  return shown % FAVORITES_PAGE_SIZE === 0 ? [page] : [page, page + 1];
}

// Elemento que recibe el foco al quitar el de esa posición: el que ocupa su sitio o, si era el último, el anterior.
export function indexAfterRemoval(removed: number, left: number): number | null {
  return left === 0 ? null : Math.min(removed, left - 1);
}

export function authorTotals({ comicsTotal, illustrationsTotal }: Pick<FavoriteAuthorDto, 'comicsTotal' | 'illustrationsTotal'>): string {
  return `${countLabel(comicsTotal)} · ${illustrationsTotal} ${illustrationsTotal === 1 ? 'ilustración' : 'ilustraciones'}`;
}
