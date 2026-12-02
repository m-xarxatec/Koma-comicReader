import { getMe, getProfile, logout } from '../services/auth.js';
import { icon } from './icon.js';
import { createAvatar, paintAvatar } from './avatar.js';

// Cabecera con la sesión. El HTML (server/src/utils/layout.ts) trae siempre "Entrar" y "Registrarse", que
// funcionan sin JS. Con JS: si hay sesión, se cambian por el avatar (enlazado a /perfil) y el menú de la cuenta
// (Perfil, Datos, Configuración y Salir); si no, los dos enlaces llevan en `next` la página actual (con el fragmento #v-n) para volver
// a ella después. "Crear" ya no se añade aquí: layout.ts lo pinta para todos y el servidor lo resuelve en /crear.

const AUTH_PATHS = ['/entrar', '/registro'];

const account = document.querySelector<HTMLElement>('[data-account]');

if (!AUTH_PATHS.includes(location.pathname)) {
  const here = `${location.pathname}${location.search}${location.hash}`;
  if (here !== '/') {
    for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-login-link]')) {
      link.search = new URLSearchParams({ next: here }).toString();
    }
  }
}

const result = await getMe();
const user = result.ok ? result.data.user : null;

// D19: "Premium" (layout.ts lo pinta dentro de la cuenta) para todos menos el admin, que no se hace premium.
const premiumLink = account?.querySelector<HTMLAnchorElement>('[data-premium-link]') ?? null;
if (user?.role === 'admin') premiumLink?.remove();

if (user && account) {
  // 2-dic: el avatar (foto o iniciales con su color) lleva a /perfil; el nombre va en aria-label. data-header-avatar:
  // profile.ts lo repinta al cambiar el nombre o la foto.
  const avatarLink = document.createElement('a');
  avatarLink.className = 'site-header__avatar-link';
  avatarLink.href = '/perfil';
  avatarLink.setAttribute('aria-label', `Mi perfil: ${user.displayName}`);
  avatarLink.dataset['headerAvatar'] = '';
  if (location.pathname === '/perfil') avatarLink.setAttribute('aria-current', 'page');
  const avatar = createAvatar('site-header__avatar');
  avatarLink.append(avatar);
  paintAvatar(avatar, user.displayName, null);

  // D19: el admin ve "Admin" (a /admin) donde los demás ven "Premium".
  const extra: HTMLAnchorElement[] = [];
  if (user.role === 'admin') {
    const adminLink = document.createElement('a');
    adminLink.className = 'site-header__admin';
    adminLink.href = '/admin';
    adminLink.textContent = 'Admin';
    if (location.pathname === '/admin') adminLink.setAttribute('aria-current', 'page');
    extra.push(adminLink);
  } else if (premiumLink) {
    // Corona dorada con halo y destello solo para quien es premium (CSS en site-header.css); el resto, igual que antes.
    if (user.isPremium) premiumLink.dataset['premiumActive'] = '';
    extra.push(premiumLink);
  }
  account.replaceChildren(...extra, avatarLink, accountMenu());

  // La foto llega aparte (URL firmada); mientras, se ven las iniciales.
  void getProfile().then((result) => {
    if (result.ok) paintAvatar(avatar, user.displayName, result.data.profile.avatarUrl);
  });
}

// Menú de la cuenta (2-dic), patrón disclosure: botón con aria-expanded y aria-controls y una lista de enlaces que se
// recorre con el tabulador. Se cierra con Escape (el foco vuelve al botón), con un clic fuera o al salir el foco.
function accountMenu(): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'account-menu';

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'account-menu__toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'account-menu');
  toggle.setAttribute('aria-label', 'Menú de la cuenta');
  toggle.append(icon('icon-menu'));

  const panel = document.createElement('div');
  panel.className = 'account-menu__panel';
  panel.id = 'account-menu';
  panel.hidden = true;

  const list = document.createElement('ul');
  list.className = 'account-menu__list';
  const items: [string, string, string][] = [
    ['Perfil', '/perfil', 'users'],
    ['Datos', '/perfil#datos', 'pencil'],
    ['Configuración', '/perfil#configuracion', 'lock'],
  ];
  for (const [label, href, iconName] of items) {
    const link = document.createElement('a');
    link.className = 'account-menu__item';
    link.href = href;
    link.append(icon(`icon-${iconName}`), document.createTextNode(label));
    link.addEventListener('click', () => setOpen(false));
    const item = document.createElement('li');
    item.append(link);
    list.append(item);
  }

  const logoutButton = document.createElement('button');
  logoutButton.type = 'button';
  logoutButton.className = 'account-menu__item account-menu__logout';
  logoutButton.append(icon('icon-logout'), document.createTextNode('Salir'));
  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true;
    await logout();
    location.assign('/'); // la recarga muestra el estado real de la sesión
  });
  const logoutItem = document.createElement('li');
  logoutItem.className = 'account-menu__separated';
  logoutItem.append(logoutButton);
  list.append(logoutItem);
  panel.append(list);

  function setOpen(open: boolean): void {
    toggle.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
  }
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  wrapper.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
  wrapper.addEventListener('focusout', (event) => {
    // Solo si el foco pasa a otro elemento de la página (un clic fuera lo resuelve el listener de document).
    if (event.relatedTarget instanceof Node && !wrapper.contains(event.relatedTarget)) setOpen(false);
  });
  document.addEventListener('click', (event) => {
    if (!panel.hidden && event.target instanceof Node && !wrapper.contains(event.target)) setOpen(false);
  });

  wrapper.append(toggle, panel);
  return wrapper;
}

