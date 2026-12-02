import type { ComicCardDto, TagDto } from '../components/comic-card.js';
import { homeCard } from '../components/home-cover.js';
import { api } from '../services/api.js';
import {
  CATALOG_GENRES_FOLDED,
  catalogQueryString,
  foldGenres,
  countLabel,
  hasMorePages,
  mergeBySlug,
  progressLabel,
  queryProblem,
  readCatalogState,
  tagsProblem,
} from '../utils/catalog.js';

interface CatalogPageDto {
  comics: ComicCardDto[];
  page: number;
  pageSize: number;
  total: number;
}

// Catálogo completo (CU-01, 1-dic): el filtro vive en la URL (q y tags) y «Ver más» añade debajo las 24 siguientes. La
// página de la URL (enlaces antiguos) no se usa: siempre se empieza por la primera.

const search = new URLSearchParams(location.search);
const { q, tags } = readCatalogState(search);
const filtered = q !== '' || tags.length > 0;
const store = { loading: false, page: 0, comics: [] as ComicCardDto[] };

const results = document.querySelector<HTMLElement>('#catalog-results');
const grid = document.querySelector<HTMLElement>('#catalog-grid');
const status = document.querySelector<HTMLElement>('#catalog-status');
const counter = document.querySelector<HTMLElement>('#catalog-count');
const more = document.querySelector<HTMLButtonElement>('#catalog-more');
const retry = document.querySelector<HTMLButtonElement>('#catalog-retry');
const clear = document.querySelector<HTMLElement>('#catalog-clear');
const queryInput = document.querySelector<HTMLInputElement>('#filtro-titulo');
const genreGroup = document.querySelector<HTMLElement>('#genre-group');
const genreFilters = document.querySelector<HTMLElement>('#genre-filters');
const genreNotice = document.querySelector<HTMLElement>('#genre-notice');
const genreRetry = document.querySelector<HTMLButtonElement>('#genre-retry');
const genreToggle = document.querySelector<HTMLButtonElement>('#genre-toggle');
const genreExtra = document.querySelector<HTMLElement>('#genre-extra');

function say(value: string): void {
  if (status) status.textContent = value;
}

// aria-disabled y no disabled: el botón que se acaba de pulsar no pierde el foco durante la carga.
function setBusy(button: HTMLButtonElement | null, busy: boolean): void {
  if (busy) button?.setAttribute('aria-disabled', 'true');
  else button?.removeAttribute('aria-disabled');
}

// --- Géneros ---

function makeChoice(tag: TagDto): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'catalog-filters__choice';
  const input = document.createElement('input');
  input.className = 'catalog-filters__check';
  input.type = 'checkbox';
  input.name = 'tags';
  input.value = tag.slug;
  input.checked = tags.includes(tag.slug);
  const mark = document.createElement('span');
  mark.className = 'catalog-filters__mark';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '/icons/sprite.svg#icon-check');
  svg.append(use);
  mark.append(svg);
  const name = document.createElement('span');
  name.textContent = tag.name;
  label.append(input, mark, name);
  return label;
}

// Mientras no haya casillas (o si fallan), el filtro de la URL viaja igual al enviar el formulario.
function keepTags(): void {
  genreFilters?.replaceChildren(...tags.map((slug) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'tags';
    input.value = slug;
    return input;
  }));
}

// Solo géneros (decisión del 3-nov); una temática únicamente si ya está en el filtro (desde una ficha), para poder quitarla.
async function loadGenres(): Promise<void> {
  if (genreRetry?.getAttribute('aria-disabled') === 'true') return;
  setBusy(genreRetry, true);
  const result = await api.get<{ tags: TagDto[] }>('/api/tags');
  setBusy(genreRetry, false);
  if (!genreGroup || !genreFilters || !genreNotice) return;
  const retried = document.activeElement === genreRetry;
  genreNotice.hidden = result.ok;
  if (!result.ok) return;
  const choices = result.data.tags.filter((tag) => tag.type === 'genre' || tags.includes(tag.slug));
  // Plegados: los marcados siempre a la vista; el resto, tras «Ver más».
  const { visible, hidden } = foldGenres(choices, tags, CATALOG_GENRES_FOLDED);
  genreFilters.replaceChildren(...visible.map(makeChoice));
  genreExtra?.replaceChildren(...hidden.map(makeChoice));
  setGenresOpen(false, hidden.length);
  genreGroup.hidden = choices.length === 0;
  if (retried) (genreFilters.querySelector('input') ?? queryInput)?.focus();
}

