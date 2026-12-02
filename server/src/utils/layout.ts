import { ILLUSTRATION_QUERY_MAX } from '../config/limits.js';
import { escapeHtml, fillTemplate } from './html.js';

// Cabecera, pie y navegación comunes, en un solo sitio. Las plantillas de client/public (pages/ y errors/)
// llevan los marcadores <!-- @head --> (dentro de <head>), <!-- @header --> y <!-- @footer --> (y home.html,
// además, <!-- @community -->; community.html, <!-- @discord-card -->), y todas las páginas (sendPage, plantillas de error y la página genérica del
// error-handler) pasan por renderTemplate.
// Son fragmentos fijos, sin datos de usuario: el nombre del usuario lo pinta components/header.ts con
// textContent. La página activa (aria-current) la marca el servidor, así funciona también sin JavaScript.

export const HEAD_MARKER = '<!-- @head -->';
export const HEADER_MARKER = '<!-- @header -->';
export const FOOTER_MARKER = '<!-- @footer -->';
// Solo en home.html: el acceso rápido «Comunidad», que lleva a /comunidad (contrato del bloque 6, D10).
export const COMMUNITY_MARKER = '<!-- @community -->';
// Solo en community.html: la tarjeta «Únete a nuestro Discord» (contrato del bloque 6, «Páginas»).
export const DISCORD_CARD_MARKER = '<!-- @discord-card -->';

// Excepción a "todo valor visual en variables.css": theme-color es un <meta> y el navegador no lee custom
// properties en él. Repite --color-bg (tests/unit/layout.test.ts comprueba que coinciden). Un solo valor:
// la plataforma solo tiene tema oscuro.
export const THEME_COLOR = '#0b0716';

const SITE_HEAD = `<meta name="theme-color" content="${THEME_COLOR}">`;

interface NavItem {
  href: string;
  label: string;
  icon: string;
  isCurrent: (path: string) => boolean;
}

// Solo rutas del plan que ya existen. Explorar lleva a /catalogo (1-dic). "Crear" sale para
// todos y lo resuelve el servidor en /crear: el autor va a /autor, quien no lo es ve "¿Aún no eres creador?" y el
// invitado pasa antes por el login. Funciona sin JS.
const NAV: readonly NavItem[] = [
  { href: '/', label: 'Inicio', icon: 'home', isCurrent: (path) => path === '/' },
  { href: '/catalogo', label: 'Explorar', icon: 'compass', isCurrent: (path) => path === '/catalogo' },
  // Bloque 6 (D10): las dos tienen página.
  { href: '/comunidad', label: 'Comunidad', icon: 'users', isCurrent: (path) => path === '/comunidad' },
  { href: '/tutoriales', label: 'Tutoriales', icon: 'cap', isCurrent: (path) => path === '/tutoriales' },
  { href: '/crear', label: 'Crear', icon: 'pencil', isCurrent: (path) => path === '/crear' || path === '/autor' },
];

const icon = (name: string, className = 'icon') =>
  `<svg class="${className}" aria-hidden="true"><use href="/icons/sprite.svg#icon-${name}"/></svg>`;

function navLinks(path: string, linkClass: string, activeClass: string): string {
  return NAV.map((item) => {
    const current = item.isCurrent(path);
    const classes = current && activeClass ? `${linkClass} ${activeClass}` : linkClass;
    const classAttr = classes ? ` class="${classes}"` : '';
    return `<a${classAttr} href="${item.href}"${current ? ' aria-current="page"' : ''}>${icon(item.icon)}<span>${item.label}</span></a>`;
  }).join('\n        ');
}

interface SiteSearch {
  action: string;
  id: string;
  label: string;
  placeholder: string;
  maxLength?: number; // lo que admite su API: lo que pasa no se puede escribir
}

// Buscador de la cabecera (2-dic): depende de la página y solo lo llevan estas rutas; envía a `action`.
const COMIC_SEARCH: SiteSearch = { action: '/catalogo', id: 'buscar-comics', label: 'Buscar cómics, autores o géneros', placeholder: 'Buscar cómics, autores, géneros...' };
const SEARCHES: ReadonlyMap<string, SiteSearch> = new Map([
  ['/', COMIC_SEARCH],
  ['/catalogo', COMIC_SEARCH],
  ['/comunidad', { action: '/comunidad', id: 'buscar-ilustraciones', label: 'Buscar ilustraciones…', placeholder: 'Buscar ilustraciones…', maxLength: ILLUSTRATION_QUERY_MAX }],
  ['/tutoriales', { action: '/tutoriales', id: 'buscar-tutoriales', label: 'Buscar tutoriales…', placeholder: 'Buscar tutoriales…' }],
]);

