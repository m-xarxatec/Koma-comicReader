import type { IllustrationDto } from '../services/illustrations.js';
import { boardHref } from '../utils/illustrations.js';
import { authorLink } from './author-link.js';

// Piezas del tablero de ilustraciones (/comunidad y /autores/:slug; illustration-board.css y tag-filter.css). Datos de
// usuario con textContent; la imagen lleva la URL firmada que da la API.

export interface TileOptions {
  showAuthor?: boolean; // false en la ficha del propio autor
  heart?: HTMLElement; // su corazón (favorite-button.ts)
}

// Un elemento del mosaico: el botón abre el detalle (toda la pieza es pulsable, por CSS); el autor es un enlace aparte y el
// corazón, otro botón.
export function illustrationTile(illustration: IllustrationDto, onOpen: () => void, { showAuthor = true, heart }: TileOptions = {}): HTMLLIElement {
  const item = document.createElement('li');
  item.className = 'illustration-board__item';
  const tile = document.createElement('div');
  tile.className = 'illustration-tile';
  const button = document.createElement('button');
  button.className = 'illustration-tile__open';
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  // width y height reservan el hueco antes de que llegue la imagen. alt vacío: el título ya está en el pie.
  const image = document.createElement('img');
  image.className = 'illustration-tile__image';
  image.width = illustration.width;
  image.height = illustration.height;
  image.alt = '';
  image.loading = 'lazy';
  image.src = illustration.url;
  const title = document.createElement('strong');
  title.className = 'illustration-tile__title';
  title.textContent = illustration.title;
  button.append(image, title);
  button.addEventListener('click', onOpen);
  tile.append(button);
  const foot = document.createElement('div');
  foot.className = 'illustration-tile__foot';
  if (showAuthor) {
    const author = document.createElement('p');
    author.className = 'illustration-tile__author';
    author.append('De ', authorLink(illustration.author.displayName, illustration.author.slug));
    foot.append(author);
  }
  if (heart) foot.append(heart);
  if (showAuthor || heart) tile.append(foot);
  item.append(tile);
  return item;
}

// Etiqueta: enlace al tablero de /comunidad filtrado por ella (conserva la búsqueda `q` si se le da). La elegida lleva
// aria-current y su enlace la quita.
export function tagLink(tag: string, text: string, current: boolean, q = ''): HTMLAnchorElement {
  const link = document.createElement('a');
  link.className = current ? 'tag-filter__link tag-filter__link--active' : 'tag-filter__link';
  link.href = boardHref({ q, tag: current ? null : tag, page: 1 });
  link.textContent = text;
  if (current) {
    link.setAttribute('aria-current', 'true');
    const cross = document.createElement('span');
    cross.setAttribute('aria-hidden', 'true');
    cross.textContent = '×';
    const note = document.createElement('span');
    note.className = 'visually-hidden';
    note.textContent = ' (quitar el filtro)';
    link.append(cross, note);
  }
  return link;
}
