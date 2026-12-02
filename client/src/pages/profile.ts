import { setUpAuthorRequest } from '../components/author-request.js';
import { setUpFavorites } from '../components/favorites.js';
import { setUpOwnAuthor } from '../components/own-author.js';
import { setUpOwnIllustrations } from '../components/own-illustrations.js';
import { errorMessage } from '../services/api.js';
import { paintAvatar } from '../components/avatar.js';
import { icon } from '../components/icon.js';
import { changePassword, deleteAvatar, getProfile, updateProfile, uploadAvatar, type ProfileDto } from '../services/auth.js';
import { PROFILE_LINK_FIELDS, PROFILE_LINK_LABELS, profileLinkProblem } from '../utils/authors.js';
import { getSubscription, openPortal, periodText } from '../services/payments.js';
import {
  aboutProblem,
  avatarProblem,
  bindForm,
  type Rules,
  textLength,
  confirmationOf,
  currentPasswordProblem,
  displayNameProblem,
  failureOutcome,
  passwordProblem,
} from '../utils/validate.js';

// Página /perfil (CU-23). El servidor ya pintó los datos de la cuenta (escapados) y el plan (data-plan). Aquí
// se envían los dos formularios por api.ts y, al acertar, se actualiza con textContent lo que muestra el
// nombre: la cabecera de la página, el avatar y la cabecera del sitio. Desde el 2-dic, también la foto, «Sobre mí» y
// las redes (sección #datos) y la contraseña en #configuracion.

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' });

// Store mínimo (2-dic): el nombre guardado y el perfil de GET /api/me/profile.
const store: { displayName: string; profile: ProfileDto | null } = {
  displayName: document.querySelector<HTMLElement>('[data-display-name]')?.textContent ?? '',
  profile: null,
};

// Repinta lo que depende del nombre y del perfil: la cabecera de la página y el avatar de la cabecera del sitio.
function paintProfile(): void {
  const avatarUrl = store.profile?.avatarUrl ?? null;
  for (const box of document.querySelectorAll<HTMLElement>('[data-profile-avatar], .site-header__avatar')) {
    paintAvatar(box, store.displayName, avatarUrl);
  }
  document.querySelector('[data-header-avatar]')?.setAttribute('aria-label', `Mi perfil: ${store.displayName}`);
  const removeButton = document.querySelector<HTMLButtonElement>('[data-avatar-remove]');
  if (removeButton) removeButton.hidden = avatarUrl === null;
  if (!store.profile) return;
  paintSummaries(store.profile);

  const about = document.querySelector<HTMLElement>('[data-profile-about]');
  if (about) {
    about.textContent = store.profile.about ?? '';
    about.hidden = !store.profile.about;
  }
  const list = document.querySelector<HTMLUListElement>('[data-profile-links]');
  if (list) {
    const profile = store.profile;
    const items = PROFILE_LINK_FIELDS.flatMap((field) => {
      const href = profile[field];
      // El servidor ya los comprobó; aquí se vuelve a exigir https antes de ponerlos en un href.
      if (!href || !href.startsWith('https://')) return [];
      const link = document.createElement('a');
      link.className = 'profile-page__link';
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer me';
      link.setAttribute('aria-label', `${PROFILE_LINK_LABELS[field]} (se abre en una pestaña nueva)`);
      link.append(icon(`icon-${field === 'website' ? 'web' : field}`));
      const item = document.createElement('li');
      item.append(link);
      return [item];
    });
    list.replaceChildren(...items);
    list.hidden = items.length === 0;
  }
}

