import { errorMessage } from '../services/api.js';
import { getOwnAuthor, saveOwnAuthor, type OwnAuthorDto } from '../services/authors.js';
import { AUTHOR_LINK_FIELDS, AUTHOR_RULES, authorHref, authorInput } from '../utils/authors.js';
import { bindForm, failureOutcome } from '../utils/validate.js';

// «Mi ficha de autor» de /perfil (1-dic): biografía y enlaces de la propia ficha. profile.ts la arranca salvo para el
// admin. La sección llega oculta del HTML (sin JS no se ve); no se escribe ni se guarda hasta la primera
// carga correcta, y después no se vuelve a pedir: reintentar nunca pisa lo escrito.

export function setUpOwnAuthor(): void {
  const section = document.querySelector<HTMLElement>('#mi-ficha');
  const form = document.querySelector<HTMLFormElement>('#own-author-form');
  const note = document.querySelector<HTMLElement>('[data-own-author-note]');
  const view = document.querySelector<HTMLAnchorElement>('[data-own-author-view]');
  const retry = document.querySelector<HTMLButtonElement>('[data-own-author-retry]');
  const submit = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  const status = form?.querySelector<HTMLElement>('[data-form-status]');
  if (!section || !form || !note || !view || !retry || !submit || !status) return;

  const field = (name: string) => form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);

  const lock = (locked: boolean) => {
    for (const name of ['bio', ...AUTHOR_LINK_FIELDS]) {
      const input = field(name);
      if (input) input.disabled = locked;
    }
    submit.disabled = locked;
  };

  let loaded = false;
  const render = (author: OwnAuthorDto) => {
    const visible = author.published && author.slug !== null;
    view.hidden = !visible;
    if (author.slug !== null) view.href = authorHref(author.slug);
    note.textContent = visible ? '' : 'Tu ficha aparecerá cuando tengas algo publicado: una obra o una ilustración aprobada.';
    const bio = field('bio');
    if (bio) bio.value = author.bio ?? '';
    for (const name of AUTHOR_LINK_FIELDS) {
      const input = field(name);
      if (input) input.value = author.links[name] ?? '';
    }
  };

  const load = async () => {
    retry.setAttribute('aria-disabled', 'true'); // no disabled: no pierde el foco durante la carga
    note.textContent = 'Cargando tu ficha…';
    const result = await getOwnAuthor();
    retry.removeAttribute('aria-disabled');
    const focused = document.activeElement === retry;
    retry.hidden = result.ok;
    if (!result.ok) {
      note.textContent = errorMessage(result.error);
      return;
    }
    render(result.data.author);
    loaded = true;
    lock(false);
    if (focused) section.querySelector<HTMLElement>('summary')?.focus();
  };

  form.addEventListener('input', () => {
    status.textContent = '';
  });
  bindForm(form, AUTHOR_RULES, async (values) => {
    status.textContent = '';
    const result = await saveOwnAuthor(authorInput(values));
    // Si se plegó durante la petición, su respuesta y el foco deben quedar visibles.
    const details = form.closest('details');
    if (details) details.open = true;
    if (!result.ok) return failureOutcome(result.status, result.error);
    render(result.data.author);
    status.textContent = 'Ficha guardada.';
    field('bio')?.focus(); // el botón se desactiva durante el envío y el foco no puede quedarse en él
    return { ok: true };
  });

  retry.addEventListener('click', () => {
    if (!loaded && retry.getAttribute('aria-disabled') !== 'true') void load();
  });
  lock(true);
  section.hidden = false;
  void load();
}
