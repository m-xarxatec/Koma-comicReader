import { favoriteButton, illustrationFavorite } from '../components/favorite-button.js';
import { setBusy } from '../components/gallery.js';
import { illustrationTile, tagLink } from '../components/illustration-board.js';
import { setUpIllustrationDetail } from '../components/illustration-detail.js';
import { errorMessage } from '../services/api.js';
import { getMe, type UserDto } from '../services/auth.js';
import { getBoard, publishIllustration, type TagCountDto } from '../services/illustrations.js';
import {
  OWN_ILLUSTRATIONS_URL,
  boardActions,
  boardCountText,
  boardEmptyText,
  boardHref,
  illustrationDescriptionProblem,
  illustrationTagsProblem,
  illustrationTitleProblem,
  imageProblem,
  legacyHashAction,
  pageCount,
  paginationView,
  readBoardState,
  shareAction,
} from '../utils/illustrations.js';
import { bindForm, failureOutcome } from '../utils/validate.js';

// /comunidad (CU-18 sin reto; contrato del bloque 6, «Comunidad» y «Páginas»; RN-22).
// - Panel de arriba con un botón principal según la sesión: entrar, «Compartir ilustración» (abre el formulario en un
//   <dialog>) o, para el admin, su panel (D4). «Mis ilustraciones» está en /perfil (D7, 1-dic).
// - Tablero público en columnas, con la búsqueda de la cabecera, filtro por etiqueta y páginas: su estado vive en la URL
//   (enlaces y formulario normales).
// - Cada ilustración y su detalle en un <dialog> (D8): components/illustration-board.ts e illustration-detail.ts.
// Todo dato de usuario se pinta con textContent; las imágenes llevan la URL firmada que da la API.

const store = {
  board: readBoardState(new URLSearchParams(location.search)),
  user: null as UserDto | null,
  canShare: false,
  loadingBoard: false,
};

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector);

// Enlace antiguo a «Mis ilustraciones», que ahora está en /perfil (replace: no queda en el historial).
if (legacyHashAction(location.hash) === 'mine') location.replace(OWN_ILLUSTRATIONS_URL);

// Hasta saber la sesión no se enseña ningún botón: así no asoma «Entra para compartir» a quien ya la tiene. El hueco
// se reserva (visibility), sin saltos. Sin JS, este atributo no se pone y se ve el de entrar.
const shareActions = find('[data-share-actions]');
shareActions?.setAttribute('data-share-pending', '');

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// --- Paginación del tablero (misma forma que la del catálogo) ---

function pageControl(label: string, target: string | null): HTMLElement {
  if (target === null) return element('span', 'button button--outline catalog-pagination__disabled', label);
  const link = element('a', 'button button--outline', label);
  link.href = target;
  return link;
}

function renderPagination(nav: HTMLElement | null, page: number, pages: number, target: (page: number) => string): void {
  if (!nav) return;
  nav.replaceChildren();
  const view = paginationView(page, pages);
  nav.hidden = view.kind === 'hidden';
  if (view.kind === 'hidden') return;
  // Más allá de la última página (un enlace antiguo, o sin resultados): solo la vuelta atrás, siempre activa.
  if (view.kind === 'back') {
    nav.append(pageControl('Anterior', target(view.to)));
    return;
  }
  nav.append(
    pageControl('Anterior', page > 1 ? target(page - 1) : null),
    element('span', 'catalog-pagination__current', `Página ${page} de ${pages}`),
    pageControl('Siguiente', page < pages ? target(page + 1) : null),
  );
}

// --- Tablero ---

// Buscador de la cabecera: conserva lo buscado y lleva al tablero. Una búsqueda nueva empieza sin etiqueta ni página.
const searchForm = find<HTMLFormElement>('.site-search');
const searchInput = find<HTMLInputElement>('.site-search__input');
if (searchForm) searchForm.action = boardHref({ tag: null, page: 1 });
if (searchInput) searchInput.value = store.board.q ?? '';

function showActions(total: number): void {
  const actions = boardActions(total, store.board);
  const clear = find<HTMLAnchorElement>('[data-board-clear]');
  const all = find('[data-board-all]');
  if (clear) {
    clear.href = boardHref({ tag: store.board.tag, page: 1 });
    clear.hidden = !actions.clear;
  }
  if (all) all.hidden = !actions.all;
}

const openDetail = setUpIllustrationDetail();

function renderTags(tags: readonly TagCountDto[]): void {
  const nav = find('[data-board-tags]');
  if (!nav) return;
  nav.replaceChildren();
  const { tag: chosen, q = '' } = store.board;
  // La elegida va la primera, a la vista en la fila desplazable del móvil, aunque no esté entre las más usadas.
  const shown = chosen ? [tags.find(({ tag }) => tag === chosen) ?? { tag: chosen, count: 0 }, ...tags.filter(({ tag }) => tag !== chosen)] : tags;
  nav.hidden = shown.length === 0;
  if (nav.hidden) return;
  const all = element('a', chosen ? 'tag-filter__link' : 'tag-filter__link tag-filter__link--active', 'Todas');
  all.href = boardHref({ q, tag: null, page: 1 });
  if (!chosen) all.setAttribute('aria-current', 'true');
  nav.append(all);
  for (const { tag, count } of shown) {
    nav.append(tagLink(tag, count > 0 ? `#${tag} (${count})` : `#${tag}`, tag === chosen, q));
  }
}

const boardRetry = find<HTMLButtonElement>('[data-board-retry]');
boardRetry?.addEventListener('click', () => void loadBoard());

