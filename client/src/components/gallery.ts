import { errorMessage, type ApiResult } from '../services/api.js';
import { progressLabel } from '../utils/catalog.js';

// Cuadrícula con «Ver más» (fichas de autor y «Favoritos» de /perfil): añade los elementos nuevos sin repetir, dice
// cuántos hay y mueve el foco a lo nuevo. El botón hace también de reintento.

// aria-disabled y no disabled: el botón que se acaba de pulsar no pierde el foco durante la carga.
export function setBusy(button: HTMLButtonElement | null, busy: boolean): void {
  if (busy) button?.setAttribute('aria-disabled', 'true');
  else button?.removeAttribute('aria-disabled');
}

export interface Batch<T> {
  items: readonly T[];
  total: number;
  page: number; // la última que contiene
}

export interface GalleryParts {
  section: HTMLElement; // aria-busy durante la carga
  grid: HTMLElement;
  status: HTMLElement; // role="status", tabindex="-1"
  more: HTMLButtonElement;
}

export interface GalleryOptions<T> {
  loadingText?: string; // el de la primera página, si la pide la galería
  card: (item: T, index: number) => HTMLElement;
  merge: (shown: readonly T[], items: readonly T[]) => { all: T[]; added: T[] };
  hasMore: (page: number, total: number, shown: number) => boolean;
  settled?: () => Promise<void>; // espera a lo que aún puede cambiar la lista (un corazón guardándose)
  fetchNext: (page: number, shown: number, items: readonly T[]) => Promise<ApiResult<Batch<T>>>;
  onChange: (shown: number, total: number) => void;
}

export interface Gallery<T> {
  show: (batch: Batch<T>) => HTMLElement[]; // devuelve las tarjetas nuevas
  load: () => Promise<void>; // la página siguiente (o la primera)
  remove: (item: T) => void; // su tarjeta y su lugar en la cuenta
  started: () => boolean;
}

export function setUpGallery<T>({ section, grid, status, more }: GalleryParts, options: GalleryOptions<T>): Gallery<T> {
  // stale: se quitó algo con una carga en curso; su respuesta no vale (lo siguiente se ha corrido) y se repite.
  const state = { loading: false, stale: false, page: 0, total: 0, shown: [] as readonly T[] };

  const say = (text: string) => {
    status.textContent = text;
  };

  function update(remaining: boolean): void {
    more.textContent = 'Ver más';
    more.hidden = !remaining;
    say(state.shown.length > 0 && (remaining || state.page > 1) ? progressLabel(state.shown.length, state.total) : '');
    options.onChange(state.shown.length, state.total);
  }

  function show({ items, total, page }: Batch<T>): HTMLElement[] {
    const { all, added } = options.merge(state.shown, items);
    const cards = added.map((item, index) => options.card(item, state.shown.length + index));
    state.shown = all;
    state.page = page;
    state.total = Math.max(all.length, total);
    grid.append(...cards);
    update(items.length > 0 && options.hasMore(page, total, all.length));
    return cards;
  }

  async function load(): Promise<void> {
    if (state.loading) return;
    state.loading = true;
    setBusy(more, true);
    section.setAttribute('aria-busy', 'true');
    more.textContent = 'Cargando...';
    say(state.page === 0 ? (options.loadingText ?? '') : 'Cargando más...');
    let result: ApiResult<Batch<T>>;
    do {
      await options.settled?.();
      state.stale = false;
      result = await options.fetchNext(state.page + 1, state.shown.length, state.shown);
      await options.settled?.();
    } while (state.stale);
    setBusy(more, false);
    if (result.ok) {
      const focused = document.activeElement === more;
      const cards = show(result.data);
      // Solo si el foco sigue en el botón: pasa a lo primero nuevo o, si ya no queda nada, a la frase de estado.
      if (focused && (cards.length > 0 || more.hidden)) (cards[0]?.querySelector<HTMLElement>('a, button') ?? status).focus({ preventScroll: true });
    } else {
      say(errorMessage(result.error));
      more.textContent = 'Reintentar';
      more.hidden = false;
    }
    section.setAttribute('aria-busy', 'false');
    state.loading = false;
  }

  function remove(item: T): void {
    const index = state.shown.indexOf(item);
    if (index === -1) return;
    state.shown = state.shown.filter((other) => other !== item);
    state.total -= 1;
    grid.children[index]?.remove();
    if (state.loading) {
      state.stale = true;
      options.onChange(state.shown.length, state.total);
    } else {
      update(state.shown.length < state.total);
    }
  }

  more.addEventListener('click', () => void load());
  return { show, load, remove, started: () => state.loading || state.page > 0 };
}
