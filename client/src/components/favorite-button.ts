import { errorMessage } from '../services/api.js';
import { getFavorite, illustrationFavoritePath, setFavorite, type FavoriteDto } from '../services/favorites.js';
import type { IllustrationDto } from '../services/illustrations.js';
import { favoriteCount, favoriteName, loginHref, toggledFavorite } from '../utils/favorites.js';
import { announce } from './confirm-dialog.js';
import { icon } from './icon.js';

// Corazón de una obra, una ilustración o un autor (1-dic; favorite-button.css). Un `Favorite` por objetivo, con todos sus
// botones: el del mosaico y el del detalle cambian a la vez y nunca hay dos peticiones en curso. Responde al instante
// y, si el servidor falla, vuelve atrás y lo dice. Nunca va dentro de un enlace ni de otro botón.

export interface Favorite {
  readonly title: string;
  readonly path: string;
  state: FavoriteDto | null; // null: todavía sin cargar (loadFavorite)
  saving: boolean;
  readonly buttons: Set<HTMLButtonElement>;
  onSaved: ((state: FavoriteDto) => void) | null; // solo cuando el servidor lo confirma
}

export function createFavorite({ title, path, state }: Pick<Favorite, 'title' | 'path' | 'state'>): Favorite {
  return { title, path, state, saving: false, buttons: new Set(), onSaved: null };
}

const ofIllustration = new WeakMap<IllustrationDto, Favorite>();

// El corazón de una ilustración: siempre el mismo para el mismo objeto (el del mosaico que abre el detalle).
export function illustrationFavorite(illustration: IllustrationDto): Favorite {
  let favorite = ofIllustration.get(illustration);
  if (!favorite) {
    const { id, title, favorites, favorited } = illustration;
    favorite = createFavorite({ title, path: illustrationFavoritePath(id), state: { favorites, favorited } });
    ofIllustration.set(illustration, favorite);
  }
  return favorite;
}

function paintButton({ state }: Favorite, button: HTMLButtonElement): void {
  button.classList.toggle('favorite-button--pending', state === null);
  button.setAttribute('aria-pressed', String(state?.favorited ?? false));
  const count = button.querySelector<HTMLElement>('.favorite-button__count');
  const unit = document.createElement('span');
  unit.className = 'visually-hidden';
  unit.textContent = ' me gusta';
  count?.replaceChildren(state ? favoriteCount(state.favorites) : '', unit);
}

function setState(favorite: Favorite, state: FavoriteDto): void {
  favorite.state = state;
  for (const button of favorite.buttons) paintButton(favorite, button);
}

// El aviso de error (role="status"; floating-notice.css), al final de main o, con el detalle abierto, dentro de él: lo de
// fuera de un diálogo modal ni se ve ni se anuncia. Se crea al pulsar, antes de que haya nada que decir.
function noticeRegion(button: HTMLButtonElement): HTMLElement | null {
  const container = button.closest<HTMLElement>('dialog[open]') ?? document.querySelector<HTMLElement>('main');
  if (!container) return null;
  let region = container.querySelector<HTMLElement>(':scope > .floating-notice');
  if (!region) {
    region = document.createElement('p');
    region.className = 'floating-notice';
    region.setAttribute('role', 'status');
    container.append(region);
  }
  return region;
}

async function toggle(favorite: Favorite, button: HTMLButtonElement): Promise<void> {
  const before = favorite.state;
  if (!before || favorite.saving) return;
  favorite.saving = true;
  const region = noticeRegion(button);
  if (region) region.textContent = '';
  const next = toggledFavorite(before);
  setState(favorite, next);
  button.classList.toggle('favorite-button--pop', next.favorited); // solo al pulsar, no al pintar la página
  const result = await setFavorite(favorite.path, next.favorited);
  favorite.saving = false;
  if (result.ok) {
    setState(favorite, result.data);
    favorite.onSaved?.(result.data);
    return;
  }
  setState(favorite, before);
  // Sin sesión (o caducada): lo sabe el servidor.
  if (result.status === 401) location.assign(loginHref(location));
  else announce(noticeRegion(button), errorMessage(result.error), true);
}

let counted = 0;

export type FavoriteModifier = 'outline' | 'overlay';

export function favoriteButton(favorite: Favorite, modifier?: FavoriteModifier, withCount = true): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = modifier ? `favorite-button favorite-button--${modifier}` : 'favorite-button';
  button.type = 'button';
  // Nombre fijo: el estado lo dice aria-pressed, y el número es su descripción, que no interrumpe al cambiar.
  button.setAttribute('aria-label', favoriteName(favorite.title));
  button.append(icon('icon-heart', 'icon favorite-button__icon'));
  if (withCount) {
    const count = document.createElement('span');
    count.className = 'favorite-button__count';
    count.id = `favorite-count-${++counted}`;
    button.setAttribute('aria-describedby', count.id);
    button.append(count);
  }
  button.addEventListener('click', () => void toggle(favorite, button));
  favorite.buttons.add(button);
  paintButton(favorite, button);
  return button;
}

// Suelta un botón que se quita de la página (el del detalle, al abrir otra ilustración).
export function releaseButton(favorite: Favorite, button: HTMLButtonElement): void {
  favorite.buttons.delete(button);
}

// Obras y autores: su número llega aparte. Mientras, el botón reserva su hueco; si no llega, se quita.
export async function loadFavorite(favorite: Favorite): Promise<void> {
  const result = await getFavorite(favorite.path);
  if (result.ok) setState(favorite, result.data);
  else for (const button of favorite.buttons) button.hidden = true;
}