async function loadBoard(): Promise<void> {
  const list = find('[data-board-list]');
  const message = find('[data-board-message]');
  const status = find('[data-board-status]');
  if (!list || !message || store.loadingBoard) return;
  store.loadingBoard = true;
  setBusy(boardRetry, true);
  message.hidden = false;
  message.textContent = 'Cargando las ilustraciones…';
  const result = await getBoard(store.board);
  store.loadingBoard = false;
  setBusy(boardRetry, false);
  const focused = boardRetry !== null && document.activeElement === boardRetry;
  if (boardRetry) boardRetry.hidden = result.ok;
  if (!result.ok) {
    list.replaceChildren();
    message.textContent = errorMessage(result.error);
    return;
  }
  const { illustrations, tags, total, pageSize } = result.data;
  renderTags(tags);
  list.replaceChildren(
    ...illustrations.map((illustration) =>
      illustrationTile(illustration, () => openDetail(illustration), { heart: favoriteButton(illustrationFavorite(illustration)) }),
    ),
  );
  message.textContent = illustrations.length === 0 ? boardEmptyText(total, store.board) : '';
  message.hidden = message.textContent === '';
  if (status) status.textContent = boardCountText(total, store.board);
  showActions(total);
  renderPagination(find('[data-board-pagination]'), store.board.page, pageCount(total, pageSize), (page) => boardHref({ ...store.board, page }));
  // El botón que tenía el foco se ha ocultado: pasa a lo primero del tablero o, si está vacío, a su aviso.
  if (focused) {
    message.tabIndex = -1;
    (list.querySelector<HTMLElement>('a, button') ?? message).focus({ preventScroll: true });
  }
}

// --- Compartir (D2–D6): botón principal y formulario en su <dialog> ---

const shareDialog = find<HTMLDialogElement>('#share-dialog');
const shareForm = find<HTMLFormElement>('[data-share-form]');
const shareOpen = find<HTMLButtonElement>('[data-share-open]');
const shareStatus = find('[data-share-status]');

// bindForm marca el formulario con aria-busy mientras envía: entonces Cancelar no lo cierra y un Escape tampoco; un segundo
// Escape seguido, en Chromium, sí (no deja cancelarlo): si el envío falla, se vuelve a abrir.
const sending = () => shareForm?.getAttribute('aria-busy') === 'true';

function openShare(): void {
  if (!store.canShare || !shareDialog || shareDialog.open) return;
  shareDialog.showModal();
}

// Aviso en la página tras publicar (role="status"), con el enlace a «Mis ilustraciones». Texto con nodos de texto.
function announceShared(title: string): void {
  if (!shareStatus) return;
  const link = element('a', 'community__notice-link', 'Mis ilustraciones');
  link.href = OWN_ILLUSTRATIONS_URL;
  shareStatus.replaceChildren(`«${title}» está en revisión. La verás en el tablero cuando se apruebe; mientras, sigue su estado en `, link, '.');
}

function setUpShare(user: UserDto | null): void {
  const action = shareAction(user);
  const guest = find('[data-share-guest]');
  const admin = find('[data-share-admin]');
  if (guest) guest.hidden = action !== 'guest';
  if (admin) admin.hidden = action !== 'admin';
  if (shareOpen) shareOpen.hidden = action !== 'share';
  shareActions?.removeAttribute('data-share-pending');

  const fileInput = find<HTMLInputElement>('#share-image');
  const cancel = shareDialog?.querySelector<HTMLButtonElement>('[data-share-cancel]');
  if (action !== 'share' || !shareDialog || !shareForm || !shareOpen || !fileInput || !cancel) return;

  store.canShare = true;
  shareForm.hidden = false;
  shareOpen.addEventListener('click', openShare);
  cancel.addEventListener('click', () => {
    if (!sending()) shareDialog.close();
  });
  shareDialog.addEventListener('cancel', (event) => {
    if (sending()) event.preventDefault();
  });
  // También al abrirlo un enlace antiguo (#compartir): el foco vuelve siempre al botón que lo abre.
  shareDialog.addEventListener('close', () => shareOpen.focus());

  const file = () => fileInput.files?.[0] ?? null;
  bindForm(
    shareForm,
    {
      image: () => imageProblem(file()),
      title: illustrationTitleProblem,
      description: illustrationDescriptionProblem,
      tags: illustrationTagsProblem,
    },
    async (values) => {
      const image = file();
      if (!image) return { ok: false, message: 'Elige una imagen', fields: { image: 'Elige una imagen' } };
      shareStatus?.replaceChildren();
      const result = await publishIllustration({
        image,
        title: values['title'] ?? '',
        description: values['description'] ?? '',
        tags: values['tags'] ?? '',
      });
      // Error: dentro del diálogo, sin perder lo escrito (bindForm lo pinta junto a cada campo o en el aviso).
      if (!result.ok) {
        if (!shareDialog.open) shareDialog.showModal();
        return failureOutcome(result.status, result.error);
      }
      shareForm.reset();
      shareDialog.close();
      announceShared(result.data.illustration.title);
      return { ok: true };
    },
  );
  for (const button of shareForm.querySelectorAll<HTMLButtonElement>('button[data-needs-js]')) button.disabled = false;
}

function followHash(): void {
  const action = legacyHashAction(location.hash);
  if (action === 'mine') location.replace(OWN_ILLUSTRATIONS_URL);
  else if (action === 'share') openShare();
}

async function setUpSession(): Promise<void> {
  const me = await getMe();
  store.user = me.ok ? me.data.user : null;
  setUpShare(store.user);
  followHash();
  window.addEventListener('hashchange', followHash);
}

void setUpSession();
void loadBoard();
