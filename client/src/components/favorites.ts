import type { ApiResult } from '../services/api.js';
import {
  authorFavoritePath,
  comicFavoritePath,
  getFavoriteAuthors,
  getFavoriteComics,
  getFavoriteIllustrations,
  type FavoriteAuthorDto,
} from '../services/favorites.js';
import type { IllustrationDto } from '../services/illustrations.js';
import { authorHref, authorInitial, authorKindLabel } from '../utils/authors.js';
import { hasMorePages, mergeBy } from '../utils/catalog.js';
import { authorTotals, FAVORITES_PAGE_SIZE, indexAfterRemoval, pagesAfter, tabAfter } from '../utils/favorites.js';
import type { ComicCardDto } from './comic-card.js';
import { createFavorite, favoriteButton, illustrationFavorite, type Favorite } from './favorite-button.js';
import { setUpGallery, type Gallery } from './gallery.js';
import { homeCard } from './home-cover.js';
import { illustrationTile } from './illustration-board.js';
import { setUpIllustrationDetail } from './illustration-detail.js';

// «Favoritos» de /perfil (1-dic; favorites.css): autores, ilustraciones y obras en tres pestañas (patrón tabs de la APG),
// cada una con su galería, que carga al abrirse. Al quitar un corazón, lo suyo sale de la lista cuando el servidor lo confirma.

const LIKED = { favorites: 1, favorited: true };

interface Page<T> {
  items: readonly T[];
  total: number;
}

interface PanelOptions<T> {
  name: string; // del panel: favorites-panel-<name>
  loadingText: string;
  key: (item: T) => string;
  title: (item: T) => string;
  card: (item: T, index: number) => HTMLElement;
  fetchPage: (page: number) => Promise<ApiResult<Page<T>>>;
}

interface Panel<T> {
  gallery: Gallery<T>;
  remove: (item: T) => void;
}

function setUpPanel<T>({ name, loadingText, key, title, card, fetchPage }: PanelOptions<T>): Panel<T> | null {
  const section = document.querySelector<HTMLElement>(`#favorites-panel-${name}`);
  const grid = section?.querySelector<HTMLElement>('[data-favorites-grid]');
  const status = section?.querySelector<HTMLElement>('[data-favorites-status]');
  const empty = section?.querySelector<HTMLElement>('[data-favorites-empty]');
  const more = section?.querySelector<HTMLButtonElement>('[data-favorites-more]');
  if (!section || !grid || !status || !empty || !more) return null;

  const removed = new Set<string>(); // una página pedida antes de quitarlos no los devuelve a la lista
  let left = { shown: 0, total: 0 };
  const gallery = setUpGallery<T>({ section, grid, status, more }, {
    loadingText,
    card,
    merge: (shown, items) => mergeBy(shown, items.filter((item) => !removed.has(key(item))), key),
    hasMore: (page, total) => hasMorePages(page, total, FAVORITES_PAGE_SIZE),
    fetchNext: async (_page, shown) => {
      const items: T[] = [];
      let last = { total: 0, page: 0 };
      for (const page of pagesAfter(shown)) {
        const result = await fetchPage(page);
        if (!result.ok) return result;
        items.push(...result.data.items);
        last = { total: result.data.total, page };
        if (!hasMorePages(page, last.total, FAVORITES_PAGE_SIZE)) break;
      }
      return { ok: true, data: { items, ...last } };
    },
    onChange: (shown, total) => {
      left = { shown, total };
      empty.hidden = shown > 0 || total > 0;
    },
  });

  return {
    gallery,
    remove: (item) => {
      const index = [...grid.children].findIndex((node) => node.contains(document.activeElement));
      removed.add(key(item));
      gallery.remove(item);
      status.textContent = `«${title(item)}» ya no está en tus favoritos.`;
      // Solo si el foco estaba en lo que se quita: al vecino, al enlace de la lista vacía o a la frase de estado.
      if (index !== -1 && !grid.contains(document.activeElement)) {
        const next = indexAfterRemoval(index, grid.children.length);
        const target = next === null ? empty.querySelector<HTMLElement>('a') : grid.children[next]?.querySelector<HTMLElement>('a, button');
        (next === null && empty.hidden ? status : (target ?? status)).focus();
      }
      if (left.shown === 0 && left.total > 0) void gallery.load();
    },
  };
}

// --- Las tres listas ---

// Corazón de una tarjeta de la lista (sin número: estas listas no lo traen): al quitarlo, sale de ella.
function removableHeart(favorite: Favorite, remove: () => void, modifier?: 'overlay'): HTMLButtonElement {
  favorite.onSaved = ({ favorited }) => {
    if (!favorited) remove();
  };
  return favoriteButton(favorite, modifier, false);
}

