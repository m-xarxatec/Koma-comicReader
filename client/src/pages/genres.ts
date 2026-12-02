import type { TagDto } from '../components/comic-card.js';
import { api } from '../services/api.js';
import { catalogHref } from '../utils/catalog.js';

// Géneros (/generos, 1-dic): una baldosa por género con obras (GET /api/tags/with-comics), en el orden de la API, cada
// una al catálogo filtrado. Con fallo, el aviso y «Reintentar»; al reintentar, el foco pasa a la primera baldosa.

const store = { loading: false };
const results = document.querySelector<HTMLElement>('#genres-results');
const grid = document.querySelector<HTMLElement>('#genres-grid');
const status = document.querySelector<HTMLElement>('#genres-status');
const retry = document.querySelector<HTMLButtonElement>('#genres-retry');

function say(value: string): void {
  if (status) status.textContent = value;
}

function tile(tag: TagDto): HTMLAnchorElement {
  const link = document.createElement('a');
  link.className = 'genre-tile';
  link.href = catalogHref([tag.slug]);
  link.textContent = tag.name;
  return link;
}

async function loadGenres(): Promise<void> {
  if (store.loading) return;
  store.loading = true;
  results?.setAttribute('aria-busy', 'true');
  retry?.setAttribute('aria-disabled', 'true'); // no disabled: el botón no pierde el foco durante la carga
  say('Cargando géneros...');
  const result = await api.get<{ tags: TagDto[] }>('/api/tags/with-comics');
  retry?.removeAttribute('aria-disabled');
  if (result.ok) {
    const focused = retry !== null && document.activeElement === retry;
    const tiles = result.data.tags.map(tile);
    grid?.replaceChildren(...tiles);
    say(tiles.length === 0 ? 'Todavía no hay géneros con obras' : '');
    if (focused) (tiles[0] ?? status)?.focus({ preventScroll: true });
  } else {
    say(result.error.message);
  }
  if (retry) retry.hidden = result.ok;
  results?.setAttribute('aria-busy', 'false');
  store.loading = false;
}

// Safari en iOS solo aplica :active (la baldosa iluminada bajo el dedo) si la página escucha touchstart (como home-cover.ts).
document.addEventListener('touchstart', () => undefined, { passive: true });
retry?.addEventListener('click', () => { void loadGenres(); });
void loadGenres();
