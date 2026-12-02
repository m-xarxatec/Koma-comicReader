import { authorLink } from '../components/author-link.js';
import type { ComicCardDto, TagDto } from '../components/comic-card.js';
import { reportButton } from '../components/report-dialog.js';
import { createFavorite, favoriteButton, loadFavorite } from '../components/favorite-button.js';
import { icon } from '../components/icon.js';
import { api } from '../services/api.js';
import { getMe } from '../services/auth.js';
import { comicFavoritePath } from '../services/favorites.js';
import { catalogHref } from '../utils/catalog.js';
import { sizeFromRatioToken } from '../utils/ratio.js';

// Ficha de la obra (CU-02, RN-07). La ruta HTML ya comprobó que la obra existe y es pública (404, 410) e
// inyectó el título; aquí se pinta el resto desde GET /api/comics/:slug. Todo dato de la obra va con
// textContent.

type ChapterAccess = 'free' | 'ad' | 'account' | 'balance';

interface ChapterSummaryDto {
  number: number;
  title: string;
  status: 'draft' | 'pending' | 'approved'; // D10: draft y pending solo en la vista previa del dueño y del admin
  publishedAt: string | null;
  access: ChapterAccess;
  read: boolean;
}

interface ComicDto extends ComicCardDto {
  status: 'pending' | 'approved';
  synopsis: string;
  publishedBy: string | null;
  license: string;
  licenseUrl: string | null;
  contentWarning: string | null;
  chapters: ChapterSummaryDto[];
}

// Estado de cada capítulo en la lista (D17): siempre con texto. "Usa 1 de saldo" no tiene estilo propio en la
// maqueta: lleva el de "Libre".
const CHAPTER_STATES: Record<ChapterAccess | 'read', { meta: string; label: string; style: 'free' | 'read' | 'locked'; icon: string | null }> = {
  read: { meta: 'Disponible para leer', label: 'Leído', style: 'read', icon: 'icon-check' },
  free: { meta: 'Disponible para leer', label: 'Libre', style: 'free', icon: null },
  balance: { meta: 'Usa 1 de tu saldo de lectura', label: 'Usa 1 de saldo', style: 'free', icon: null },
  ad: { meta: 'Se desbloquea con un anuncio', label: 'Con anuncio', style: 'locked', icon: 'icon-lock' },
  account: { meta: 'Requiere cuenta o Premium', label: 'Requiere cuenta', style: 'locked', icon: 'icon-lock' },
};

// D10: capítulos que solo ven el autor dueño y el admin.
const PREVIEW_STATES: Record<'draft' | 'pending', { meta: string; label: string; style: 'locked'; icon: null }> = {
  draft: { meta: 'Vista previa · todavía no es público', label: 'Borrador', style: 'locked', icon: null },
  pending: { meta: 'Vista previa · en revisión', label: 'En revisión', style: 'locked', icon: null },
};

const slug = decodeURIComponent(location.pathname.split('/')[2] ?? '');
const store = { loading: false, title: '', withdrawing: false };

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const cover = byId<HTMLElement>('work-cover');
const status = byId<HTMLElement>('work-status');
const preview = byId<HTMLElement>('work-preview');
const tags = byId<HTMLElement>('work-tags');
const body = byId<HTMLElement>('work-body');
const synopsis = byId<HTMLElement>('work-synopsis');
const author = byId<HTMLElement>('work-author');
const publisher = byId<HTMLElement>('work-publisher');
const license = byId<HTMLElement>('work-license');
const actions = byId<HTMLElement>('work-actions');
const readLink = byId<HTMLAnchorElement>('work-read');
const readLabel = byId<HTMLElement>('work-read-label');
const warning = byId<HTMLElement>('work-warning');
const warningText = byId<HTMLElement>('work-warning-text');
const message = byId<HTMLElement>('work-message');
const chapters = byId<HTMLElement>('capitulos');
const chaptersSummary = byId<HTMLElement>('chapters-summary');
const chapterItems = byId<HTMLElement>('chapter-items');
const withdrawButton = byId<HTMLButtonElement>('work-withdraw');

