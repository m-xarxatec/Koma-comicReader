import type { ComicCardDto } from '../components/comic-card.js';
import { createFavorite, favoriteButton, illustrationFavorite, loadFavorite } from '../components/favorite-button.js';
import { setBusy, setUpGallery, type Batch } from '../components/gallery.js';
import { homeCard } from '../components/home-cover.js';
import { illustrationTile } from '../components/illustration-board.js';
import { setUpIllustrationDetail } from '../components/illustration-detail.js';
import type { ApiResult } from '../services/api.js';
import { getAuthor, getAuthorComics, getAuthorIllustrations, type PublicAuthorDto } from '../services/authors.js';
import { authorFavoritePath } from '../services/favorites.js';
import type { IllustrationDto } from '../services/illustrations.js';
import { AUTHOR_PAGE_SIZE, authorInitial, authorKindLabel, authorLinks } from '../utils/authors.js';
import { hasMorePages, mergeBy } from '../utils/catalog.js';

// Ficha de autor (/autores/:slug, 1-dic). El servidor ya comprobó que existe y puso el nombre en el <h1>; el resto se
// pinta desde GET /api/authors/:slug con textContent. Obras e ilustraciones, de 24 en 24 con «Ver más», sin repetir.

const slug = decodeURIComponent(location.pathname.split('/')[2] ?? '');
const store = { loading: false };

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const status = byId<HTMLElement>('author-status');
const retry = byId<HTMLButtonElement>('author-retry');
const results = byId<HTMLElement>('author-results');

const openDetail = setUpIllustrationDetail({ showAuthor: false });

// --- Obras e ilustraciones: una sección con su cuadrícula, su número y «Ver más» ---

interface SectionOptions<T> {
  section: string; // id de la <section>
  prefix: string; // de los ids de su cuadrícula, estado y botón
  units: readonly [one: string, many: string];
  key: (item: T) => string;
  card: (item: T, index: number) => HTMLElement;
  fetchPage: (page: number) => Promise<ApiResult<Omit<Batch<T>, 'page'>>>;
}

// Devuelve la función que pinta la primera página (viene con la ficha). Vacía, la sección sigue oculta.
function setUpSection<T>({ section: id, prefix, units, key, card, fetchPage }: SectionOptions<T>): (first: Batch<T>) => void {
  const section = byId<HTMLElement>(id);
  const grid = byId<HTMLElement>(`${prefix}-grid`);
  const count = byId<HTMLElement>(`${prefix}-count`);
  const progress = byId<HTMLElement>(`${prefix}-status`);
  const more = byId<HTMLButtonElement>(`${prefix}-more`);
  if (!section || !grid || !progress || !more) return () => undefined;
  const gallery = setUpGallery<T>({ section, grid, status: progress, more }, {
    card,
    merge: (shown, items) => mergeBy(shown, items, key),
    hasMore: (page, total) => hasMorePages(page, total, AUTHOR_PAGE_SIZE),
    fetchNext: async (page) => {
      const result = await fetchPage(page);
      return result.ok ? { ok: true, data: { ...result.data, page } } : result;
    },
    onChange: (shown, total) => {
      if (count) count.textContent = `${total} ${total === 1 ? units[0] : units[1]}`;
      section.hidden = shown === 0;
    },
  });
  return gallery.show;
}

const showComics = setUpSection<ComicCardDto>({
  section: 'obras',
  prefix: 'author-comics',
  units: ['obra', 'obras'],
  key: (comic) => comic.slug,
  card: (comic, index) => homeCard(comic, index, { showAuthor: false }), // su propio nombre no se repite
  fetchPage: async (page) => {
    const result = await getAuthorComics(slug, page);
    return result.ok ? { ok: true, data: { items: result.data.comics, total: result.data.total } } : result;
  },
});

const showIllustrations = setUpSection<IllustrationDto>({
  section: 'ilustraciones',
  prefix: 'author-illustrations',
  units: ['ilustración', 'ilustraciones'],
  key: (illustration) => String(illustration.id),
  card: (illustration) =>
    illustrationTile(illustration, () => openDetail(illustration), {
      showAuthor: false,
      heart: favoriteButton(illustrationFavorite(illustration)),
    }),
  fetchPage: async (page) => {
    const result = await getAuthorIllustrations(slug, page);
    return result.ok ? { ok: true, data: { items: result.data.illustrations, total: result.data.total } } : result;
  },
});

// --- Cabecera ---

function renderAuthor(author: PublicAuthorDto): void {
  const kind = byId<HTMLElement>('author-kind');
  const bio = byId<HTMLElement>('author-bio');
  const list = byId<HTMLElement>('author-links');
  if (kind) {
    kind.textContent = authorKindLabel(author.kind);
    kind.hidden = false;
  }
  if (bio) {
    bio.textContent = author.bio ?? '';
    bio.hidden = author.bio === null;
  }
  const items = authorLinks(author.links).map(({ label, href }) => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'author-profile__link';
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow ugc';
    const notice = document.createElement('span');
    notice.className = 'visually-hidden';
    notice.textContent = ' (se abre en otra pestaña)';
    link.append(label, notice);
    item.append(link);
    return item;
  });
  list?.replaceChildren(...items);
  if (list) list.hidden = items.length === 0;
}

async function loadAuthor(): Promise<void> {
  if (store.loading) return;
  store.loading = true;
  results?.setAttribute('aria-busy', 'true');
  setBusy(retry, true);
  if (status) status.textContent = 'Cargando la ficha...';
  const result = await getAuthor(slug);
  setBusy(retry, false);
  const focused = retry !== null && document.activeElement === retry;
  // 404: dejó de tener algo público desde que se cargó la página; reintentar no lo arregla.
  if (retry) retry.hidden = result.ok || result.status === 404;
  if (status) status.textContent = result.ok ? '' : result.error.message;
  if (result.ok) {
    renderAuthor(result.data.author);
    showComics({ items: result.data.comics, total: result.data.comicsTotal, page: 1 });
    showIllustrations({ items: result.data.illustrations, total: result.data.illustrationsTotal, page: 1 });
  }
  if (focused && retry?.hidden) (results?.querySelector<HTMLElement>('section:not([hidden]) :is(a, button)') ?? status)?.focus({ preventScroll: true });
  results?.setAttribute('aria-busy', 'false');
  store.loading = false;
}

// Con el nombre del servidor: ni la inicial ni el hueco del corazón esperan a la API.
const name = document.querySelector('h1')?.textContent ?? '';
const avatar = byId<HTMLElement>('author-avatar');
if (avatar) avatar.textContent = authorInitial(name);
const favorite = createFavorite({ title: name, path: authorFavoritePath(slug), state: null });
byId<HTMLElement>('author-identity')?.append(favoriteButton(favorite, 'outline'));
void loadFavorite(favorite);
retry?.addEventListener('click', () => { void loadAuthor(); });
void loadAuthor();
