import { sizeFromRatioToken } from '../utils/ratio.js';
import { authorLink } from './author-link.js';

export interface TagDto {
  slug: string;
  name: string;
  type: 'genre' | 'theme';
}

export interface ComicCardDto {
  slug: string;
  title: string;
  authorCredit: string;
  authorSlug: string | null; // ficha de autor (/autores/:slug); null si no la tiene
  coverUrl: string | null;
  tags: TagDto[];
}

const COVER_VARIANTS = ['violet', 'rose', 'blue', 'amber', 'indigo'] as const;

export interface ComicCardOptions {
  showAuthor?: boolean; // false en la ficha del propio autor y en la tarjeta de capítulo
}

// Toda la tarjeta es pulsable hacia la obra (el enlace la cubre, por CSS) y el autor es un enlace aparte, hermano del
// primero: nunca uno dentro de otro.
export function comicCard(comic: ComicCardDto, index: number, { showAuthor = true }: ComicCardOptions = {}): HTMLElement {
  const article = document.createElement('article');
  article.className = 'comic-card';

  const link = document.createElement('a');
  link.className = 'comic-card__link';
  link.href = `/obra/${encodeURIComponent(comic.slug)}`;

  const cover = document.createElement('div');
  cover.className = `comic-card__cover comic-card__cover--${COVER_VARIANTS[index % COVER_VARIANTS.length]}`;
  if (comic.coverUrl) {
    const image = document.createElement('img');
    image.className = 'comic-card__image';
    image.src = comic.coverUrl;
    image.alt = ''; // el título, dentro del mismo enlace, ya le da nombre
    const size = sizeFromRatioToken('--cover-ratio');
    if (size) {
      image.width = size.width;
      image.height = size.height;
    }
    image.loading = 'lazy';
    cover.append(image);
  } else {
    cover.classList.add('comic-card__cover--empty');
    cover.setAttribute('aria-hidden', 'true');
  }

  const body = document.createElement('div');
  body.className = 'comic-card__body';
  const title = document.createElement('h3');
  title.className = 'comic-card__title';
  title.textContent = comic.title;
  const meta = document.createElement('p');
  meta.className = 'comic-card__meta';
  meta.textContent = [
    ...comic.tags.filter((tag) => tag.type === 'genre'),
    ...comic.tags.filter((tag) => tag.type === 'theme'),
  ].map((tag) => tag.name).join(' · ');
  body.append(title, meta);
  link.append(cover, body);
  article.append(link);
  if (showAuthor) {
    const author = document.createElement('p');
    author.className = 'comic-card__author';
    author.append(authorLink(comic.authorCredit, comic.authorSlug));
    article.append(author);
  }
  return article;
}
