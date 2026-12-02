import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import * as limits from '../../config/limits.js';
import { paths } from '../../config/paths.js';

// Parte visible de los corazones y favoritos (1-dic): reglas puras, servicios, botón de corazón y «Favoritos» de /perfil.
// Se carga el JS compilado (client/dist) con un documento mínimo, sin navegador.

class FakeNode {
  className = '';
  hidden = false;
  href = '';
  id = '';
  type = '';
  isConnected = true;
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, () => void>();
  children: (FakeNode | string)[] = [];
  constructor(readonly tag: string) {}
  readonly classList = {
    add: (name: string) => this.classList.toggle(name, true),
    remove: (name: string) => this.classList.toggle(name, false),
    contains: (name: string) => this.className.split(' ').includes(name),
    toggle: (name: string, on: boolean) => {
      const rest = this.className.split(' ').filter((value) => value !== name && value !== '');
      this.className = (on ? [...rest, name] : rest).join(' ');
    },
  };
  parent: FakeNode | null = null;
  append(...nodes: (FakeNode | string)[]): void {
    for (const node of nodes) if (typeof node !== 'string') node.parent = this;
    this.children.push(...nodes);
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this);
  }
  replaceChildren(...nodes: (FakeNode | string)[]): void {
    this.children = nodes;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, listener);
  }
  closest(): null {
    return null;
  }
  get textContent(): string {
    return this.children.map((child) => (typeof child === 'string' ? child : child.textContent)).join('');
  }
  set textContent(value: string) {
    this.children = value === '' ? [] : [value];
  }
  all(): FakeNode[] {
    return this.children.flatMap((child) => (typeof child === 'string' ? [] : [child, ...child.all()]));
  }
  querySelector(selector: string): FakeNode | null {
    const name = selector.replace(/^(:scope > )?\./, '');
    return this.all().find((node) => node.tag === selector || node.className.split(' ').includes(name)) ?? null;
  }
}

let main = new FakeNode('main');
const visited: string[] = [];
Object.assign(globalThis, {
  document: {
    createElement: (tag: string) => new FakeNode(tag),
    createElementNS: (_ns: string, tag: string) => new FakeNode(tag),
    querySelector: (selector: string) => (selector === 'main' ? main : null),
    addEventListener: () => undefined,
  },
  location: { pathname: '/comunidad', search: '?tag=gato', hash: '#tablero', assign: (url: string) => void visited.push(url) },
  requestAnimationFrame: (callback: () => void) => callback(),
});
beforeEach(() => {
  main = new FakeNode('main');
  visited.length = 0;
});

interface State { favorites: number; favorited: boolean }
interface Favorite { state: State | null; onSaved: ((state: State) => void) | null }
interface Rules {
  FAVORITES_PAGE_SIZE: number;
  toggledFavorite: (state: State) => State;
  favoriteName: (title: string) => string;
  favoriteCount: (favorites: number) => string;
  loginHref: (here: { pathname: string; search: string; hash: string }) => string;
  tabAfter: (key: string, index: number, count: number) => number | null;
  pagesAfter: (shown: number) => number[];
  indexAfterRemoval: (removed: number, left: number) => number | null;
  authorTotals: (author: { comicsTotal: number; illustrationsTotal: number }) => string;
}
interface Service {
  comicFavoritePath: (slug: string) => string;
  authorFavoritePath: (slug: string) => string;
  illustrationFavoritePath: (id: number) => string;
  getFavorite: (path: string) => Promise<unknown>;
  setFavorite: (path: string, favorited: boolean) => Promise<unknown>;
  getFavoriteAuthors: (page: number) => Promise<unknown>;
  getFavoriteIllustrations: (page: number) => Promise<unknown>;
  getFavoriteComics: (page: number) => Promise<unknown>;
}
interface Illustration extends State {
  id: number; title: string; description: null; url: string; width: number; height: number; tags: string[];
  author: { displayName: string; slug: string | null }; publishedAt: string;
}
interface Button {
  createFavorite: (options: { title: string; path: string; state: State | null }) => Favorite;
  favoriteButton: (favorite: Favorite, modifier?: string) => FakeNode;
  loadFavorite: (favorite: Favorite) => Promise<void>;
  illustrationFavorite: (illustration: Illustration) => Favorite;
}
const load = <T>(...parts: string[]) => import(pathToFileURL(path.join(paths.clientDistDir, ...parts)).href) as Promise<T>;
const rules = () => load<Rules>('utils', 'favorites.js');
const service = () => load<Service>('services', 'favorites.js');
const component = () => load<Button>('components', 'favorite-button.js');

