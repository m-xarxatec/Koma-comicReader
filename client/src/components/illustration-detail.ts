import type { IllustrationDto } from '../services/illustrations.js';
import { authorLink } from './author-link.js';
import { favoriteButton, illustrationFavorite, releaseButton } from './favorite-button.js';
import { tagLink } from './illustration-board.js';
import { reportButton } from './report-dialog.js';

// Detalle de una ilustración (D8), sin ruta propia, en el <dialog id="illustration-detail"> de /comunidad y de
// /autores/:slug; si la página no lo trae (/perfil), se crea al abrir la primera. Devuelve la función que lo abre.

export interface DetailOptions {
  showAuthor?: boolean; // false en la ficha del propio autor: su nombre va sin enlace
  onClose?: (illustration: IllustrationDto) => void;
}

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium' });

function element<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, hook = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = `illustration-detail__${name}`;
  if (hook) node.setAttribute(hook, '');
  return node;
}

// El mismo HTML que las páginas que lo traen.
function createDialog(): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'illustration-detail';
  dialog.id = 'illustration-detail';
  dialog.setAttribute('aria-labelledby', 'illustration-detail-title');
  const bar = element('form', 'bar');
  bar.method = 'dialog';
  const title = element('h2', 'title');
  title.id = 'illustration-detail-title';
  const close = element('button', 'close');
  close.classList.add('button', 'button--outline');
  close.type = 'submit';
  close.textContent = 'Cerrar';
  bar.append(title, close);
  const image = element('img', 'image', 'data-detail-image');
  image.alt = '';
  const tags = element('ul', 'tags', 'data-detail-tags');
  tags.setAttribute('aria-label', 'Etiquetas');
  const heart = document.createElement('div');
  heart.setAttribute('data-detail-favorite', '');
  const info = element('div', 'info');
  info.append(element('p', 'meta', 'data-detail-meta'), heart, element('p', 'description', 'data-detail-description'), tags);
  const body = element('div', 'body');
  body.append(image, info);
  dialog.append(bar, body);
  document.querySelector('main')?.append(dialog);
  return dialog;
}

export function setUpIllustrationDetail(options: DetailOptions = {}): (illustration: IllustrationDto) => void {
  const found = document.querySelector<HTMLDialogElement>('#illustration-detail');
  let open = found ? bindDetail(found, options) : null;
  return (illustration) => {
    open ??= bindDetail(createDialog(), options);
    open(illustration);
  };
}

function bindDetail(detail: HTMLDialogElement, { showAuthor = true, onClose }: DetailOptions): (illustration: IllustrationDto) => void {
  const title = detail.querySelector<HTMLElement>('#illustration-detail-title');
  const image = detail.querySelector<HTMLImageElement>('[data-detail-image]');
  const meta = detail.querySelector<HTMLElement>('[data-detail-meta]');
  const heart = detail.querySelector<HTMLElement>('[data-detail-favorite]');
  const description = detail.querySelector<HTMLElement>('[data-detail-description]');
  const tags = detail.querySelector<HTMLElement>('[data-detail-tags]');

  let closed: () => void = () => undefined;
  // Al cerrar se suelta la imagen (no sigue descargándose ni queda la anterior al abrir otra), el corazón y su aviso.
  detail.addEventListener('close', () => {
    image?.removeAttribute('src');
    detail.querySelector('.floating-notice')?.remove();
    closed();
  });
  // Un clic en el fondo (fuera de la caja) cierra el detalle. El fondo y el relleno de la caja tienen el mismo target
  // (el propio <dialog>), así que se mira si el punto cae fuera del rectángulo. Con teclado (Enter o Espacio en un
  // botón) el clic llega sin coordenadas: no cuenta.
  detail.addEventListener('click', (event) => {
    if (event.target !== detail || (event.clientX === 0 && event.clientY === 0)) return;
    const box = detail.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    if (outside) detail.close();
  });

  return (illustration) => {
    if (title) title.textContent = illustration.title;
    if (image) {
      image.width = illustration.width;
      image.height = illustration.height;
      image.alt = illustration.title;
      image.src = illustration.url;
    }
    const { displayName, slug } = illustration.author;
    meta?.replaceChildren('De ', authorLink(displayName, showAuthor ? slug : null, true), ` · ${dateFormat.format(new Date(illustration.publishedAt))}`);
    const favorite = illustrationFavorite(illustration);
    const button = favoriteButton(favorite, 'outline');
    heart?.replaceChildren(button, reportButton({ targetType: 'illustration', targetId: illustration.id }, `la ilustración «${illustration.title}»`));
    closed = () => {
      releaseButton(favorite, button);
      onClose?.(illustration);
    };
    if (description) {
      description.textContent = illustration.description ?? '';
      description.hidden = illustration.description === null;
    }
    if (tags) {
      tags.replaceChildren(
        ...illustration.tags.map((tag) => {
          const item = document.createElement('li');
          const link = tagLink(tag, `#${tag}`, false);
          link.addEventListener('click', () => detail.close()); // con la misma URL la página no cambia
          item.append(link);
          return item;
        }),
      );
      tags.hidden = illustration.tags.length === 0;
    }
    detail.showModal();
  };
}