// Resumen gris de las filas de «Datos» (todo con textContent): «Sobre mí» recortado a su primera línea y los iconos de
// las redes que hay (con su nombre solo para lectores de pantalla).
const SUMMARY_ABOUT_MAX = 60;
function paintSummaries(profile: ProfileDto): void {
  const about = document.querySelector<HTMLElement>('[data-summary="about"]');
  if (about) {
    const line = (profile.about ?? '').split('\n').find((text) => text.trim() !== '')?.trim() ?? '';
    const chars = [...line];
    about.textContent = chars.length === 0 ? 'Sin escribir' : chars.length > SUMMARY_ABOUT_MAX ? `${chars.slice(0, SUMMARY_ABOUT_MAX).join('').trimEnd()}…` : line;
  }
  const networks = document.querySelector<HTMLElement>('[data-summary="networks"]');
  if (networks) {
    const fields = PROFILE_LINK_FIELDS.filter((field) => profile[field]);
    if (fields.length === 0) {
      networks.textContent = 'Ninguna';
    } else {
      const icons = document.createElement('span');
      icons.className = 'settings-row__networks';
      icons.setAttribute('aria-hidden', 'true');
      icons.append(...fields.map((field) => icon(`icon-${field === 'website' ? 'web' : field}`, 'icon icon--small')));
      const names = document.createElement('span');
      names.className = 'visually-hidden';
      names.textContent = fields.map((field) => PROFILE_LINK_LABELS[field]).join(', ');
      networks.replaceChildren(icons, names);
    }
  }
}

// Filas plegables (2-dic): cada una es un botón (aria-expanded, aria-controls) y su panel; solo una abierta a la vez,
// en toda la página. Al abrir, el foco va al primer campo; al cerrar, de vuelta a la fila. Sin JS se ven todas abiertas.
const rows = [...document.querySelectorAll<HTMLElement>('[data-settings-row]')];
const live = document.createElement('p'); // los avisos de los paneles plegados no se leen: este los repite
live.className = 'visually-hidden';
live.setAttribute('role', 'status');
document.querySelector('main')?.append(live);

function triggerOf(row: HTMLElement): HTMLButtonElement | null {
  return row.querySelector<HTMLButtonElement>('[data-settings-trigger]');
}
function setRow(row: HTMLElement, open: boolean): void {
  row.classList.toggle('settings-row--open', open);
  triggerOf(row)?.setAttribute('aria-expanded', String(open));
}
function openRow(row: HTMLElement, focus: boolean): void {
  for (const other of rows) if (other !== row) setRow(other, false);
  setRow(row, true);
  if (!focus) return;
  const field = row.querySelector<HTMLElement>('.settings-row__panel input:not([type="hidden"]):not([readonly]), .settings-row__panel textarea');
  // El panel acaba de pasar de visibility: hidden a visible; el foco se pide ya (visible desde el primer fotograma).
  field?.focus({ preventScroll: false });
}
function closeRow(row: HTMLElement, message = '', focus = true): void {
  setRow(row, false);
  if (focus) triggerOf(row)?.focus();
  if (message) live.textContent = message;
}
function rowOf(form: HTMLElement): HTMLElement | null {
  return form.closest<HTMLElement>('[data-settings-row]');
}
// Quita los avisos de error de un formulario (al cancelar).
function clearErrors(form: HTMLFormElement): void {
  for (const error of form.querySelectorAll<HTMLElement>('.form__error')) {
    error.hidden = true;
    error.textContent = '';
  }
  for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
  const status = form.querySelector<HTMLElement>('[data-form-status]');
  if (status) status.textContent = '';
}
// «Cancelar»: deja el formulario como estaba guardado, cierra la fila y devuelve el foco a ella.
const restorers = new Map<HTMLFormElement, () => void>();
for (const row of rows) {
  triggerOf(row)?.addEventListener('click', () => {
    if (row.classList.contains('settings-row--open')) closeRow(row);
    else openRow(row, true);
  });
  row.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && row.classList.contains('settings-row--open') && !event.defaultPrevented) closeRow(row);
  });
  const form = row.querySelector<HTMLFormElement>('form');
  row.querySelector('[data-settings-cancel]')?.addEventListener('click', () => {
    if (form) {
      form.reset();
      restorers.get(form)?.();
      clearErrors(form);
    }
    closeRow(row);
  });
}
for (const row of rows) setRow(row, false);
for (const list of document.querySelectorAll<HTMLElement>('[data-settings-list]')) list.dataset['ready'] = '';