function setGenresOpen(open: boolean, count: number): void {
  if (!genreToggle || !genreExtra) return;
  genreToggle.hidden = count === 0;
  genreExtra.hidden = !open || count === 0;
  genreToggle.setAttribute('aria-expanded', String(open));
  genreToggle.dataset['count'] = String(count);
  genreToggle.textContent = open ? 'Ver menos' : `Ver más (${count})`;
}

// --- Obras ---

function urlProblem(): string | null {
  if (search.getAll('q').length > 1) return 'La búsqueda debe ser un único texto';
  return queryProblem(q) ?? tagsProblem(search.getAll('tags').join(','));
}

// Solo si el foco sigue en el botón pulsado: pasa a la primera obra nueva o, si no hay, a la frase de estado.
function moveFocus(target: HTMLElement | null): void {
  (target ?? status)?.focus({ preventScroll: true });
}

function renderPage(data: CatalogPageDto, button: HTMLButtonElement | null): void {
  if (!grid || !more || !retry) return;
  const { all, added } = mergeBySlug(store.comics, data.comics);
  const focused = button !== null && document.activeElement === button;
  const cards = added.map((comic, index) => homeCard(comic, store.comics.length + index));
  store.comics = all;
  store.page += 1;
  grid.append(...cards);
  if (counter) {
    counter.textContent = countLabel(Math.max(all.length, data.total));
    counter.hidden = false;
  }
  const remaining = data.comics.length > 0 && hasMorePages(store.page, data.total);
  if (all.length > 0) say(progressLabel(all.length, data.total));
  else say(filtered ? 'No hay obras que coincidan con tu búsqueda' : 'Todavía no hay obras publicadas');
  more.textContent = 'Ver más';
  if (focused && (added.length > 0 || !remaining || button === retry)) {
    moveFocus(cards[0]?.querySelector<HTMLElement>('a') ?? null);
  }
  more.hidden = !remaining;
  retry.hidden = true;
}

// La primera página y cada «Ver más»: nunca dos a la vez. `button` es el que se ha pulsado.
async function loadNext(button: HTMLButtonElement | null = null): Promise<void> {
  if (store.loading) return;
  store.loading = true;
  results?.setAttribute('aria-busy', 'true');
  setBusy(button, true);
  if (button === more && more) more.textContent = 'Cargando...';
  say(store.page === 0 ? 'Cargando catálogo...' : 'Cargando más obras...');
  const [result] = await Promise.all([
    api.get<CatalogPageDto>(`/api/comics${catalogQueryString({ q, tags, page: store.page + 1 })}`),
    genresReady, // la cuadrícula se pinta con los géneros ya colocados encima: no salta
  ]);
  setBusy(button, false);
  if (result.ok) {
    renderPage(result.data, button);
  } else {
    say(result.error.message);
    if (store.page === 0 && retry) retry.hidden = false;
    else if (more) more.textContent = 'Reintentar';
  }
  results?.setAttribute('aria-busy', 'false');
  store.loading = false;
  if (filtered && !scrolled) {
    scrolled = true;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    results?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
}

// Tras buscar (q o tags), la vista va a los resultados una sola vez, con la primera página pintada.
let scrolled = false;

if (queryInput) queryInput.value = q;
if (clear) clear.hidden = !filtered && search.getAll('q').length < 2;
keepTags();
const genresReady = loadGenres().catch(() => undefined);
genreRetry?.addEventListener('click', () => { void loadGenres(); });
genreToggle?.addEventListener('click', () => {
  setGenresOpen(genreToggle.getAttribute('aria-expanded') !== 'true', Number(genreToggle.dataset['count'] ?? '0'));
});
more?.addEventListener('click', () => { void loadNext(more); });
retry?.addEventListener('click', () => { void loadNext(retry); });

const problem = urlProblem();
if (problem) say(problem);
else void loadNext();