function chapterUrl(number: number): string {
  return `/leer/${encodeURIComponent(slug)}/${number}`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function showMessage(text: string, retry = false): void {
  if (!message) return;
  message.textContent = text;
  if (retry) {
    const button = document.createElement('button');
    button.className = 'button button--outline';
    button.type = 'button';
    button.textContent = 'Reintentar';
    button.addEventListener('click', () => { void loadComic(); });
    message.append(document.createElement('br'), button);
  }
}

function renderCover(comic: ComicDto): void {
  if (!cover) return;
  cover.replaceChildren();
  cover.dataset['letter'] = Array.from(comic.title.trim())[0] ?? 'K';
  if (!comic.coverUrl) {
    cover.setAttribute('aria-hidden', 'true');
    return;
  }
  // Primera pantalla: sin loading="lazy".
  const image = document.createElement('img');
  image.className = 'work-detail__image';
  image.addEventListener('error', () => {
    image.remove();
    cover.setAttribute('aria-hidden', 'true');
  }, { once: true });
  image.src = comic.coverUrl;
  image.alt = `Portada de ${comic.title}`;
  const size = sizeFromRatioToken('--cover-ratio');
  if (size) {
    image.width = size.width;
    image.height = size.height;
  }
  cover.removeAttribute('aria-hidden');
  cover.append(image);
}

function renderTags(list: TagDto[]): void {
  if (!tags) return;
  const label = document.createElement('dt');
  label.className = 'visually-hidden';
  label.textContent = 'Etiquetas';
  const items = [...list.filter((tag) => tag.type === 'genre'), ...list.filter((tag) => tag.type === 'theme')].map((tag) => {
    const item = document.createElement('dd');
    const link = document.createElement('a');
    link.className = `work-detail__tag work-detail__tag--${tag.type}`;
    link.href = catalogHref([tag.slug]);
    link.textContent = tag.type === 'theme' ? `Temática: ${tag.name}` : tag.name;
    item.append(link);
    return item;
  });
  tags.replaceChildren(label, ...items);
  tags.hidden = items.length === 0;
}

function renderLicense(comic: ComicDto): void {
  if (!license) return;
  // El servidor solo guarda enlaces http(s); se vuelve a comprobar antes de ponerlo en un href.
  if (comic.licenseUrl && /^https?:\/\//i.test(comic.licenseUrl)) {
    const link = document.createElement('a');
    link.className = 'work-detail__license-link';
    link.href = comic.licenseUrl;
    link.rel = 'license noopener';
    link.textContent = comic.license;
    license.replaceChildren(link);
  } else {
    license.textContent = comic.license;
  }
}

function chapterItem(chapter: ChapterSummaryDto): HTMLLIElement {
  const state = chapter.status !== 'approved' ? PREVIEW_STATES[chapter.status] : CHAPTER_STATES[chapter.read ? 'read' : chapter.access];
  const item = document.createElement('li');
  item.className = `chapter-list__item${state.style === 'locked' ? ' chapter-list__item--locked' : ''}`;
  const link = document.createElement('a');
  link.className = 'chapter-list__link';
  link.href = chapterUrl(chapter.number);

  // El número en grande es decorativo: "Capítulo N" ya va en el texto del enlace.
  const number = document.createElement('span');
  number.className = 'chapter-list__number';
  number.setAttribute('aria-hidden', 'true');
  number.textContent = String(chapter.number).padStart(2, '0');

  const info = document.createElement('span');
  info.className = 'chapter-list__info';
  const name = document.createElement('strong');
  name.className = 'chapter-list__name';
  name.textContent = chapter.title;
  const meta = document.createElement('small');
  meta.className = 'chapter-list__meta';
  meta.textContent = `Capítulo ${chapter.number} · ${state.meta}`;
  info.append(name, meta);

  const badge = document.createElement('span');
  badge.className = `chapter-list__state chapter-list__state--${state.style}`;
  if (state.icon) badge.append(icon(state.icon, 'icon icon--small'), ' ');
  badge.append(state.label);

  link.append(number, info, badge, icon('icon-chevron', 'icon icon--small chapter-list__arrow'));
  item.append(link);
  return item;
}

function renderComic(comic: ComicDto): void {
  store.title = comic.title;
  renderCover(comic);
  const count = comic.chapters.length;
  if (status) {
    status.textContent = plural(count, 'capítulo', 'capítulos');
    status.hidden = false;
  }
  renderTags(comic.tags);
  // D10: la API solo manda una obra pending o capítulos sin publicar a su autor y al admin.
  const unpublished = comic.chapters.filter((chapter) => chapter.status !== 'approved').length;
  if (preview) {
    preview.textContent = comic.status === 'pending'
      ? 'Vista previa: esta obra está en revisión y todavía no es pública. Solo la ven su autor y la administración.'
      : unpublished > 0
        ? `Vista previa: ${plural(unpublished, 'capítulo todavía no es público', 'capítulos todavía no son públicos')}. Solo los ven su autor y la administración.`
        : '';
    preview.hidden = preview.textContent === '';
  }
  if (synopsis) synopsis.textContent = comic.synopsis;
  if (author) {
    // Sin enlace en la vista previa: la ficha puede no ser pública todavía.
    author.replaceChildren('Por ', authorLink(comic.authorCredit, comic.status === 'approved' ? comic.authorSlug : null, true));
    author.hidden = false;
  }
  // RN-07: el nombre del autor que la publicó o, si es importada, la plataforma.
  if (publisher) publisher.textContent = comic.publishedBy ?? 'La plataforma';
  renderLicense(comic);

  const first = comic.chapters[0];
  if (readLink && readLabel) {
    readLink.hidden = !first;
    if (first) {
      readLink.href = chapterUrl(first.number);
      readLabel.textContent = `Leer capítulo ${first.number}`;
    }
  }
  // El corazón, solo en lo público: no en la vista previa de una obra pendiente. Su número llega aparte.
  if (comic.status === 'approved' && actions) {
    const favorite = createFavorite({ title: comic.title, path: comicFavoritePath(slug), state: null });
    actions.append(favoriteButton(favorite, 'outline'));
    void loadFavorite(favorite);
    actions.append(reportButton({ targetType: 'comic', slug }, `la obra «${comic.title}»`));
  }
  if (body) body.hidden = false;
  void showWithdraw();

  if (warning && warningText) {
    warningText.textContent = comic.contentWarning ?? '';
    warning.hidden = !comic.contentWarning;
  }

  if (chaptersSummary) {
    chaptersSummary.textContent = count === 0
      ? 'Todavía no hay capítulos publicados'
      : `${plural(count, 'episodio', 'episodios')} · Del primero al más reciente`;
  }
  chapterItems?.replaceChildren(...comic.chapters.map(chapterItem));
  if (chapters) chapters.hidden = false;
  // Con #capitulos (p. ej. desde "Ver todos los capítulos" del lector), el navegador no pudo saltar al ancla
  // mientras la sección estaba oculta.
  if (location.hash === '#capitulos') chapters?.scrollIntoView();
}

// D4 (contrato del bloque 4): el admin retira cualquier obra desde su ficha. Aquí solo se muestra u oculta el botón;
// el permiso lo decide el servidor en cada petición.
const isAdmin = getMe().then((result) => result.ok && result.data.user?.role === 'admin');

async function showWithdraw(): Promise<void> {
  if (withdrawButton && !store.withdrawing && (await isAdmin)) withdrawButton.hidden = false;
}

async function withdrawComic(): Promise<void> {
  if (!withdrawButton || store.withdrawing) return;
  if (!confirm(`¿Retirar «${store.title}»? Dejará de estar visible para los lectores y para su autor, y no se puede deshacer desde la interfaz.`)) return;
  store.withdrawing = true;
  withdrawButton.disabled = true;
  const result = await api.post<void>(`/api/comics/${encodeURIComponent(slug)}/withdraw`);
  if (!result.ok) {
    store.withdrawing = false;
    withdrawButton.disabled = false;
    const reference = result.error.requestId ? ` (código de referencia: ${result.error.requestId})` : '';
    showMessage(`No se pudo retirar la obra. ${result.error.message}${reference}`);
    withdrawButton.focus();
    return;
  }
  // La ficha, el lector y la API ya responden 410 (RN-06): fuera la ficha y los capítulos; queda el aviso, con el foco.
  for (const part of [body, author, status, preview, tags, warning, chapters]) if (part) part.hidden = true;
  cover?.replaceChildren();
  if (cover) delete cover.dataset['letter'];
  showMessage('Obra retirada: ya no la ve nadie y la retirada queda en la auditoría.');
  message?.focus();
}

withdrawButton?.addEventListener('click', () => {
  void withdrawComic();
});

async function loadComic(): Promise<void> {
  if (store.loading) return;
  store.loading = true;
  showMessage('Cargando la obra...');
  const result = await api.get<{ comic: ComicDto }>(`/api/comics/${encodeURIComponent(slug)}`);
  if (result.ok) {
    showMessage('');
    renderComic(result.data.comic);
  } else {
    // 404 o 410 si la obra dejó de ser pública desde que se cargó la página; reintentar no lo arregla.
    showMessage(result.error.message, result.status !== 404 && result.status !== 410);
  }
  store.loading = false;
}

void loadComic();