// Fin del periodo Premium: el servidor deja la fecha en ISO (sin JS se lee así) y aquí se formatea en local.
const premiumUntil = document.querySelector<HTMLElement>('[data-premium-until]');
const until = premiumUntil?.dataset['premiumUntil'];
if (premiumUntil && until) premiumUntil.textContent = dateFormat.format(new Date(until));

// Si se plegó la fila durante la petición, su respuesta y el destino del foco deben quedar visibles.
function revealForm(form: HTMLFormElement): void {
  const row = rowOf(form);
  if (row && !row.classList.contains('settings-row--open')) openRow(row, false);
}

// Aviso de éxito del formulario (role="status", siempre en el árbol). Se borra al volver a escribir.
function statusOf(form: HTMLFormElement): (message: string) => void {
  const status = form.querySelector<HTMLElement>('[data-form-status]');
  form.addEventListener('input', () => {
    if (status) status.textContent = '';
  });
  return (message) => {
    if (status) status.textContent = message;
  };
}

const profileForm = document.querySelector<HTMLFormElement>('#profile-form');
const nameInput = document.querySelector<HTMLInputElement>('#profile-display-name');
if (profileForm && nameInput) {
  const setStatus = statusOf(profileForm);
  // El botón llega desactivado del HTML: sin JS no hay forma de enviar un PATCH.
  for (const button of profileForm.querySelectorAll<HTMLButtonElement>('button[data-needs-js]')) button.disabled = false;
  restorers.set(profileForm, () => {
    nameInput.value = store.displayName;
  });
  bindForm(profileForm, { displayName: displayNameProblem }, async (values) => {
    setStatus('');
    const result = await updateProfile({ displayName: values['displayName'] ?? '' });
    revealForm(profileForm);
    if (!result.ok) return failureOutcome(result.status, result.error);

    const { displayName } = result.data.user; // ya recortado por el servidor
    nameInput.value = displayName;
    for (const element of document.querySelectorAll<HTMLElement>('[data-display-name], [data-user-name]')) {
      element.textContent = displayName;
    }
    store.displayName = displayName;
    store.profile = result.data.profile;
    paintProfile();
    setStatus('Nombre guardado.');
    closeRow(rowOf(profileForm)!, 'Nombre guardado.');
    return { ok: true };
  });
}

// Foto (2-dic): vista previa en un canvas (la CSP no admite blob: ni data: en img-src), subir y quitar.
const avatarForm = document.querySelector<HTMLFormElement>('#avatar-form');
const avatarInput = document.querySelector<HTMLInputElement>('#avatar-image');
const preview = document.querySelector<HTMLCanvasElement>('[data-avatar-preview]');
if (avatarForm && avatarInput) {
  const setStatus = statusOf(avatarForm);
  for (const button of avatarForm.querySelectorAll<HTMLButtonElement>('button[data-needs-js]')) button.disabled = false;
  const chosen = () => avatarInput.files?.[0] ?? null;
  restorers.set(avatarForm, () => {
    if (preview) preview.hidden = true;
  });

  avatarInput.addEventListener('change', async () => {
    const file = chosen();
    if (!preview) return;
    preview.hidden = true;
    if (!file || avatarProblem(file)) return;
    try {
      const bitmap = await createImageBitmap(file);
      const context = preview.getContext('2d');
      if (!context) return;
      // Recorte centrado y cuadrado, como object-fit: cover.
      const side = Math.min(bitmap.width, bitmap.height);
      context.clearRect(0, 0, preview.width, preview.height);
      context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, preview.width, preview.height);
      bitmap.close();
      preview.hidden = false;
    } catch {
      // Una imagen que el navegador no sabe leer: sin vista previa; el servidor dirá si vale.
    }
  });

  bindForm(avatarForm, {
    image: () => {
      const file = chosen();
      return file ? avatarProblem(file) : 'Elige una foto';
    },
  }, async () => {
    setStatus('');
    const file = chosen();
    if (!file) return { ok: false, message: 'Elige una foto' };
    const result = await uploadAvatar(file);
    if (!result.ok) return failureOutcome(result.status, result.error);
    store.profile = result.data.profile;
    paintProfile();
    avatarForm.reset();
    if (preview) preview.hidden = true;
    setStatus('Foto guardada.');
    closeRow(rowOf(avatarForm)!, 'Foto guardada.');
    return { ok: true };
  });

  const removeButton = avatarForm.querySelector<HTMLButtonElement>('[data-avatar-remove]');
  removeButton?.addEventListener('click', async () => {
    removeButton.disabled = true;
    setStatus('');
    const result = await deleteAvatar();
    removeButton.disabled = false;
    const formError = avatarForm.querySelector<HTMLElement>('[data-form-error]');
    if (formError) formError.hidden = result.ok;
    if (!result.ok) {
      if (formError) formError.textContent = errorMessage(result.error); // role="alert"
      return;
    }
    store.profile = result.data.profile;
    paintProfile();
    setStatus('Foto quitada.');
    closeRow(rowOf(avatarForm)!, 'Foto quitada.'); // el botón se oculta: el foco vuelve a la fila
  });
}