const read = (...parts: string[]) => readFileSync(path.join(...parts), 'utf8');
const source = (...parts: string[]) => read(paths.root, 'client', 'src', ...parts);
const page = (name: string) => read(paths.publicDir, 'pages', name).replace(/<!--[\s\S]*?-->/g, '');
const css = (name: string) => read(paths.publicDir, 'styles', 'components', name).replace(/\/\*[\s\S]*?\*\//g, '');
const count = (text: string, part: string) => text.split(part).length - 1;

const drawing = (over: Partial<Illustration> = {}): Illustration => ({
  id: 7, title: 'Zorro', description: null, url: '/files/x', width: 10, height: 20, tags: [],
  author: { displayName: 'Ana', slug: 'ana' }, publishedAt: '2026-12-01T10:00:00Z', favorites: 3, favorited: false, ...over,
});

// Sustituye fetch: guarda la petición y espera a que el test la responda.
function controlledFetch(t: TestContext) {
  const sent: string[] = [];
  const answers: ((response: Response) => void)[] = [];
  t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    sent.push(`${init.method} ${url}`);
    return new Promise<Response>((resolve) => answers.push(resolve));
  });
  const answer = async (body: object, status = 200) => {
    answers.shift()?.(Response.json(body, { status }));
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { sent, answer };
}
const press = (button: FakeNode) => button.listeners.get('click')?.();
const shown = (button: FakeNode) => `${button.attributes.get('aria-pressed')} ${button.textContent}`;
const notice = () => main.querySelector('.floating-notice');

// --- Reglas puras ---

test('RN-06: el tamaño de página de los favoritos del cliente es el del servidor', async () => {
  assert.equal((await rules()).FAVORITES_PAGE_SIZE, limits.FAVORITES_PAGE_SIZE);
});

test('RN-06: dar y quitar un corazón suma y resta uno, sin bajar de cero', async () => {
  const { toggledFavorite } = await rules();
  assert.deepEqual(toggledFavorite({ favorites: 2, favorited: false }), { favorites: 3, favorited: true });
  assert.deepEqual(toggledFavorite({ favorites: 3, favorited: true }), { favorites: 2, favorited: false });
  assert.deepEqual(toggledFavorite({ favorites: 0, favorited: true }), { favorites: 0, favorited: false });
});

test('RN-06: nombre fijo del corazón, número y totales de un autor', async () => {
  const { favoriteName, favoriteCount, authorTotals } = await rules();
  assert.equal(favoriteName('Zorro'), 'Me gusta: Zorro');
  assert.equal(favoriteCount(0), '0');
  assert.equal(favoriteCount(12345), '12.345');
  assert.equal(authorTotals({ comicsTotal: 1, illustrationsTotal: 0 }), '1 obra · 0 ilustraciones');
  assert.equal(authorTotals({ comicsTotal: 3, illustrationsTotal: 1 }), '3 obras · 1 ilustración');
});

test('Seguridad: sin sesión, el corazón vuelve a la misma ruta, con su consulta y su fragmento', async () => {
  const { loginHref } = await rules();
  const href = loginHref({ pathname: '/comunidad', search: '?tag=gato', hash: '#tablero' });
  assert.equal(href, '/entrar?next=%2Fcomunidad%3Ftag%3Dgato%23tablero');
  const { safeNext } = await load<{ safeNext: (value: unknown) => string }>('utils', 'redirect.js');
  assert.equal(safeNext(new URLSearchParams(href.split('?')[1]).get('next')), '/comunidad?tag=gato#tablero');
});

test('RN-06: las pestañas se recorren con flechas, Inicio y Fin, dando la vuelta', async () => {
  const { tabAfter } = await rules();
  assert.equal(tabAfter('ArrowRight', 0, 3), 1);
  assert.equal(tabAfter('ArrowRight', 2, 3), 0);
  assert.equal(tabAfter('ArrowLeft', 0, 3), 2);
  assert.equal(tabAfter('Home', 2, 3), 0);
  assert.equal(tabAfter('End', 0, 3), 2);
  for (const key of ['Enter', ' ', 'Tab', 'ArrowDown', 'a']) assert.equal(tabAfter(key, 1, 3), null, key);
});