function authorCard(author: FavoriteAuthorDto, heart: HTMLElement): HTMLLIElement {
  const item = document.createElement('li');
  item.className = 'favorites__author';
  const avatar = document.createElement('span');
  avatar.className = 'favorites__avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = authorInitial(author.name);
  const body = document.createElement('div');
  body.className = 'favorites__author-body';
  const name = document.createElement('h3');
  name.className = 'favorites__author-name';
  const link = document.createElement('a');
  link.className = 'favorites__author-link';
  link.href = authorHref(author.slug);
  link.textContent = author.name;
  name.append(link);
  const kind = document.createElement('p');
  kind.className = 'favorites__author-meta';
  kind.textContent = authorKindLabel(author.kind);
  const totals = document.createElement('p');
  totals.className = 'favorites__author-meta';
  totals.textContent = authorTotals(author);
  body.append(name, kind, totals);
  item.append(avatar, body, heart);
  return item;
}

function setUpAuthors(): Panel<FavoriteAuthorDto> | null {
  const panel = setUpPanel<FavoriteAuthorDto>({
    name: 'authors',
    loadingText: 'Cargando tus autores...',
    key: (author) => author.slug,
    title: (author) => author.name,
    card: (author) => {
      const favorite = createFavorite({ title: author.name, path: authorFavoritePath(author.slug), state: LIKED });
      return authorCard(author, removableHeart(favorite, () => panel?.remove(author)));
    },
    fetchPage: async (page) => {
      const result = await getFavoriteAuthors(page);
      return result.ok ? { ok: true, data: { items: result.data.authors, total: result.data.total } } : result;
    },
  });
  return panel;
}

function setUpIllustrations(): Panel<IllustrationDto> | null {
  // Con su detalle abierto, la ilustración no sale de la lista hasta cerrarlo: ahí se puede volver a dar el corazón.
  let viewing: IllustrationDto | null = null;
  const removeIfUnliked = (illustration: IllustrationDto) => {
    const favorite = illustrationFavorite(illustration);
    if (!favorite.saving && favorite.state?.favorited === false && viewing !== illustration) panel?.remove(illustration);
  };
  const openDetail = setUpIllustrationDetail({
    onClose: (illustration) => {
      viewing = null;
      removeIfUnliked(illustration);
    },
  });
  const panel = setUpPanel<IllustrationDto>({
    name: 'illustrations',
    loadingText: 'Cargando tus ilustraciones favoritas...',
    key: (illustration) => String(illustration.id),
    title: (illustration) => illustration.title,
    card: (illustration) => {
      const favorite = illustrationFavorite(illustration);
      favorite.onSaved = () => removeIfUnliked(illustration);
      const open = () => {
        viewing = illustration;
        openDetail(illustration);
      };
      return illustrationTile(illustration, open, { heart: favoriteButton(favorite) });
    },
    fetchPage: async (page) => {
      const result = await getFavoriteIllustrations(page);
      return result.ok ? { ok: true, data: { items: result.data.illustrations, total: result.data.total } } : result;
    },
  });
  return panel;
}

function setUpComics(): Panel<ComicCardDto> | null {
  const panel = setUpPanel<ComicCardDto>({
    name: 'comics',
    loadingText: 'Cargando tus obras...',
    key: (comic) => comic.slug,
    title: (comic) => comic.title,
    card: (comic, index) => {
      const favorite = createFavorite({ title: comic.title, path: comicFavoritePath(comic.slug), state: LIKED });
      const card = homeCard(comic, index);
      card.append(removableHeart(favorite, () => panel?.remove(comic), 'overlay')); // hermano del enlace, sobre la portada
      return card;
    },
    fetchPage: async (page) => {
      const result = await getFavoriteComics(page);
      return result.ok ? { ok: true, data: { items: result.data.comics, total: result.data.total } } : result;
    },
  });
  return panel;
}

// --- Pestañas ---

// Arranca la sección (id="favoritos"): la muestra y carga «Autores», la primera pestaña. Resuelve con su título cuando
// está pintada, para que la página pueda llevarle el foco.
export async function setUpFavorites(): Promise<HTMLElement | null> {
  const section = document.querySelector<HTMLElement>('#favoritos');
  const title = document.querySelector<HTMLElement>('#favorites-title');
  const tabs = [...(section?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])];
  const panels = [...(section?.querySelectorAll<HTMLElement>('[role="tabpanel"]') ?? [])];
  const galleries = [setUpAuthors(), setUpIllustrations(), setUpComics()].map((panel) => panel?.gallery ?? null); // en el orden del HTML
  if (!section || !title || tabs.length !== galleries.length || panels.length !== galleries.length) return null;

  async function select(index: number): Promise<void> {
    tabs.forEach((tab, at) => {
      tab.setAttribute('aria-selected', String(at === index));
      tab.tabIndex = at === index ? 0 : -1;
    });
    panels.forEach((panel, at) => {
      panel.hidden = at !== index;
    });
    const gallery = galleries[index];
    if (gallery && !gallery.started()) await gallery.load();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => void select(index));
    tab.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      const next = tabAfter(event.key, index, tabs.length);
      if (next === null) return;
      event.preventDefault();
      tabs[next]?.focus();
      void select(next);
    });
  });
  section.hidden = false;
  await select(0);
  return title;
}
