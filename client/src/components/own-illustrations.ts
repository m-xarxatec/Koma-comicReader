import { errorMessage } from '../services/api.js';
import { getOwnIllustrations, withdrawIllustration, type OwnIllustrationDto } from '../services/illustrations.js';
import { ownIllustrationState, pageCount, paginationView } from '../utils/illustrations.js';
import { announce, confirmAction, confirmDialogParts, noticeRegion, type ConfirmDialogParts } from './confirm-dialog.js';

// «Mis ilustraciones» (D7; RN-22): las del usuario con su estado, sin las retiradas, con paginación y «Retirar» con el
// diálogo común (D2). Desde el 1-dic va en /perfil (pages/profile.ts la arranca, salvo para el admin, que no publica).
// La sección llega oculta del HTML (sin JS no se ve) y se muestra al arrancar. Datos de usuario con textContent.

interface OwnView {
  title: HTMLElement;
  list: HTMLElement;
  pagination: HTMLElement;
  status: HTMLElement;
  message: HTMLElement;
  dialog: ConfirmDialogParts | null;
  page: number;
  request: number; // el último pedido: una respuesta anterior que llega tarde se descarta
}

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium' });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Aviso de la lista (vacía, cargando o error), con una acción opcional debajo.
function showMessage(view: OwnView, text: string, action?: HTMLElement): void {
  view.message.replaceChildren(element('p', 'own-illustrations__message-text', text));
  if (action) view.message.append(action);
  view.message.hidden = false;
}

// Repintar la lista hace desaparecer el botón que tenía el foco: se lleva al título de la sección.
const focusTitle = (view: OwnView) => view.title.focus();

async function withdraw(view: OwnView, illustration: OwnIllustrationDto, button: HTMLButtonElement): Promise<void> {
  const notice = noticeRegion(button); // antes del diálogo: ya existe cuando haya algo que decir
  if (notice) notice.textContent = '';
  // El diálogo común (components/confirm-dialog.ts, D2); sin sus piezas no se retira nada.
  const confirmed = await confirmAction(view.dialog, {
    title: '¿Retirar la ilustración?',
    text: `«${illustration.title}» dejará de verse y no se podrá recuperar.`,
    confirm: 'Retirar',
    danger: true,
  });
  if (!confirmed) return;
  button.disabled = true;
  view.status.textContent = '';
  const result = await withdrawIllustration(illustration.id);
  // 409: ya estaba retirada (otra pestaña): la lista se recarga igual.
  if (!result.ok && result.status !== 409) {
    announce(notice, errorMessage(result.error), true);
    button.disabled = false;
    // Desactivado perdió el foco: vuelve a él, salvo que ya esté en otro sitio.
    if (document.activeElement === null || document.activeElement === document.body) button.focus();
    return;
  }
  view.status.textContent = `«${illustration.title}» se ha retirado.`;
  // Siempre: la fila se pintó con el estado de entonces (el admin pudo aprobarla o rechazarla después).
  await loadOwn(view);
  focusTitle(view);
}

function ownItem(view: OwnView, illustration: OwnIllustrationDto): HTMLLIElement {
  const item = element('li', 'own-illustrations__item');
  const body = element('div', 'own-illustrations__body');
  const state = ownIllustrationState(illustration);
  const date =
    illustration.status === 'approved' && illustration.publishedAt
      ? `Publicada el ${formatDate(illustration.publishedAt)}`
      : `Enviada el ${formatDate(illustration.createdAt)}`;
  body.append(
    element('h3', 'own-illustrations__title', illustration.title),
    element('span', `status-badge ${state.modifier}`, state.label),
    element('p', 'own-illustrations__meta', date),
  );
  if (state.reason) body.append(element('p', 'own-illustrations__reason', state.reason));
  const button = element('button', 'button button--outline button--danger', 'Retirar');
  button.type = 'button';
  button.setAttribute('aria-label', `Retirar «${illustration.title}»`);
  button.addEventListener('click', () => void withdraw(view, illustration, button));
  body.append(button);

  // width y height reservan el hueco; alt vacío: el título ya está junto a la miniatura.
  const image = element('img', 'own-illustrations__image');
  image.width = illustration.width;
  image.height = illustration.height;
  image.alt = '';
  image.loading = 'lazy';
  image.src = illustration.url;
  item.append(image, body);
  return item;
}

