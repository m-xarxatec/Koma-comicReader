import type { IllustrationDto } from '../services/illustrations.js';
import { authorLink } from './author-link.js';
import { tagLink } from './illustration-board.js';

// Detalle de una ilustración (D8) en el <dialog id="illustration-detail"> de /comunidad y de /autores/:slug: sin ruta
// propia. Devuelve la función que lo abre. `showAuthor: false`, en la ficha del propio autor: su nombre va sin enlace.

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium' });

export function setUpIllustrationDetail({ showAuthor = true }: { showAuthor?: boolean } = {}): (illustration: IllustrationDto) => void {
  const detail = document.querySelector<HTMLDialogElement>('#illustration-detail');
  if (!detail) return () => undefined;
  const title = detail.querySelector<HTMLElement>('#illustration-detail-title');
  const image = detail.querySelector<HTMLImageElement>('[data-detail-image]');
  const meta = detail.querySelector<HTMLElement>('[data-detail-meta]');
  const description = detail.querySelector<HTMLElement>('[data-detail-description]');
  const tags = detail.querySelector<HTMLElement>('[data-detail-tags]');

  // Al cerrar se suelta la imagen: no sigue descargándose ni queda la anterior al abrir otra.
  detail.addEventListener('close', () => image?.removeAttribute('src'));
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
    if (description) {
      description.textContent = illustration.description ?? '';
      description.hidden = illustration.description === null;
    }
    if (tags) {
      tags.replaceChildren(
        ...illustration.tags.map((tag) => {
          const item = document.createElement('li');
          item.append(tagLink(tag, `#${tag}`, false));
          return item;
        }),
      );
      tags.hidden = illustration.tags.length === 0;
    }
    detail.showModal();
  };
}
