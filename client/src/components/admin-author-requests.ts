import { errorMessage } from '../services/api.js';
import { approveAuthorRequest, listAuthorRequests, rejectAuthorRequest, type AdminAuthorRequestDto } from '../services/author-requests.js';

// «Solicitudes de autor» en /admin (2-dic): las pendientes, con sus datos y las muestras en miniatura (URL firmada),
// «Aprobar» y «Rechazar» con motivo obligatorio. Datos de usuario con textContent.
const REJECTION_REASON_MAX = 500; // = server/src/config/limits.ts

function text(tag: string, className: string, value: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = value;
  return el;
}

function item(request: AdminAuthorRequestDto, reload: () => Promise<void>, message: HTMLElement): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'author-request__item';
  li.append(
    text('h3', 'author-request__legend', `${request.artistName} · ${request.user.displayName} (${request.user.email})`),
    text('p', 'author-request__reason', request.motivation),
  );
  if (request.portfolioUrl) {
    const link = document.createElement('a');
    link.href = request.portfolioUrl;
    link.rel = 'noopener noreferrer nofollow';
    link.target = '_blank';
    link.textContent = 'Portafolio';
    li.append(link);
  }
  li.append(text('p', 'author-request__status', `${request.comicTitle} · ${request.genre.name}`), text('p', 'author-request__reason', request.synopsis));
  const thumbs = document.createElement('div');
  thumbs.className = 'author-request__thumbs';
  request.samples.forEach((sample, i) => {
    const a = document.createElement('a');
    a.href = sample.url;
    a.target = '_blank';
    a.rel = 'noopener';
    const img = document.createElement('img');
    img.className = 'author-request__thumb';
    img.src = sample.url;
    img.loading = 'lazy';
    img.alt = `Página de muestra ${i + 1} de «${request.comicTitle}»`;
    a.append(img);
    thumbs.append(a);
  });
  li.append(thumbs);

  const form = document.createElement('form');
  form.className = 'form author-request__actions';
  const reasonId = `author-request-reason-${request.id}`;
  const label = text('label', 'form__label', 'Motivo del rechazo');
  label.setAttribute('for', reasonId);
  const reason = document.createElement('textarea');
  reason.className = 'form__input form__textarea';
  reason.id = reasonId;
  reason.rows = 2;
  reason.maxLength = REJECTION_REASON_MAX;
  const approve = text('button', 'button button--primary', 'Aprobar') as HTMLButtonElement;
  approve.type = 'button';
  const reject = text('button', 'button button--outline', 'Rechazar') as HTMLButtonElement;
  reject.type = 'submit';
  form.append(label, reason, approve, reject);
  li.append(form);

  const act = async (run: () => ReturnType<typeof approveAuthorRequest>, done: string) => {
    approve.disabled = reject.disabled = true;
    const result = await run();
    approve.disabled = reject.disabled = false;
    message.textContent = result.ok ? done : errorMessage(result.error);
    if (result.ok) await reload();
    message.focus();
  };
  approve.addEventListener('click', () => void act(() => approveAuthorRequest(request.id), `Solicitud de ${request.user.displayName} aprobada: ya es autor.`));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = reason.value.trim();
    if (!value) {
      message.textContent = 'Escribe el motivo del rechazo';
      reason.focus();
      return;
    }
    void act(() => rejectAuthorRequest(request.id, value), `Solicitud de ${request.user.displayName} rechazada.`);
  });
  return li;
}

export async function setUpAdminAuthorRequests(section: HTMLElement): Promise<void> {
  const list = section.querySelector<HTMLElement>('[data-rows="author-requests"]');
  const message = section.querySelector<HTMLElement>('[data-message="author-requests"]');
  if (!list || !message) return;
  const reload = async (): Promise<void> => {
    const result = await listAuthorRequests();
    if (!result.ok) {
      message.textContent = errorMessage(result.error);
      return;
    }
    list.replaceChildren(...result.data.requests.map((request) => item(request, reload, message)));
    if (result.data.requests.length === 0) message.textContent = 'No hay solicitudes pendientes.';
    else if (message.textContent === 'Cargando solicitudes…') message.textContent = '';
  };
  await reload();
}