// Paginación con botones (la página no va en la URL de /perfil), con la forma de la del catálogo.
function pageButton(view: OwnView, label: string, page: number | null): HTMLElement {
  if (page === null) return element('span', 'button button--outline catalog-pagination__disabled', label);
  const button = element('button', 'button button--outline', label);
  button.type = 'button';
  button.addEventListener('click', async () => {
    view.page = page;
    await loadOwn(view);
    focusTitle(view);
  });
  return button;
}

function renderPagination(view: OwnView, pages: number): void {
  const nav = view.pagination;
  nav.replaceChildren();
  const shown = paginationView(view.page, pages);
  nav.hidden = shown.kind === 'hidden';
  if (shown.kind === 'hidden') return;
  if (shown.kind === 'back') {
    nav.append(pageButton(view, 'Anterior', shown.to));
    return;
  }
  nav.append(
    pageButton(view, 'Anterior', view.page > 1 ? view.page - 1 : null),
    element('span', 'catalog-pagination__current', `Página ${view.page} de ${pages}`),
    pageButton(view, 'Siguiente', view.page < pages ? view.page + 1 : null),
  );
}

async function loadOwn(view: OwnView): Promise<void> {
  const request = ++view.request;
  const result = await getOwnIllustrations(view.page);
  if (request !== view.request) return;
  if (!result.ok) {
    view.list.replaceChildren();
    view.pagination.hidden = true;
    const retry = element('button', 'button button--outline', 'Reintentar');
    retry.type = 'button';
    retry.addEventListener('click', async () => {
      await loadOwn(view);
      focusTitle(view);
    });
    showMessage(view, errorMessage(result.error), retry);
    return;
  }
  const { illustrations, total, pageSize } = result.data;
  const pages = pageCount(total, pageSize);
  // La última página se vació al retirar: se vuelve a la anterior.
  if (illustrations.length === 0 && total > 0 && view.page > pages) {
    view.page = pages;
    await loadOwn(view);
    return;
  }
  view.list.replaceChildren(...illustrations.map((illustration) => ownItem(view, illustration)));
  if (total === 0) {
    const share = element('a', 'button button--primary', 'Compartir una ilustración');
    share.href = '/comunidad#compartir';
    showMessage(view, 'Todavía no has compartido ninguna ilustración.', share);
  } else {
    view.message.replaceChildren();
    view.message.hidden = true;
  }
  renderPagination(view, pages);
}

// Arranca la sección de la página (id="mis-ilustraciones"): la muestra y carga la primera página. Sin alguna de sus
// piezas no hace nada. Resuelve con la sección ya pintada, para que la página pueda llevar el foco a su título.
export async function setUpOwnIllustrations(root: ParentNode = document): Promise<HTMLElement | null> {
  const section = root.querySelector<HTMLElement>('#mis-ilustraciones');
  const title = root.querySelector<HTMLElement>('#mine-title');
  const list = root.querySelector<HTMLElement>('[data-mine-list]');
  const pagination = root.querySelector<HTMLElement>('[data-mine-pagination]');
  const status = root.querySelector<HTMLElement>('[data-mine-status]');
  const message = root.querySelector<HTMLElement>('[data-mine-message]');
  if (!section || !title || !list || !pagination || !status || !message) return null;
  const view: OwnView = { title, list, pagination, status, message, dialog: confirmDialogParts(root), page: 1, request: 0 };
  section.hidden = false;
  showMessage(view, 'Cargando tus ilustraciones…');
  await loadOwn(view);
  return title;
}
