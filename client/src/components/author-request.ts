import type { TagDto } from './comic-card.js';
import { api, errorMessage } from '../services/api.js';
import { getMe } from '../services/auth.js';
import { getOwnAuthorRequest, sendAuthorRequest, type AuthorRequestDto } from '../services/author-requests.js';
import { bindForm } from '../utils/validate.js';

// «Quiero ser autor» (2-dic) en /perfil: estado de la última solicitud y, si no hay una pendiente ni aprobada, el
// formulario con la obra de muestra. Constantes duplicadas de server/src/config/limits.ts (zod manda).
export const AUTHOR_REQUEST_NAME_MAX = 50;
export const AUTHOR_REQUEST_MOTIVATION_MAX = 1000;
export const AUTHOR_REQUEST_TITLE_MAX = 100;
export const AUTHOR_REQUEST_SYNOPSIS_MAX = 1000;
export const AUTHOR_REQUEST_SAMPLES_MAX = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const length = (min: number, max: number, label: string) => (value: string) => {
  const n = [...value.trim()].length;
  if (n < min) return min <= 1 ? `Escribe ${label}` : `${label[0]!.toUpperCase()}${label.slice(1)}: mínimo ${min} caracteres`;
  return n > max ? `Máximo ${max} caracteres` : null;
};

export function samplesProblem(files: readonly { size: number; type: string }[]): string | null {
  if (files.length === 0) return 'Sube de 1 a 3 páginas de muestra';
  if (files.length > AUTHOR_REQUEST_SAMPLES_MAX) return `Como mucho ${AUTHOR_REQUEST_SAMPLES_MAX} páginas`;
  if (files.some((file) => !IMAGE_TYPES.includes(file.type))) return 'Las páginas deben ser JPG, PNG o WebP';
  if (files.some((file) => file.size > MAX_IMAGE_BYTES)) return 'Cada página puede ocupar hasta 5 MB';
  return null;
}

const STATUS_TEXT: Record<AuthorRequestDto['status'], string> = {
  pending: 'Tu solicitud está pendiente de revisión.',
  approved: 'Solicitud aprobada: ya puedes crear tu obra en tu estudio.',
  rejected: 'Tu solicitud se rechazó. Puedes revisarla y volver a enviarla.',
};

function paintStatus(box: HTMLElement, request: AuthorRequestDto | null): void {
  box.replaceChildren();
  box.hidden = request === null;
  if (!request) return;
  const text = document.createElement('p');
  text.className = `author-request__status author-request__status--${request.status}`;
  text.textContent = STATUS_TEXT[request.status];
  box.append(text);
  if (request.rejectionReason) {
    const reason = document.createElement('p');
    reason.className = 'author-request__reason';
    reason.textContent = `Motivo: ${request.rejectionReason}`;
    box.append(reason);
  }
  if (request.status === 'approved') {
    const link = document.createElement('a');
    link.className = 'button button--primary';
    link.href = '/autor';
    link.textContent = 'Ir a mi estudio';
    box.append(link);
  }
}

export async function setUpAuthorRequest(section: HTMLElement): Promise<void> {
  const form = section.querySelector<HTMLFormElement>('[data-author-request-form]');
  const statusBox = section.querySelector<HTMLElement>('[data-author-request-status]');
  const genre = section.querySelector<HTMLSelectElement>('#author-request-genre');
  const images = section.querySelector<HTMLInputElement>('#author-request-images');
  if (!form || !statusBox || !genre || !images) return;
  const me = await getMe();
  if (!me.ok || !me.data.user || me.data.user.role === 'admin' || me.data.user.isAuthor) return; // sigue oculta
  section.hidden = false;

  const [own, tags] = await Promise.all([getOwnAuthorRequest(), api.get<{ tags: TagDto[] }>('/api/tags')]);
  if (tags.ok) {
    for (const tag of tags.data.tags.filter((t) => t.type === 'genre')) genre.add(new Option(tag.name, tag.slug));
  }
  const show = (request: AuthorRequestDto | null) => {
    paintStatus(statusBox, request);
    form.hidden = request !== null && request.status !== 'rejected';
  };
  if (own.ok) show(own.data.request);
  else paintStatus(statusBox, null);

  bindForm(
    form,
    {
      artistName: length(2, AUTHOR_REQUEST_NAME_MAX, 'el nombre artístico'),
      motivation: length(10, AUTHOR_REQUEST_MOTIVATION_MAX, 'por qué quieres publicar'),
      comicTitle: length(1, AUTHOR_REQUEST_TITLE_MAX, 'el título'),
      synopsis: length(1, AUTHOR_REQUEST_SYNOPSIS_MAX, 'la sinopsis'),
      genre: (value) => (value ? null : 'Elige un género'),
      images: () => samplesProblem([...(images.files ?? [])]),
    },
    async () => {
      const data = new FormData(form);
      const result = await sendAuthorRequest(data);
      if (!result.ok) return { ok: false, message: errorMessage(result.error), ...(result.error.fields && { fields: result.error.fields }) };
      form.reset();
      show(result.data.request);
      statusBox.tabIndex = -1;
      statusBox.focus();
      return { ok: true };
    },
  );
}
