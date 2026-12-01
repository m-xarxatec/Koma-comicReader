import type { ComicCardDto } from '../components/comic-card.js';
import { homeCard } from '../components/home-cover.js';
import { illustrationTile } from '../components/illustration-board.js';
import { setUpIllustrationDetail } from '../components/illustration-detail.js';
import type { ApiResult } from '../services/api.js';
import { getAuthor, getAuthorComics, getAuthorIllustrations, type PublicAuthorDto } from '../services/authors.js';
import type { IllustrationDto } from '../services/illustrations.js';
import { AUTHOR_PAGE_SIZE, authorInitial, authorKindLabel, authorLinks } from '../utils/authors.js';
import { hasMorePages, mergeBy, progressLabel } from '../utils/catalog.js';

// Ficha de autor (/autores/:slug, 1-dic). El servidor ya comprobó que existe y puso el nombre en el <h1>; el resto se
// pinta desde GET /api/authors/:slug con textContent. Obras e ilustraciones, de 24 en 24 con «Ver más», sin repetir.

const slug = decodeURIComponent(location.pathname.split('/')[2] ?? '');
const store = { loading: false };

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const status = byId<HTMLElement>('author-status');
const retry = byId<HTMLButtonElement>('author-retry');
const results = byId<HTMLElement>('author-results');

const openDetail = setUpIllustrationDetail({ showAuthor: false });

// aria-disabled y no disabled: el botón que se acaba de pulsar no pierde el foco durante la carga.
function setBusy(button: HTMLButtonElement | null, busy: boolean): void {
  if (busy) button?.setAttribute('aria-disabled', 'true');
  else button?.removeAttribute('aria-disabled');
}

// --- Obras e ilustraciones: una sección con su cuadrícula, su número y «Ver más» ---

interface Batch<T> {
  items: readonly T[];
  total: number;
}

interface GalleryOptions<T> {
  section: string; // id de la <section>
  prefix: string; // de los ids de su cuadrícula, estado y botón
  units: readonly [one: string, many: string];
  key: (item: T) => string;
  card: (item: T, index: number) => HTMLElement;
  fetchPage: (page: number) => Promise<ApiResult<Batch<T>>>;
}

// Devuelve la función que pinta la primera página (viene con la ficha). Vacía, la sección sigue oculta.
function setUpGallery<T>(options: GalleryOptions<T>): (first: Batch<T>) => void {
  const section = byId<HTMLElement>(options.section);
  const grid = byId<HTMLElement>(`${options.prefix}-grid`);
  const count = byId<HTMLElement>(`${options.prefix}-count`);
  const progress = byId<HTMLElement>(`${options.prefix}-status`);
  const more = byId<HTMLButtonElement>(`${options.prefix}-more`);
  const gallery = { loading: false, page: 0, shown: [] as readonly T[] };

  const say = (text: string) => {
    if (progress) progress.textContent = text;
  };

  // Devuelve las tarjetas nuevas.
  function render({ items, total }: Batch<T>): HTMLElement[] {
    const { all, added } = mergeBy(gallery.shown, items, options.key);
    const cards = added.map((item, index) => options.card(item, gallery.shown.length + index));
    gallery.shown = all;
    gallery.page += 1;
    grid?.append(...cards);
    const shownTotal = Math.max(all.length, total);
    if (count) count.textContent = `${shownTotal} ${shownTotal === 1 ? options.units[0] : options.units[1]}`;
    if (section) section.hidden = all.length === 0;
    const remaining = items.length > 0 && hasMorePages(gallery.page, total, AUTHOR_PAGE_SIZE);
    if (more) {
      more.textContent = 'Ver más';
      more.hidden = !remaining;
    }
    say(remaining || gallery.page > 1 ? progressLabel(all.length, total) : '');
    return cards;
  }

  more?.addEventListener('click', async () => {
    if (gallery.loading) return;
    gallery.loading = true;
    setBusy(more, true);
    section?.setAttribute('aria-busy', 'true');
    more.textContent = 'Cargando...';
    say('Cargando más...');
    const result = await options.fetchPage(gallery.page + 1);
    setBusy(more, false);
    if (result.ok) {
      const focused = document.activeElement === more;
      const cards = render(result.data);
      // Solo si el foco sigue en el botón: pasa a lo primero nuevo o, si ya no queda nada, a la frase de estado.
      if (focused && (cards.length > 0 || more.hidden)) (cards[0]?.querySelector<HTMLElement>('a, button') ?? progress)?.focus({ preventScroll: true });
    } else {
      say(result.error.message);
      more.textContent = 'Reintentar';
    }
    section?.setAttribute('aria-busy', 'false');
    gallery.loading = false;
  });

  return render;
}

const showComics = setUpGallery<ComicCardDto>({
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

const showIllustrations = setUpGallery<IllustrationDto>({
  section: 'ilustraciones',
  prefix: 'author-illustrations',
  units: ['ilustración', 'ilustraciones'],
  key: (illustration) => String(illustration.id),
  card: (illustration) => illustrationTile(illustration, () => openDetail(illustration), { showAuthor: false }),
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
    showComics({ items: result.data.comics, total: result.data.comicsTotal });
    showIllustrations({ items: result.data.illustrations, total: result.data.illustrationsTotal });
  }
  if (focused && retry?.hidden) (results?.querySelector<HTMLElement>('section:not([hidden]) :is(a, button)') ?? status)?.focus({ preventScroll: true });
  results?.setAttribute('aria-busy', 'false');
  store.loading = false;
}

// Con el nombre del servidor: la inicial no espera a la API.
const avatar = byId<HTMLElement>('author-avatar');
if (avatar) avatar.textContent = authorInitial(document.querySelector('h1')?.textContent ?? '');
retry?.addEventListener('click', () => { void loadAuthor(); });
void loadAuthor();