// «Sobre mí» y redes (2-dic): dos formularios, cada uno con PATCH /api/me y el nombre guardado. El contador cuenta como
// el servidor.
const aboutForm = document.querySelector<HTMLFormElement>('#about-form');
const networksForm = document.querySelector<HTMLFormElement>('#networks-form');
const aboutInput = document.querySelector<HTMLTextAreaElement>('#profile-about');
const aboutCount = document.querySelector<HTMLElement>('[data-about-count]');
const updateCount = () => {
  if (aboutInput && aboutCount) aboutCount.textContent = String(textLength(aboutInput.value, true));
};
aboutInput?.addEventListener('input', updateCount);

// Rellena los formularios con lo guardado (las redes, ya como URL completa).
function fillAboutForm(): void {
  if (!store.profile) return;
  const profile = store.profile;
  if (aboutInput) aboutInput.value = profile.about ?? '';
  for (const field of PROFILE_LINK_FIELDS) {
    const input = networksForm?.elements.namedItem(field);
    if (input instanceof HTMLInputElement) input.value = profile[field] ?? '';
  }
  updateCount();
}

function setUpProfileFields(form: HTMLFormElement, rules: Rules, pick: (values: Record<string, string>) => Record<string, string>, saved: string): void {
  const setStatus = statusOf(form);
  for (const button of form.querySelectorAll<HTMLButtonElement>('button[data-needs-js]')) button.disabled = false;
  restorers.set(form, fillAboutForm);
  bindForm(form, rules, async (values) => {
    setStatus('');
    const result = await updateProfile({ displayName: store.displayName, ...pick(values) });
    revealForm(form);
    if (!result.ok) return failureOutcome(result.status, result.error);
    store.profile = result.data.profile;
    fillAboutForm();
    paintProfile();
    setStatus(saved);
    closeRow(rowOf(form)!, saved);
    return { ok: true };
  });
}
if (aboutForm) {
  setUpProfileFields(aboutForm, { about: aboutProblem }, (values) => ({ about: values['about'] ?? '' }), '«Sobre mí» guardado.');
}
if (networksForm) {
  const rules = Object.fromEntries(PROFILE_LINK_FIELDS.map((field) => [field, (value: string) => profileLinkProblem(field, value)]));
  setUpProfileFields(networksForm, rules, (values) => Object.fromEntries(PROFILE_LINK_FIELDS.map((field) => [field, (values[field] ?? '').trim()])), 'Redes guardadas.');
}