test('RN-06: «Ver más» tras quitar favoritos vuelve a pedir la página que se ha corrido, sin saltarse ninguno', async () => {
  const { pagesAfter, indexAfterRemoval, FAVORITES_PAGE_SIZE: size } = await rules();
  assert.deepEqual(pagesAfter(0), [1]);
  assert.deepEqual(pagesAfter(size), [2]);
  assert.deepEqual(pagesAfter(size - 1), [1, 2], 'se quitó uno de la primera página: el 25.º pasó a ella');
  assert.deepEqual(pagesAfter(size * 2 - 3), [2, 3]);
  assert.equal(indexAfterRemoval(0, 2), 0, 'el que ocupa su sitio');
  assert.equal(indexAfterRemoval(2, 2), 1, 'era el último: el anterior');
  assert.equal(indexAfterRemoval(0, 0), null);
});

// --- Servicios ---

test('RN-06: los servicios de favoritos piden sus rutas de la API, solo por api.ts', async (t) => {
  const { sent } = controlledFetch(t);
  const api = await service();
  void api.getFavorite(api.comicFavoritePath('a/b'));
  void api.getFavorite(api.authorFavoritePath('koma'));
  void api.setFavorite(api.illustrationFavoritePath(7), true);
  void api.setFavorite(api.illustrationFavoritePath(7), false);
  void api.getFavoriteAuthors(1);
  void api.getFavoriteIllustrations(2);
  void api.getFavoriteComics(3);
  assert.deepEqual(sent, [
    'GET /api/comics/a%2Fb/favorite',
    'GET /api/authors/koma/favorite',
    'PUT /api/illustrations/7/favorite',
    'DELETE /api/illustrations/7/favorite',
    'GET /api/me/favorites/authors?page=1',
    'GET /api/me/favorites/illustrations?page=2',
    'GET /api/me/favorites/comics?page=3',
  ]);
  for (const file of [['services', 'favorites.ts'], ['components', 'favorite-button.ts'], ['components', 'favorites.ts'], ['components', 'gallery.ts']]) {
    assert.doesNotMatch(source(...file), /\bfetch\(|innerHTML/, file.join('/'));
  }
});

// --- Botón ---

test('RN-06: el corazón es un botón con nombre fijo, aria-pressed y el número a la vista, que describe al botón', async () => {
  const { createFavorite, favoriteButton } = await component();
  const button = favoriteButton(createFavorite({ title: '<b>Zorro</b>', path: '/x', state: { favorites: 3, favorited: false } }), 'outline');
  assert.equal(button.tag, 'button');
  assert.equal(button.type, 'button');
  assert.ok(button.className.split(' ').includes('favorite-button--outline'));
  assert.equal(button.attributes.get('aria-label'), 'Me gusta: <b>Zorro</b>');
  assert.equal(shown(button), 'false 3 me gusta');
  const number = button.querySelector('.favorite-button__count');
  assert.equal(button.attributes.get('aria-describedby'), number?.id);
  assert.equal(number?.querySelector('.visually-hidden')?.textContent, ' me gusta', 'lo que no se ve solo completa la descripción');
  assert.ok(button.all().every((node) => !node.attributes.has('aria-live') && node.attributes.get('role') !== 'status'), 'el número no interrumpe');
});

test('RN-06: el corazón responde al instante, con una sola petición a la vez, y acaba con lo que diga el servidor', async (t) => {
  const { sent, answer } = controlledFetch(t);
  const { createFavorite, favoriteButton } = await component();
  const favorite = createFavorite({ title: 'Zorro', path: '/api/illustrations/7/favorite', state: { favorites: 3, favorited: false } });
  const saved: State[] = [];
  favorite.onSaved = (state) => saved.push(state);
  const button = favoriteButton(favorite);
  press(button);
  assert.equal(shown(button), 'true 4 me gusta');
  press(button);
  assert.deepEqual(sent, ['PUT /api/illustrations/7/favorite']);
  assert.deepEqual(saved, [], 'hasta que se guarda no se avisa a la lista');
  await answer({ favorites: 9, favorited: true });
  assert.equal(shown(button), 'true 9 me gusta');
  assert.deepEqual(saved, [{ favorites: 9, favorited: true }]);
  press(button);
  assert.equal(shown(button), 'false 8 me gusta');
  assert.equal(sent[1], 'DELETE /api/illustrations/7/favorite');
  await answer({ favorites: 8, favorited: false });
});

test('RN-13: si falla (también un 429), el corazón vuelve atrás y lo dice con role="status" y su código de referencia', async (t) => {
  const { answer } = controlledFetch(t);
  const { createFavorite, favoriteButton } = await component();
  const favorite = createFavorite({ title: 'Zorro', path: '/x', state: { favorites: 3, favorited: true } });
  const button = favoriteButton(favorite);
  press(button);
  assert.equal(notice()?.attributes.get('role'), 'status', 'la región existe antes de que llegue el mensaje');
  assert.equal(shown(button), 'false 2 me gusta');
  await answer({ code: 'RATE_LIMITED', message: 'Demasiadas peticiones.', requestId: 'r-1' }, 429);
  assert.equal(shown(button), 'true 3 me gusta');
  assert.equal(notice()?.textContent, 'Demasiadas peticiones. (código de referencia: r-1)');
  press(button);
  assert.equal(notice()?.textContent, '', 'el aviso anterior se va al volver a pulsar');
  await answer({ favorites: 2, favorited: false });
  assert.equal(main.children.length, 1, 'una sola región');
});

test('Seguridad: sin sesión (401), el corazón vuelve atrás y lleva a entrar con la página actual', async (t) => {
  const { answer } = controlledFetch(t);
  const { createFavorite, favoriteButton } = await component();
  const button = favoriteButton(createFavorite({ title: 'Zorro', path: '/x', state: { favorites: 3, favorited: false } }));
  press(button);
  await answer({ code: 'UNAUTHORIZED', message: 'Inicia sesión.', requestId: 'r-2' }, 401);
  assert.equal(shown(button), 'false 3 me gusta');
  assert.deepEqual(visited, ['/entrar?next=%2Fcomunidad%3Ftag%3Dgato%23tablero']);
  assert.equal(notice()?.textContent, '');
});

test('RN-06: el corazón del mosaico y el del detalle son el mismo: cambian a la vez', async (t) => {
  const { answer } = controlledFetch(t);
  const { favoriteButton, illustrationFavorite } = await component();
  const illustration = drawing();
  const tile = favoriteButton(illustrationFavorite(illustration));
  const detail = favoriteButton(illustrationFavorite(illustration), 'outline');
  assert.notEqual(tile.attributes.get('aria-describedby'), detail.attributes.get('aria-describedby'));
  press(detail);
  assert.equal(shown(tile), 'true 4 me gusta');
  await answer({ code: 'GONE', message: 'Retirada.', requestId: '' }, 410);
  assert.equal(shown(tile), 'false 3 me gusta');
  assert.equal(shown(detail), 'false 3 me gusta');
});

test('RN-06: sin el número todavía, el corazón reserva su hueco y no se puede pulsar; si no se puede cargar, se quita', async (t) => {
  const { sent, answer } = controlledFetch(t);
  const { createFavorite, favoriteButton, loadFavorite } = await component();
  const favorite = createFavorite({ title: 'Obra', path: '/api/comics/obra/favorite', state: null });
  const button = favoriteButton(favorite);
  assert.ok(button.classList.contains('favorite-button--pending'));
  press(button);
  assert.deepEqual(sent, []);
  void loadFavorite(favorite);
  await answer({ favorites: 5, favorited: true });
  assert.deepEqual(sent, ['GET /api/comics/obra/favorite']);
  assert.ok(!button.classList.contains('favorite-button--pending'));
  assert.equal(shown(button), 'true 5 me gusta');

  const gone = createFavorite({ title: 'Obra', path: '/x', state: null });
  const other = favoriteButton(gone);
  void loadFavorite(gone);
  await answer({ code: 'GONE', message: 'Retirada.', requestId: '' }, 410);
  assert.equal(other.hidden, true);
});

// --- Sitios ---

test('Seguridad: en el mosaico, el corazón va fuera del botón que abre el detalle y del enlace al autor', async () => {
  const { illustrationTile } = await load<{
    illustrationTile: (illustration: Illustration, open: () => void, options: { showAuthor?: boolean; heart?: FakeNode }) => FakeNode;
  }>('components', 'illustration-board.js');
  const { favoriteButton, illustrationFavorite } = await component();
  for (const showAuthor of [true, false]) {
    const illustration = drawing();
    const heart = favoriteButton(illustrationFavorite(illustration));
    const tile = illustrationTile(illustration, () => undefined, { showAuthor, heart });
    assert.ok(tile.all().includes(heart));
    for (const node of tile.all().filter(({ tag }) => tag === 'a' || tag === 'button')) {
      assert.ok(node.all().every(({ tag }) => tag !== 'a' && tag !== 'button'), 'ningún enlace ni botón dentro de otro');
    }
  }
});

test('RN-06: comunidad y ficha de autor ponen el corazón en el mosaico, y el detalle también lo lleva', () => {
  for (const name of ['community.ts', 'author-profile.ts']) assert.match(source('pages', name), /favoriteButton\(illustrationFavorite\(illustration\)\)/, name);
  const detail = source('components', 'illustration-detail.ts');
  assert.match(detail, /illustrationFavorite\(illustration\)[\s\S]{0,60}favoriteButton\(favorite, 'outline'\)/);
  for (const name of ['community.html', 'author-profile.html']) {
    const html = page(name);
    assert.equal(count(html, 'data-detail-favorite'), 1, name);
    for (const sheet of ['favorite-button.css', 'floating-notice.css']) assert.ok(html.includes(`/styles/components/${sheet}"`), `${name}: ${sheet}`);
  }
});

test('RN-06: la ficha de obra lleva corazón salvo en la vista previa de una obra pendiente; las tarjetas de obra, no', () => {
  const ts = source('pages', 'comic.ts');
  assert.match(ts, /comic\.status === 'approved'[\s\S]{0,400}loadFavorite\(/);
  assert.match(ts, /comicFavoritePath\(slug\)/);
  assert.match(page('comic.html'), /id="work-actions"/);
  assert.match(source('pages', 'author-profile.ts'), /authorFavoritePath\(slug\)/);
  for (const name of ['comic-card.ts', 'home-cover.ts', 'chapter-card.ts']) assert.ok(!source('components', name).includes('favorite'), name);
  for (const name of ['home.ts', 'catalog.ts', 'new-chapters.ts']) assert.ok(!source('pages', name).includes('favorite'), name);
});

test('RN-06: /perfil lleva «Favoritos» oculto sin JS, con Autores, Ilustraciones y Obras como pestañas, también para el admin', () => {
  const html = page('profile.html');
  assert.match(html, /<section class="profile-card profile-card--wide favorites" id="favoritos" aria-labelledby="favorites-title" hidden>/);
  const section = html.slice(html.indexOf('id="favoritos"'), html.indexOf('</section>', html.indexOf('id="favoritos"')));
  assert.match(section, /<h2 [^>]*id="favorites-title" tabindex="-1">Favoritos<\/h2>/);
  assert.match(section, /role="tablist" aria-labelledby="favorites-title"/);
  const tabs = [...section.matchAll(/<button [^>]*role="tab"[^>]*>([^<]+)<\/button>/g)];
  assert.deepEqual(tabs.map((tab) => tab[1]), ['Autores', 'Ilustraciones', 'Obras']);
  ['authors', 'illustrations', 'comics'].forEach((name, index) => {
    const tab = tabs[index]![0];
    assert.ok(tab.includes(`id="favorites-tab-${name}"`) && tab.includes(`aria-controls="favorites-panel-${name}"`) && tab.includes('type="button"'), name);
    assert.ok(tab.includes(`aria-selected="${index === 0}"`), name);
    assert.equal(tab.includes('tabindex="-1"'), index > 0, name);
    const panel = new RegExp(`<div [^>]*role="tabpanel"[^>]*id="favorites-panel-${name}"[^>]*>`).exec(section)?.[0] ?? '';
    assert.ok(panel.includes(`aria-labelledby="favorites-tab-${name}"`), name);
    assert.equal(panel.includes(' hidden'), index > 0, name);
  });
  assert.equal(count(section, 'role="status"'), 3);
  assert.match(section, /<a [^>]*href="\/catalogo"/);
  assert.match(section, /<a [^>]*href="\/comunidad#tablero"/);
  assert.equal(count(html, '<dialog'), 1, 'el detalle lo crea el componente');
  assert.match(source('pages', 'profile.ts'), /^(?!.*'admin').*setUpFavorites\(/m, 'sin excluir al admin');
  assert.match(source('pages', 'profile.ts'), /#favoritos/);
});

test('RN-06: las galerías de /autores y de «Favoritos» salen de un solo componente', () => {
  for (const file of [['pages', 'author-profile.ts'], ['components', 'favorites.ts']]) {
    assert.match(source(...file), /setUpGallery/, file.join('/'));
    assert.doesNotMatch(source(...file), /function setUpGallery/, file.join('/'));
  }
  const ts = source('components', 'favorites.ts');
  for (const reused of ['homeCard(', 'illustrationTile(', 'setUpIllustrationDetail(', 'mergeBy(', 'authorHref(', 'authorInitial(', 'authorKindLabel(', 'errorMessage']) {
    assert.ok(ts.includes(reused) || source('components', 'gallery.ts').includes(reused), reused);
  }
});

test('RN-06: la galería no repite, retira la tarjeta quitada y, si quedan más, vuelve a ofrecer «Ver más»', async () => {
  const { setUpGallery } = await load<{
    setUpGallery: (parts: Record<string, FakeNode>, options: object) => {
      load: () => Promise<void>; remove: (item: string) => void; started: () => boolean;
    };
  }>('components', 'gallery.js');
  const { mergeBy } = await load<{ mergeBy: (shown: string[], items: string[], key: (item: string) => string) => object }>('utils', 'catalog.js');
  const parts = { section: new FakeNode('section'), grid: new FakeNode('ul'), status: new FakeNode('p'), more: new FakeNode('button') };
  const answers: object[] = [
    { ok: false, status: 500, error: { code: 'X', message: 'Falló.', requestId: 'r-9' } },
    { ok: true, data: { items: ['a', 'b'], total: 3, page: 1 } },
    { ok: true, data: { items: ['b', 'c'], total: 2, page: 2 } },
  ];
  const asked: number[][] = [];
  const gallery = setUpGallery(parts, {
    loadingText: 'Cargando...',
    card: (item: string) => Object.assign(new FakeNode('li'), { id: item }),
    merge: (shown: string[], items: string[]) => mergeBy(shown, items, (item) => item),
    hasMore: (at: number, total: number) => at * 2 < total,
    fetchNext: async (next: number, shown: number) => {
      asked.push([next, shown]);
      return answers.shift();
    },
    onChange: () => undefined,
  });
  const ids = () => parts.grid.children.map((node) => (node as FakeNode).id);
  await gallery.load();
  assert.equal(parts.status.textContent, 'Falló. (código de referencia: r-9)');
  assert.equal(parts.more.textContent, 'Reintentar');
  assert.equal(gallery.started(), false, 'al volver a la pestaña se intenta otra vez');
  await gallery.load();
  assert.deepEqual([ids(), parts.more.hidden, parts.status.textContent], [['a', 'b'], false, 'Mostrando 2 de 3']);
  gallery.remove('a');
  assert.deepEqual([ids(), parts.more.hidden], [['b'], false]);
  await gallery.load();
  assert.deepEqual([ids(), parts.more.hidden, parts.status.textContent], [['b', 'c'], true, 'Mostrando 2 de 2']);
  assert.deepEqual(asked, [[1, 0], [1, 0], [2, 1]]);
});

// --- Estilos ---

test('Seguridad: (CSS) el corazón mide 44 px, se rellena al darlo, con hover solo de ratón y sin animación con reduced-motion', () => {
  const sheet = css('favorite-button.css');
  assert.match(sheet, /\.favorite-button\s*\{[^}]*min-width:\s*var\(--touch-target\);[^}]*min-height:\s*var\(--touch-target\)/);
  assert.match(sheet, /\.favorite-button\[aria-pressed="true"\] \.favorite-button__icon\s*\{[^}]*fill:\s*currentColor/);
  assert.match(sheet, /\.favorite-button:active/);
  assert.match(sheet, /@media \(hover: hover\)\s*\{\s*\.favorite-button:hover/);
  assert.doesNotMatch(sheet.slice(0, sheet.indexOf('@media (hover: hover)')), /:hover/);
  assert.match(sheet, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation:\s*none/);
  assert.match(sheet, /\.favorite-button__count\s*\{[^}]*min-width:\s*var\(--favorite-count-width\)/, 'el hueco del número se reserva');
  assert.match(sheet, /\.favorite-button--pending\s*\{[^}]*visibility:\s*hidden/);
  assert.match(read(paths.publicDir, 'icons', 'sprite.svg'), /<symbol id="icon-heart" /);
  for (const name of ['favorite-button.css', 'favorites.css']) {
    assert.doesNotMatch(css(name), /#[0-9a-f]{3,8}\b|z-index:\s*-?\d|outline:\s*(none|0)/i, name);
  }
});
