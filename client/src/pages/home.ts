import { comicCard, type ComicCardDto, type TagDto } from '../components/comic-card.js';
import { startHeroCarousel } from '../components/hero-carousel.js';
import { prepareCover } from '../components/home-cover.js';
import { api } from '../services/api.js';
import {
  CATALOG_PAGE_SIZE,
  catalogQueryString,
  queryProblem,
  readCatalogState,
  tagsProblem,
} from '../utils/catalog.js';
import { splitHome } from '../utils/hero.js';

interface CatalogPageDto {
  comics: ComicCardDto[];
  page: number;
  pageSize: number;
  total: number;
}

// Hero y «Más para leer» (antes «Tendencias»), solo en la primera página sin filtros: las 2 primeras obras van al
// carrusel del hero, con sus portadas sin loading="lazy" (primera pantalla), y las 4 siguientes a «Más para leer»,
// ya con loading="lazy" (utils/hero.ts; decisión del desarrollador, 18-nov).

const search = new URLSearchParams(location.search);
const store = { state: readCatalogState(search), loading: false };
const catalog = document.querySelector<HTMLElement>('#catalogo');
const message = document.querySelector<HTMLElement>('#catalog-message');
// Lo único que anuncian los lectores de pantalla (role="status"): una frase, no las 24 tarjetas.
const status = document.querySelector<HTMLElement>('#catalog-status');
const grid = document.querySelector<HTMLElement>('#catalog-grid');
const trending = document.querySelector<HTMLElement>('#tendencias');
const trendingGrid = document.querySelector<HTMLElement>('#trending-grid');
const genres = document.querySelector<HTMLElement>('#generos');
const genreGrid = document.querySelector<HTMLElement>('#genre-grid');
const genreFilters = document.querySelector<HTMLElement>('#genre-filters');
const pagination = document.querySelector<HTMLElement>('#catalog-pagination');
const filters = document.querySelector<HTMLDetailsElement>('#catalog-filters');
const queryInput = document.querySelector<HTMLInputElement>('#filtro-titulo');

function catalogLink(page: number): string {
  return `/${catalogQueryString({ ...store.state, page })}#catalogo`;
}

function scrollToCatalog(): void {
  if (location.hash === '#catalogo') requestAnimationFrame(() => catalog?.scrollIntoView());
}

// «Géneros populares» sale encima del catálogo: se espera para no empujarlo después de colocarlo. Si mientras tanto la
// persona se desplaza, no se mueve.
async function settleCatalogScroll(): Promise<void> {
  const listeners = new AbortController();
  let moved = false;
  for (const type of ['wheel', 'touchmove', 'keydown']) {
    addEventListener(type, () => { moved = true; }, { passive: true, signal: listeners.signal });
  }
  await popularGenres;
  listeners.abort();
  if (!moved) scrollToCatalog();
}

function announce(value: string): void {
  if (status) status.textContent = value;
}

function showMessage(value: string, action: 'retry' | 'all' | null = null): void {
  announce(value);
  if (!message) return;
  message.textContent = value;
  message.hidden = false;
  if (action === 'all') {
    const link = document.createElement('a');
    link.className = 'text-link';
    link.href = '/#catalogo';
    link.textContent = 'Ver todo el catálogo';
    message.append(document.createElement('br'), link);
  } else if (action === 'retry') {
    const button = document.createElement('button');
    button.className = 'button button--outline';
    button.type = 'button';
    button.textContent = 'Reintentar';
    button.addEventListener('click', () => { void loadCatalog(); });
    message.append(document.createElement('br'), button);
  }
}

function makeChoice(tag: TagDto): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'catalog-filters__choice';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.name = 'tags';
  input.value = tag.slug;
  input.checked = store.state.tags.includes(tag.slug);
  const name = document.createElement('span');
  name.textContent = tag.name;
  label.append(input, name);
  return label;
}

// El filtro empieza oculto en el HTML: sin JS, sin géneros o si /api/tags falla, no se ve vacío.
function renderFilters(tags: TagDto[]): void {
  if (!filters || !genreFilters) return;
  genreFilters.replaceChildren();
  // Solo géneros: para quien lee, género y temática se confunden (decisión del 3-nov). Las temáticas siguen
  // en las tarjetas y en la API.
  const genreTags = tags.filter((tag) => tag.type === 'genre');
  filters.hidden = genreTags.length === 0;
  genreFilters.append(...genreTags.map(makeChoice));
}

// «Géneros populares» (1-dic): en el orden de la API, una sola petición aparte del catálogo, que no la espera. Con fallo
// o sin géneros, la sección sigue oculta y no se avisa.
async function loadPopularGenres(): Promise<void> {
  const result = await api.get<{ tags: TagDto[] }>('/api/tags/popular');
  if (!result.ok || result.data.tags.length === 0 || !genres || !genreGrid) return;
  genreGrid.replaceChildren(...result.data.tags.map((tag) => {
    const link = document.createElement('a');
    link.className = 'genre-tile';
    link.href = `/${catalogQueryString({ q: '', tags: [tag.slug], page: 1 })}#catalogo`;
    link.textContent = tag.name;
    return link;
  }));
  genres.hidden = false;
}