const passwordForm = document.querySelector<HTMLFormElement>('#password-form');
if (passwordForm) {
  const setStatus = statusOf(passwordForm);
  // Como el del nombre: sin JS el envío nativo mostraría la respuesta JSON como página (aviso en el noscript).
  for (const button of passwordForm.querySelectorAll<HTMLButtonElement>('button[data-needs-js]')) button.disabled = false;
  // Mismo orden que el formulario (el foco del primer error lo decide bindForm).
  const rules = {
    currentPassword: currentPasswordProblem,
    newPassword: passwordProblem,
    newPasswordConfirm: confirmationOf('newPassword'),
  };
  bindForm(passwordForm, rules, async (values) => {
    setStatus('');
    // Solo los campos del contrato: la confirmación se queda en el cliente.
    const result = await changePassword(values['currentPassword'] ?? '', values['newPassword'] ?? '');
    revealForm(passwordForm);
    if (!result.ok) return failureOutcome(result.status, result.error);

    // RN-15: la respuesta trae la cookie nueva; esta sesión sigue abierta y las demás se cierran.
    passwordForm.reset();
    setStatus('Contraseña cambiada. Se ha cerrado la sesión en los demás dispositivos.');
    closeRow(rowOf(passwordForm)!, 'Contraseña cambiada. Se ha cerrado la sesión en los demás dispositivos.');
    return { ok: true };
  });
}

// D18: con premium, "Se cancela el …" si la suscripción está cancelada al fin de periodo (CU-27), y "Gestionar
// suscripción" abre el portal de Stripe o el pago simulado.
// Va al final y sin await en el nivel superior: mientras se pide la suscripción, los formularios ya tienen bindForm
// (si no, el de la contraseña se enviaría de forma nativa y la respuesta JSON saldría como página).
async function setUpPremium(premiumCard: HTMLElement, until: string): Promise<void> {
  const subscription = await getSubscription();
  const period = premiumCard.querySelector<HTMLElement>('[data-premium-period]');
  if (period && subscription.ok) period.textContent = periodText(until, subscription.data.subscription);

  const manage = premiumCard.querySelector<HTMLButtonElement>('[data-manage-subscription]');
  const manageError = premiumCard.querySelector<HTMLElement>('[data-manage-error]');
  if (manage) {
    manage.disabled = false;
    manage.addEventListener('click', async () => {
      manage.disabled = true;
      if (manageError) manageError.hidden = true;
      const result = await openPortal();
      if (result.ok) {
        location.assign(result.data.url);
        return;
      }
      if (manageError) {
        manageError.textContent = errorMessage(result.error);
        manageError.hidden = false;
      }
      manage.disabled = false;
    });
  }
}

const premiumCard = document.querySelector<HTMLElement>('.profile-card--premium');
if (premiumCard?.dataset['plan'] === 'premium' && until) void setUpPremium(premiumCard, until);

// «Mi ficha de autor» (1-dic): el admin no tiene.
if (premiumCard?.dataset['plan'] !== 'admin') setUpOwnAuthor();

// «Mis ilustraciones» (D7; aquí desde el 1-dic): no para el admin, que no publica (D4). «Favoritos» (1-dic): todos.
// Llegan ocultas, así que con #mis-ilustraciones o #favoritos el navegador no pudo bajar hasta ellas: con las dos ya
// pintadas (para que nada se mueva después), el foco va a su título.
const ownIllustrations = premiumCard?.dataset['plan'] === 'admin' ? null : setUpOwnIllustrations();
const favorites = setUpFavorites();
void Promise.all([ownIllustrations, favorites]).then(([mineTitle, favoritesTitle]) => {
  if (location.hash === '#mis-ilustraciones') mineTitle?.focus();
  if (location.hash === '#favoritos') favoritesTitle?.focus();
});

// Perfil ampliado (2-dic), sin await en el nivel superior por lo mismo que la suscripción.
paintProfile();
void getProfile().then((result) => {
  if (!result.ok) return;
  store.profile = result.data.profile;
  fillAboutForm();
  paintProfile();
});

// #datos y #configuracion (menú de la cuenta): le llevan el foco a la sección (sus filas se abren al pulsarlas), también si ya se está
// en /perfil y solo cambia el fragmento.
function focusSection(): void {
  const id = location.hash.slice(1);
  if (id !== 'datos' && id !== 'configuracion') return;
  const section = document.getElementById(id);
  if (!section) return;
  section.focus();
}
window.addEventListener('hashchange', focusSection);
focusSection();

// «Quiero ser autor» (2-dic): el componente decide si se muestra.
const authorRequestSection = document.querySelector<HTMLElement>('#quiero-ser-autor');
if (authorRequestSection) void setUpAuthorRequest(authorRequestSection);