// Lo buscado nunca se inyecta aquí: en /comunidad y /tutoriales lo pone su módulo desde la URL.
function siteSearch(path: string): string {
  const search = SEARCHES.get(path);
  if (!search) return '';
  return `
      <form class="site-search" role="search" action="${search.action}" method="get">
        <label class="visually-hidden" for="${search.id}">${search.label}</label>
        ${icon('search', 'icon site-search__icon')}
        <input class="site-search__input" id="${search.id}" name="q" type="search" placeholder="${search.placeholder}" autocomplete="off"${search.maxLength ? ` maxlength="${search.maxLength}"` : ''}>
        <button class="site-search__submit" type="submit" aria-label="Buscar">${icon('arrow')}</button>
      </form>`;
}

function siteHeader(path: string, withSearch: boolean): string {
  return `<a class="skip-link" href="#contenido">Saltar al contenido</a>
  <header class="site-header">
    <div class="site-header__inner container">
      <a class="site-header__brand" href="/">
        <img class="site-header__logo" src="/icons/koma-logo.webp" alt="Koma, ir al inicio" width="155" height="53">
      </a>
      <nav class="site-nav" aria-label="Navegación principal">
        ${navLinks(path, 'site-nav__link', 'site-nav__link--active')}
      </nav>${withSearch ? siteSearch(path) : ''}
      <div class="site-header__account" data-account>
        <a class="site-header__premium" href="/premium" aria-label="Premium" data-premium-link${path === '/premium' ? ' aria-current="page"' : ''}>${icon('crown')}<span class="site-header__premium-label">Premium</span></a>
        <a class="button button--outline site-header__login" href="/entrar" data-login-link>Entrar</a>
        <a class="button button--primary site-header__signup" href="/registro" data-login-link>Registrarse</a>
      </div>
    </div>
  </header>
  <script type="module" src="/js/components/header.js"></script>`;
}

// Enlace de Discord (idea 10; D12 y D13): la URL llega validada por env.ts (https, discord.gg o discord.com) y se
// escapa aquí. layout.ts no importa env (los tests unitarios no cargan .env): se la pasan page.ts y error-handler.ts.
const NEW_TAB = ' target="_blank" rel="noopener noreferrer"';
const NEW_TAB_NOTE = '<span class="visually-hidden"> (se abre en otra pestaña)</span>';

function siteFooter(path: string, discordUrl: string | null): string {
  const discord = discordUrl
    ? `\n      <p><a class="site-footer__link" href="${escapeHtml(discordUrl)}"${NEW_TAB}>Únete a nuestro Discord${NEW_TAB_NOTE}</a></p>`
    : '';
  return `<footer class="site-footer">
    <div class="site-footer__inner container">
      <p>© 2026 Koma · Hecho para quienes viven entre viñetas.</p>${discord}
      <p>Proyecto final de XarxaTec Activa.</p>
    </div>
  </footer>
  <nav class="mobile-nav" aria-label="Navegación móvil">
    ${navLinks(path, 'mobile-nav__link', '')}
  </nav>`;
}

// «Comunidad» de la portada (bloque 6, D10): enlace a /comunidad. Discord queda en el pie y en la tarjeta de esa página.
function communityLink(): string {
  const copy = '<span class="quick-link__copy"><strong>Comunidad</strong><small>Comparte tus ilustraciones</small></span>';
  return `<a class="quick-link" href="/comunidad">${icon('users', 'icon quick-link__icon')}${copy}${icon('arrow', 'icon quick-link__arrow')}</a>`;
}

// Tarjeta de Discord de /comunidad (contrato del bloque 6, D10): solo con URL; sin ella, el marcador desaparece.
function discordCard(discordUrl: string | null): string {
  if (!discordUrl) return '';
  return `<aside class="discord-card" aria-label="Discord de Koma">
      ${icon('users', 'icon discord-card__icon')}
      <p class="discord-card__text"><strong>¿Quieres charlar con otros lectores y artistas?</strong> La conversación sigue en nuestro servidor.</p>
      <a class="button button--outline discord-card__link" href="${escapeHtml(discordUrl)}"${NEW_TAB}>Únete a nuestro Discord${NEW_TAB_NOTE}</a>
    </aside>`;
}

// `path` es la ruta de la petición (req.path): marca con aria-current el enlace de la página actual.
// `discordUrl`: DISCORD_INVITE_URL ya validada, o null sin ella.
// `withSearch`: false en las páginas de error, que no llevan buscador aunque su ruta lo tenga.
export function applyLayout(template: string, path = '', discordUrl: string | null = null, withSearch = true): string {
  return template
    .replaceAll(HEAD_MARKER, SITE_HEAD)
    .replaceAll(HEADER_MARKER, siteHeader(path, withSearch))
    .replaceAll(FOOTER_MARKER, siteFooter(path, discordUrl))
    .replaceAll(COMMUNITY_MARKER, communityLink())
    .replaceAll(DISCORD_CARD_MARKER, discordCard(discordUrl));
}

// Cabecera, pie y navegación, y después los valores ({{clave}}), siempre escapados.
export function renderTemplate(template: string, values: Readonly<Record<string, string>>, path = '', discordUrl: string | null = null, withSearch = true): string {
  return fillTemplate(applyLayout(template, path, discordUrl, withSearch), values);
}
