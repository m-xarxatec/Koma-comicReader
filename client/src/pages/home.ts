import { chapterCard, type NewChapterDto } from '../components/chapter-card.js';
import type { ComicCardDto, TagDto } from '../components/comic-card.js';
import { startHeroCarousel } from '../components/hero-carousel.js';
import { homeCard } from '../components/home-cover.js';
import { api } from '../services/api.js';
import { catalogHref } from '../utils/catalog.js';
import { heroComics } from '../utils/hero.js';
import { HOME_NEW_CHAPTERS } from '../utils/new-chapters.js';

// Portada: cuatro peticiones independientes; si una falla, las otras secciones se ven igual. El catálogo completo, con
// el buscador y los géneros, está en /catalogo; todos los capítulos nuevos, en /novedades, y los géneros, en /generos (1-dic).

const newChapters = document.querySelector<HTMLElement>('#novedades');
const newChaptersGrid = document.querySelector<HTMLElement>('#trending-grid');
const genres = document.querySelector<HTMLElement>('#generos');
const genreGrid = document.querySelector<HTMLElement>('#genre-grid');
const featured = document.querySelector<HTMLElement>('#destacados');
const featuredGrid = document.querySelector<HTMLElement>('#featured-grid');
const featuredStatus = document.querySelector<HTMLElement>('#featured-status');
const featuredRetry = document.querySelector<HTMLButtonElement>('#featured-retry');
const store = { loadingFeatured: false };

// Hero: las 2 obras más nuevas van al carrusel, con sus portadas sin loading="lazy" (primera pantalla; utils/hero.ts,
// decisión del desarrollador, 18-nov). Con fallo o sin obras se queda el banner.
async function loadNewest(): Promise<void> {
  const result = await api.get<{ comics: ComicCardDto[] }>('/api/comics');
  if (result.ok) startHeroCarousel(heroComics(result.data.comics));
}

// «Nuevos capítulos» (1-dic): las primeras tarjetas de la primera página. Con fallo o sin capítulos, la sección sigue
// oculta y no se avisa (el resto de la portada se ve igual).
async function loadNewChapters(): Promise<void> {
  const result = await api.get<{ chapters: NewChapterDto[] }>('/api/new-chapters');
  if (!result.ok || result.data.chapters.length === 0 || !newChapters || !newChaptersGrid) return;
  const now = new Date();
  newChaptersGrid.replaceChildren(...result.data.chapters.slice(0, HOME_NEW_CHAPTERS).map((chapter, index) => chapterCard(chapter, index, now)));
  newChapters.hidden = false;
}

// «Géneros populares» (1-dic): en el orden de la API. Con fallo o sin géneros, la sección sigue oculta y no se avisa.
async function loadPopularGenres(): Promise<void> {
  const result = await api.get<{ tags: TagDto[] }>('/api/tags/popular');
  if (!result.ok || result.data.tags.length === 0 || !genres || !genreGrid) return;
  genreGrid.replaceChildren(...result.data.tags.map((tag) => {
    const link = document.createElement('a');
    link.className = 'genre-tile';
    link.href = catalogHref([tag.slug]);
    link.textContent = tag.name;
    return link;
  }));
  genres.hidden = false;
}

function say(value: string): void {
  if (featuredStatus) featuredStatus.textContent = value;
}

// «Los más leídos» (1-dic). Al reintentar, el botón no pierde el foco durante la carga y después pasa a la primera obra.
async function loadFeatured(): Promise<void> {
  if (store.loadingFeatured) return;
  store.loadingFeatured = true;
  featured?.setAttribute('aria-busy', 'true');
  featuredRetry?.setAttribute('aria-disabled', 'true');
  say('Cargando obras...');
  const result = await api.get<{ comics: ComicCardDto[] }>('/api/featured-comics');
  featuredRetry?.removeAttribute('aria-disabled');
  if (result.ok) {
    const focused = featuredRetry !== null && document.activeElement === featuredRetry;
    const cards = result.data.comics.map((comic, index) => homeCard(comic, index));
    featuredGrid?.replaceChildren(...cards);
    say(cards.length === 0 ? 'Todavía no hay obras publicadas' : '');
    if (focused) (cards[0]?.querySelector('a') ?? featured?.querySelector<HTMLElement>('a[href="/catalogo"]'))?.focus();
  } else {
    say(result.error.message);
  }
  if (featuredRetry) featuredRetry.hidden = result.ok;
  featured?.setAttribute('aria-busy', 'false');
  store.loadingFeatured = false;
}

featuredRetry?.addEventListener('click', () => { void loadFeatured(); });
void loadNewest();
void loadNewChapters();
void loadPopularGenres();
void loadFeatured();
