import { errorMessage } from '../services/api.js';
import { getMe, type UserDto } from '../services/auth.js';
import { getBoard, publishIllustration, type IllustrationDto, type TagCountDto } from '../services/illustrations.js';
import {
  OWN_ILLUSTRATIONS_URL,
  boardQueryString,
  illustrationDescriptionProblem,
  illustrationTagsProblem,
  illustrationTitleProblem,
  imageProblem,
  legacyHashAction,
  pageCount,
  paginationView,
  readBoardState,
  shareAction,
  type BoardState,
} from '../utils/illustrations.js';
import { bindForm, failureOutcome } from '../utils/validate.js';

// /comunidad (CU-18 sin reto; contrato del bloque 6, «Comunidad» y «Páginas»; RN-22).
// - Panel de arriba con un botón principal según la sesión: entrar, «Compartir ilustración» (abre el formulario en un
//   <dialog>) o, para el admin, su panel (D4). «Mis ilustraciones» está en /perfil (D7, 1-dic).
// - Tablero público en columnas, con filtro por etiqueta y páginas: su estado vive en la URL (enlaces normales).
// - Detalle en un <dialog> (D8).
// Todo dato de usuario se pinta con textContent; las imágenes llevan la URL firmada que da la API.

const store = {
  board: readBoardState(new URLSearchParams(location.search)),
  user: null as UserDto | null,
  canShare: false,
};

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium' });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));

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

// --- Detalle (D8) ---

const detail = find<HTMLDialogElement>('#illustration-detail');

function openDetail(illustration: IllustrationDto): void {
  if (!detail) return;
  const title = detail.querySelector<HTMLElement>('#illustration-detail-title');
  const image = detail.querySelector<HTMLImageElement>('[data-detail-image]');
  const meta = detail.querySelector<HTMLElement>('[data-detail-meta]');
  const description = detail.querySelector<HTMLElement>('[data-detail-description]');
  const tags = detail.querySelector<HTMLElement>('[data-detail-tags]');
  if (title) title.textContent = illustration.title;
  if (image) {
    image.width = illustration.width;
    image.height = illustration.height;
    image.alt = illustration.title;
    image.src = illustration.url;
  }
  if (meta) meta.textContent = `De ${illustration.author.displayName} · ${formatDate(illustration.publishedAt)}`;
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
}

// Al cerrar se suelta la imagen: no sigue descargándose ni queda la anterior al abrir otra.
detail?.addEventListener('close', () => detail.querySelector<HTMLImageElement>('[data-detail-image]')?.removeAttribute('src'));
// Un clic en el fondo (fuera de la caja) cierra el detalle. El fondo y el relleno de la caja tienen el mismo target
// (el propio <dialog>), así que se mira si el punto cae fuera del rectángulo. Con teclado (Enter o Espacio en un
// botón) el clic llega sin coordenadas: no cuenta.
detail?.addEventListener('click', (event) => {
  if (event.target !== detail || (event.clientX === 0 && event.clientY === 0)) return;
  const box = detail.getBoundingClientRect();
  const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  if (outside) detail.close();
});

// --- Tablero ---

const boardLink = (state: BoardState) => `/comunidad${boardQueryString(state)}#tablero`;

function tagLink(tag: string, text: string, current: boolean): HTMLAnchorElement {
  const link = element('a', current ? 'tag-filter__link tag-filter__link--active' : 'tag-filter__link', text);
  link.href = boardLink({ tag, page: 1 });
  if (current) link.setAttribute('aria-current', 'true');
  return link;
}

function renderTags(tags: readonly TagCountDto[]): void {
  const nav = find('[data-board-tags]');
  if (!nav) return;
  nav.replaceChildren();
  // La etiqueta del filtro siempre aparece, aunque no esté entre las más usadas.
  const shown = store.board.tag && !tags.some((item) => item.tag === store.board.tag) ? [{ tag: store.board.tag, count: 0 }, ...tags] : tags;
  nav.hidden = shown.length === 0;
  if (nav.hidden) return;
  const all = element('a', store.board.tag ? 'tag-filter__link' : 'tag-filter__link tag-filter__link--active', 'Todas');
  all.href = boardLink({ tag: null, page: 1 });
  if (!store.board.tag) all.setAttribute('aria-current', 'true');
  nav.append(all);
  for (const { tag, count } of shown) {
    nav.append(tagLink(tag, count > 0 ? `#${tag} (${count})` : `#${tag}`, tag === store.board.tag));
  }
}

function boardTile(illustration: IllustrationDto): HTMLLIElement {
  const item = element('li', 'illustration-board__item');
  const button = element('button', 'illustration-tile');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  const caption = element('span', 'illustration-tile__caption');
  caption.append(
    element('strong', 'illustration-tile__title', illustration.title),
    element('span', 'illustration-tile__author', `De ${illustration.author.displayName}`),
  );
  // width y height reservan el hueco antes de que llegue la imagen. alt vacío: el título ya está en el pie.
  const image = element('img', 'illustration-tile__image');
  image.width = illustration.width;
  image.height = illustration.height;
  image.alt = '';
  image.loading = 'lazy';
  image.src = illustration.url;
  button.append(image, caption);
  button.addEventListener('click', () => openDetail(illustration));
  item.append(button);
  return item;
}

async function loadBoard(): Promise<void> {
  const list = find('[data-board-list]');
  const message = find('[data-board-message]');
  const status = find('[data-board-status]');
  if (!list || !message) return;
  message.hidden = false;
  message.textContent = 'Cargando las ilustraciones…';
  const result = await getBoard(store.board);
  if (!result.ok) {
    list.replaceChildren();
    message.textContent = errorMessage(result.error);
    return;
  }
  const { illustrations, tags, total, pageSize } = result.data;
  renderTags(tags);
  list.replaceChildren(...illustrations.map(boardTile));
  const filter = store.board.tag ? ` con la etiqueta #${store.board.tag}` : '';
  if (illustrations.length === 0) {
    message.textContent =
      total > 0 ? 'Esta página no tiene ilustraciones.' : store.board.tag ? `Todavía no hay ilustraciones${filter}.` : 'Todavía no hay ilustraciones. ¡Comparte la primera!';
  } else {
    message.textContent = '';
  }
  message.hidden = message.textContent === '';
  if (status) status.textContent = total === 1 ? `1 ilustración${filter}.` : `${total} ilustraciones${filter}.`;
  renderPagination(find('[data-board-pagination]'), store.board.page, pageCount(total, pageSize), (page) => boardLink({ ...store.board, page }));
}

// --- Compartir (D2–D6): botón principal y formulario en su <dialog> ---

const shareDialog = find<HTMLDialogElement>('#share-dialog');
const shareForm = find<HTMLFormElement>('[data-share-form]');
const shareOpen = find<HTMLButtonElement>('[data-share-open]');
const shareStatus = find('[data-share-status]');

// bindForm marca el formulario con aria-busy mientras envía: entonces no se cierra (ni con Escape ni con Cancelar).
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
      if (!result.ok) return failureOutcome(result.status, result.error);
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
