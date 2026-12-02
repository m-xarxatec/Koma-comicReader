import { chapterCard, type NewChapterDto } from '../components/chapter-card.js';
import { api } from '../services/api.js';
import { hasMorePages, mergeBy, progressLabel } from '../utils/catalog.js';
import { NEW_CHAPTERS_PAGE_SIZE } from '../utils/new-chapters.js';

interface NewChaptersPageDto {
  chapters: NewChapterDto[];
  page: number;
  pageSize: number;
  total: number;
}

// Nuevos capítulos (/novedades, 1-dic): una tarjeta por obra con su último capítulo; «Ver más» añade debajo las 24
// siguientes sin repetir obras, como /catalogo.

const store = { loading: false, page: 0, chapters: [] as NewChapterDto[] };
const bySlug = (chapter: NewChapterDto) => chapter.comic.slug;

const results = document.querySelector<HTMLElement>('#new-chapters-results');
const grid = document.querySelector<HTMLElement>('#new-chapters-grid');
const status = document.querySelector<HTMLElement>('#new-chapters-status');
const more = document.querySelector<HTMLButtonElement>('#new-chapters-more');
const retry = document.querySelector<HTMLButtonElement>('#new-chapters-retry');

function say(value: string): void {
  if (status) status.textContent = value;
}

// aria-disabled y no disabled: el botón que se acaba de pulsar no pierde el foco durante la carga.
function setBusy(button: HTMLButtonElement | null, busy: boolean): void {
  if (busy) button?.setAttribute('aria-disabled', 'true');
  else button?.removeAttribute('aria-disabled');
}

// Solo si el foco sigue en el botón pulsado: pasa al primer capítulo nuevo o, si no hay, a la frase de estado.
function moveFocus(target: HTMLElement | null): void {
  (target ?? status)?.focus({ preventScroll: true });
}

function renderPage(data: NewChaptersPageDto, button: HTMLButtonElement | null): void {
  if (!grid || !more || !retry) return;
  const { all, added } = mergeBy(store.chapters, data.chapters, bySlug);
  const focused = button !== null && document.activeElement === button;
  const now = new Date();
  const cards = added.map((chapter, index) => chapterCard(chapter, store.chapters.length + index, now));
  store.chapters = all;
  store.page += 1;
  grid.append(...cards);
  const remaining = data.chapters.length > 0 && hasMorePages(store.page, data.total, NEW_CHAPTERS_PAGE_SIZE);
  say(all.length > 0 ? progressLabel(all.length, data.total) : 'Todavía no hay capítulos publicados');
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
  say(store.page === 0 ? 'Cargando capítulos...' : 'Cargando más capítulos...');
  const result = await api.get<NewChaptersPageDto>(`/api/new-chapters?page=${store.page + 1}`);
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
}

more?.addEventListener('click', () => { void loadNext(more); });
retry?.addEventListener('click', () => { void loadNext(retry); });
void loadNext();