function pageControl(label: string, page: number, available: boolean): HTMLElement {
  if (available) {
    const link = document.createElement('a');
    link.className = 'button button--outline';
    link.href = catalogLink(page);
    link.textContent = label;
    return link;
  }
  const disabled = document.createElement('span');
  disabled.className = 'button button--outline catalog-pagination__disabled';
  disabled.textContent = label;
  return disabled;
}

function renderPagination(total: number): void {
  if (!pagination) return;
  pagination.replaceChildren();
  const pages = Math.ceil(total / CATALOG_PAGE_SIZE);
  pagination.hidden = pages === 0;
  if (pages === 0) return;
  if (store.state.page > pages) {
    pagination.append(pageControl('Anterior', pages, true));
    return;
  }
  const current = document.createElement('span');
  current.className = 'catalog-pagination__current';
  current.textContent = `Página ${store.state.page} de ${pages}`;
  pagination.append(
    pageControl('Anterior', store.state.page - 1, store.state.page > 1),
    current,
    pageControl('Siguiente', store.state.page + 1, store.state.page < pages),
  );
}

function homeCard(comic: ComicCardDto, index: number, compact = false): HTMLElement {
  const card = comicCard(comic, index);
  const cover = card.querySelector<HTMLElement>('.comic-card__cover');
  if (cover) {
    prepareCover(cover, comic.title);
    cover.classList.toggle('home-cover--compact', compact);
  }
  return card;
}

function renderComics(data: CatalogPageDto): void {
  if (!grid || !trending || !trendingGrid || !message) return;
  grid.replaceChildren(...data.comics.map((comic, index) => homeCard(comic, index)));
  const isFirstUnfiltered = !store.state.q && store.state.tags.length === 0 && store.state.page === 1;
  const { hero, shelf } = splitHome(data.comics);
  if (isFirstUnfiltered) startHeroCarousel(hero);
  trending.hidden = !isFirstUnfiltered || shelf.length === 0;
  trendingGrid.replaceChildren(...(trending.hidden ? [] : shelf.map((comic, index) => homeCard(comic, index + hero.length, true))));
  if (data.comics.length === 0) {
    const pages = Math.ceil(data.total / CATALOG_PAGE_SIZE);
    showMessage(data.total > 0
      ? store.state.page > pages
        ? `Esa página no existe: el catálogo tiene ${pages} ${pages === 1 ? 'página' : 'páginas'}`
        : 'No hay obras en esta página'
      : store.state.q || store.state.tags.length > 0
        ? 'No hay obras que coincidan con tu búsqueda'
        : 'Todavía no hay obras publicadas', 'all');
  } else {
    message.hidden = true;
    message.textContent = '';
    const pages = Math.ceil(data.total / CATALOG_PAGE_SIZE);
    announce(`${data.total} ${data.total === 1 ? 'obra' : 'obras'}; página ${store.state.page} de ${pages}`);
  }
  renderPagination(data.total);
}

async function loadCatalog(): Promise<void> {
  if (store.loading || !catalog) return;
  store.loading = true;
  catalog.setAttribute('aria-busy', 'true');
  if (pagination) pagination.hidden = true;
  if (trending) trending.hidden = true;
  grid?.replaceChildren();
  showMessage('Cargando catálogo...');
  if (queryInput) queryInput.value = store.state.q;
  if (filters) filters.open = Boolean(store.state.q || store.state.tags.length);

  const problem = search.getAll('q').length > 1
    ? 'La búsqueda debe ser un único texto'
    : queryProblem(store.state.q) ?? tagsProblem(search.getAll('tags').join(','));
  const tagsRequest = api.get<{ tags: TagDto[] }>('/api/tags');
  const comicsRequest = problem ? null : api.get<CatalogPageDto>(`/api/comics${catalogQueryString(store.state)}`);
  const tagsResult = await tagsRequest;
  const comicsResult = comicsRequest ? await comicsRequest : null;
  if (tagsResult.ok) renderFilters(tagsResult.data.tags);

  if (problem) {
    showMessage(problem, 'all');
  } else if (!tagsResult.ok) {
    showMessage(tagsResult.error.message, 'retry');
  } else if (comicsResult && !comicsResult.ok) {
    showMessage(comicsResult.error.message, 'retry');
  } else if (comicsResult?.ok) {
    renderComics(comicsResult.data);
  }
  catalog.setAttribute('aria-busy', 'false');
  store.loading = false;
  await settleCatalogScroll();
}

// Una sola petición, también al reintentar; nunca rechaza.
const popularGenres = loadPopularGenres().catch(() => undefined);
void loadCatalog();
