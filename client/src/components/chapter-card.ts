import { homeCard } from './home-cover.js';
import { chapterLine, dayLabel } from '../utils/new-chapters.js';

// Una tarjeta de GET /api/new-chapters (una por obra, con su último capítulo público).
export interface NewChapterDto {
  comic: { slug: string; title: string; authorCredit: string; authorSlug: string | null; coverUrl: string | null };
  number: number;
  title: string;
  publishedAt: string;
  moreSameDay: number;
}

// Tarjeta de capítulo (portada y /novedades, 1-dic): la de la obra (comic-card con la inicial de reserva de home-cover)
// con otro enlace y otras líneas: título de la obra en el <h3>, el capítulo y la fecha. Todo con textContent.
export function chapterCard(chapter: NewChapterDto, index: number, now: Date = new Date()): HTMLElement {
  const card = homeCard({ ...chapter.comic, tags: [] }, index, { showAuthor: false });
  const link = card.querySelector<HTMLAnchorElement>('.comic-card__link');
  if (link) link.href = `/leer/${encodeURIComponent(chapter.comic.slug)}/${chapter.number}`;

  const meta = card.querySelector<HTMLElement>('.comic-card__meta');
  if (meta) meta.textContent = chapterLine(chapter.number, chapter.title, chapter.moreSameDay);

  const date = document.createElement('p');
  date.className = 'comic-card__meta';
  const time = document.createElement('time');
  time.dateTime = chapter.publishedAt;
  time.textContent = dayLabel(chapter.publishedAt, now);
  date.append(time);
  card.querySelector<HTMLElement>('.comic-card__body')?.append(date);
  return card;
}
