import { setUpFavorites } from '../components/favorites.js';
import { setUpOwnAuthor } from '../components/own-author.js';
import { setUpOwnIllustrations } from '../components/own-illustrations.js';
import { errorMessage } from '../services/api.js';
import { changePassword, updateProfile } from '../services/auth.js';
import { getSubscription, openPortal, periodText } from '../services/payments.js';
import {
  bindForm,
  confirmationOf,
  currentPasswordProblem,
  displayNameProblem,
  failureOutcome,
  initials,
  passwordProblem,
} from '../utils/validate.js';

// Página /perfil (CU-23). El servidor ya pintó los datos de la cuenta (escapados) y el plan (data-plan). Aquí
// se envían los dos formularios por api.ts y, al acertar, se actualiza con textContent lo que muestra el
// nombre: la cabecera de la página, el avatar y la cabecera del sitio.

const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long' });

// Fin del periodo Premium: el servidor deja la fecha en ISO (sin JS se lee así) y aquí se formatea en local.
const premiumUntil = document.querySelector<HTMLElement>('[data-premium-until]');
const until = premiumUntil?.dataset['premiumUntil'];
if (premiumUntil && until) premiumUntil.textContent = dateFormat.format(new Date(until));

// Si se plegó el formulario durante la petición, su respuesta y el destino del foco deben quedar visibles.
function revealForm(form: HTMLFormElement): void {
  const details = form.closest('details');
  if (details) details.open = true;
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
  bindForm(profileForm, { displayName: displayNameProblem }, async (values) => {
    setStatus('');
    const result = await updateProfile(values['displayName'] ?? '');
    revealForm(profileForm);
    if (!result.ok) return failureOutcome(result.status, result.error);

    const { displayName } = result.data.user; // ya recortado por el servidor
    nameInput.value = displayName;
    for (const element of document.querySelectorAll<HTMLElement>('[data-display-name], [data-user-name]')) {
      element.textContent = displayName;
    }
    const avatar = document.querySelector<HTMLElement>('[data-initials]');
    if (avatar) avatar.textContent = initials(displayName);
    setStatus('Nombre guardado.');
    nameInput.focus(); // el botón se desactiva durante el envío y el foco no puede quedarse en él
    return { ok: true };
  });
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
    passwordForm.querySelector<HTMLInputElement>('#password-current')?.focus();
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
