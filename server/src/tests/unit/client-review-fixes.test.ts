import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { paths } from '../../config/paths.js';
import { textProblem } from '../../utils/text.js';

// Arreglos de la revisión del 2-dic en el cliente. Se carga el JS compilado (client/dist) con un documento mínimo, sin
// navegador; community.ts y comic.ts arrancan al importarse, así que de ellos se lee el código.

interface FakeEvent { target?: FakeNode; key?: string; clientX?: number; clientY?: number; preventDefault?: () => void }

class FakeNode {
  className = '';
  hidden = false;
  href = '';
  id = '';
  type = '';
  value = '';
  title = '';
  disabled = false;
  open = false;
  tabIndex = 0;
  noValidate = false;
  returnValue = '';
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, ((event: FakeEvent) => unknown)[]>();
  readonly found = new Map<string, FakeNode>(); // respuestas fijas de querySelector
  children: (FakeNode | string)[] = [];
  parent: FakeNode | null = null;
  constructor(readonly tag: string) {}
  readonly classList = {
    add: (name: string) => void this.classList.toggle(name, true),
    toggle: (name: string, on: boolean) => {
      const rest = this.className.split(' ').filter((value) => value !== name && value !== '');
      this.className = (on ? [...rest, name] : rest).join(' ');
    },
  };
  append(...nodes: (FakeNode | string)[]): void {
    for (const node of nodes) if (typeof node !== 'string') node.parent = this;
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: (FakeNode | string)[]): void {
    this.children = [];
    this.append(...nodes);
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this);
    if (active && this.contains(active)) active = null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  addEventListener(type: string, listener: (event: FakeEvent) => unknown): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  fire(type: string, event: FakeEvent = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener({ target: this, ...event });
  }
  click(): void {
    this.fire('click');
  }
  focus(): void {
    if (!this.disabled) active = this;
  }
  showModal(): void {
    this.open = true;
  }
  close(value?: string): void {
    this.open = false;
    if (value !== undefined) this.returnValue = value;
    this.fire('close');
  }
  closest(): null {
    return null;
  }
  contains(node: FakeNode | null): boolean {
    return node !== null && (node === this || this.all().includes(node));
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
    const fixed = this.found.get(selector);
    if (fixed) return fixed;
    const parts = selector.split(',').map((part) => part.trim().replace(/^:scope > /, ''));
    return this.all().find((node) => parts.some((part) => (part.startsWith('.') ? node.className.split(' ').includes(part.slice(1)) : node.tag === part))) ?? null;
  }
  querySelectorAll(selector: string): FakeNode[] {
    return this.lists.get(selector) ?? [];
  }
  readonly lists = new Map<string, FakeNode[]>();
}

let active: FakeNode | null = null;
let main = new FakeNode('main');
const body = new FakeNode('body');
let doc = new FakeNode('document');
Object.assign(globalThis, {
  document: {
    createElement: (tag: string) => new FakeNode(tag),
    createElementNS: (_ns: string, tag: string) => new FakeNode(tag),
    querySelector: (selector: string) => (selector === 'main' ? main : (doc.found.get(selector) ?? null)),
    addEventListener: () => undefined,
    body,
    get activeElement() {
      return active ?? body;
    },
  },
  location: { pathname: '/perfil', search: '', hash: '', assign: () => undefined },
  requestAnimationFrame: (callback: () => void) => callback(),
});
beforeEach(() => {
  active = null;
  main = new FakeNode('main');
  doc = new FakeNode('document');
});

const load = <T>(...parts: string[]) => import(pathToFileURL(path.join(paths.clientDistDir, ...parts)).href) as Promise<T>;
const read = (...parts: string[]) => readFileSync(path.join(...parts), 'utf8');
const source = (...parts: string[]) => read(paths.root, 'client', 'src', ...parts);
const turn = () => new Promise((resolve) => setImmediate(resolve));
const failure = (over: object = {}) => ({ code: 'INTERNAL', message: 'Falló.', requestId: 'r-1', ...over });

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// Sustituye fetch: cada petición espera a que el test la responda, en el orden que quiera.
function controlledFetch(t: TestContext) {
  const pending: { sent: string; resolve: (response: Response) => void }[] = [];
  const sent: string[] = [];
  t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    const { promise, resolve } = deferred<Response>();
    sent.push(`${init.method} ${url}`);
    pending.push({ sent: `${init.method} ${url}`, resolve });
    return promise;
  });
  const answer = async (request: string, reply: object, status = 200) => {
    const index = pending.findIndex((item) => item.sent === request);
    assert.notEqual(index, -1, `sin petición en curso: ${request}`);
    pending.splice(index, 1)[0]!.resolve(Response.json(reply, { status }));
    for (let times = 0; times < 5; times++) await turn();
  };
  return { sent, pending: () => pending.map((item) => item.sent), answer };
}

// --- 2. Galería y «Favoritos» ---

interface Batch { items: string[]; total: number; page: number }
interface Gallery { load: () => Promise<void>; remove: (item: string) => void }

async function stringGallery() {
  const { setUpGallery } = await load<{ setUpGallery: (parts: Record<string, FakeNode>, options: object) => Gallery }>('components', 'gallery.js');
  const { mergeBy } = await load<{ mergeBy: (shown: string[], items: string[], key: (item: string) => string) => object }>('utils', 'catalog.js');
  const parts = { section: new FakeNode('section'), grid: new FakeNode('ul'), status: new FakeNode('p'), more: new FakeNode('button') };
  const asked: { shown: number; resolve: (result: { ok: true; data: Batch }) => void }[] = [];
  const gallery = setUpGallery(parts, {
    card: (item: string) => Object.assign(new FakeNode('li'), { id: item }),
    merge: (shown: string[], items: string[]) => mergeBy(shown, items, (item) => item),
    hasMore: (_page: number, total: number, shown: number) => shown < total,
    fetchNext: (_page: number, shown: number) => {
      const { promise, resolve } = deferred<{ ok: true; data: Batch }>();
      asked.push({ shown, resolve });
      return promise;
    },
    onChange: () => undefined,
  });
  const reply = async (index: number, data: Batch) => {
    asked[index]!.resolve({ ok: true, data });
    await turn();
  };
  return { gallery, parts, asked, reply, ids: () => parts.grid.children.map((node) => (node as FakeNode).id) };
}

test('RN-06: (galería) quitar una tarjeta durante una carga descarta su respuesta y repite la petición, sin perder «Cargando...»', async () => {
  const { gallery, parts, asked, reply, ids } = await stringGallery();
  void gallery.load();
  await turn();
  await reply(0, { items: ['a', 'b'], total: 4, page: 1 });
  void gallery.load();
  await turn();
  gallery.remove('a');
  assert.deepEqual([parts.more.textContent, parts.more.getAttribute('aria-disabled'), parts.more.hidden], ['Cargando...', 'true', false]);
  assert.equal(parts.section.getAttribute('aria-busy'), 'true');
  // Respuesta con la lista ya corrida: «c» pasó a la primera página y se saltaría.
  await reply(1, { items: ['d'], total: 3, page: 2 });
  assert.equal(asked.length, 3, 'repite la petición');
  assert.equal(asked[2]?.shown, 1);
  assert.deepEqual(ids(), ['b'], 'la respuesta anterior no se usa');
  assert.equal(parts.more.getAttribute('aria-disabled'), 'true');
  await reply(2, { items: ['b', 'c', 'd'], total: 3, page: 2 });
  assert.deepEqual([ids(), parts.status.textContent, parts.more.hidden], [['b', 'c', 'd'], 'Mostrando 3 de 3', true]);
  assert.equal(parts.more.getAttribute('aria-disabled'), null);
  assert.equal(parts.section.getAttribute('aria-busy'), 'false');
});

const authorDto = (number: number) => ({ slug: `a${number}`, name: `Autor ${number}`, kind: 'person', comicsTotal: 1, illustrationsTotal: 0 });
const PAGE = '/api/me/favorites/authors?page=';

// Servidor de favoritos de mentira: 48 autores, de 24 en 24.
async function favoritesPage(t: TestContext) {
  let list = Array.from({ length: 48 }, (_, index) => index + 1);
  const net = controlledFetch(t);
  const pageOf = (number: number) => ({ authors: list.slice((number - 1) * 24, number * 24).map(authorDto), total: list.length, page: number, pageSize: 24 });
  const section = new FakeNode('section');
  const panel = new FakeNode('div');
  const parts = { grid: new FakeNode('ul'), status: new FakeNode('p'), empty: new FakeNode('div'), more: new FakeNode('button') };
  for (const [name, node] of Object.entries(parts)) panel.found.set(`[data-favorites-${name}]`, node);
  section.lists.set('[role="tab"]', [1, 2, 3].map(() => new FakeNode('button')));
  section.lists.set('[role="tabpanel"]', [panel, new FakeNode('div'), new FakeNode('div')]);
  doc.found.set('#favoritos', section);
  doc.found.set('#favorites-title', new FakeNode('h2'));
  doc.found.set('#favorites-panel-authors', panel);
  const { setUpFavorites } = await load<{ setUpFavorites: () => Promise<FakeNode | null> }>('components', 'favorites.js');
  const ready = setUpFavorites();
  await turn();
  await net.answer(`GET ${PAGE}1`, pageOf(1));
  await ready;
  const cards = () => parts.grid.children as FakeNode[];
  return {
    ...net, ...parts, panel, pageOf,
    drop: (number: number) => { list = list.filter((item) => item !== number); },
    add: (number: number) => { list = [number, ...list]; },
    heart: (number: number) => cards().find((card) => card.textContent.includes(`Autor ${number}`) && card.querySelector('a')?.textContent === `Autor ${number}`)!.querySelector('button')!,
    names: () => cards().map((card) => card.querySelector('a')!.textContent).sort((a, b) => Number(a.slice(6)) - Number(b.slice(6))),
  };
}
const all47 = Array.from({ length: 47 }, (_, index) => `Autor ${index + 2}`);

test('RN-06: (favoritos) «Ver más» antes de que responda el DELETE no se salta a nadie ni resta el total dos veces', async (t) => {
  const view = await favoritesPage(t);
  view.heart(1).click();
  view.more.click();
  await turn();
  view.drop(1); // el servidor ya lo ha quitado, pero su respuesta tarda
  if (view.pending().includes(`GET ${PAGE}2`)) await view.answer(`GET ${PAGE}2`, view.pageOf(2));
  assert.deepEqual([view.more.textContent, view.more.getAttribute('aria-disabled')], ['Cargando...', 'true']);
  await view.answer('DELETE /api/authors/a1/favorite', { favorites: 0, favorited: false });
  await view.answer(`GET ${PAGE}1`, view.pageOf(1));
  await view.answer(`GET ${PAGE}2`, view.pageOf(2));
  assert.deepEqual(view.names(), all47);
  assert.deepEqual([view.status.textContent, view.more.hidden, view.more.getAttribute('aria-disabled')], ['Mostrando 47 de 47', true, null]);
});

test('RN-06: (favoritos) quitar un corazón con la carga ya en curso repite la petición, aunque el DELETE responda después', async (t) => {
  const view = await favoritesPage(t);
  view.more.click();
  await turn();
  view.heart(1).click();
  view.drop(1);
  await view.answer(`GET ${PAGE}2`, view.pageOf(2)); // ya sin el 1: el 25 quedó en la primera página
  await view.answer('DELETE /api/authors/a1/favorite', { favorites: 0, favorited: false });
  await view.answer(`GET ${PAGE}1`, view.pageOf(1));
  await view.answer(`GET ${PAGE}2`, view.pageOf(2));
  assert.deepEqual(view.names(), all47);
  assert.deepEqual([view.status.textContent, view.more.hidden], ['Mostrando 47 de 47', true]);
});

test('RN-06: (favoritos) si el DELETE falla, la carga termina igual y el autor sigue en la lista', async (t) => {
  const view = await favoritesPage(t);
  view.more.click();
  await turn();
  view.heart(1).click();
  await view.answer(`GET ${PAGE}2`, view.pageOf(2));
  await view.answer('DELETE /api/authors/a1/favorite', failure(), 500);
  assert.deepEqual(view.pending(), []);
  assert.deepEqual(view.names(), ['Autor 1', ...all47]);
  assert.equal(view.more.getAttribute('aria-disabled'), null);
});

test('RN-06: (favoritos) «Ver más» sigue mientras falte alguno: el añadido desde otra pestaña también acaba saliendo', async (t) => {
  const view = await favoritesPage(t);
  view.add(100); // al principio: los demás se corren hacia atrás
  view.more.click();
  await turn();
  await view.answer(`GET ${PAGE}2`, view.pageOf(2));
  assert.deepEqual([view.status.textContent, view.more.hidden], ['Mostrando 47 de 49', false]);
  view.more.click();
  await turn();
  await view.answer(`GET ${PAGE}2`, view.pageOf(2));
  await view.answer(`GET ${PAGE}3`, view.pageOf(3));
  if (view.pending().length > 0) await view.answer(`GET ${PAGE}1`, view.pageOf(1));
  assert.deepEqual(view.names(), ['Autor 1', ...all47, 'Autor 100']);
  assert.deepEqual([view.status.textContent, view.more.hidden], ['Mostrando 49 de 49', true]);
});

// --- 3. Mis ilustraciones ---

const ownDto = (id: number) => ({
  id, title: `Dibujo ${id}`, description: null, url: '/files/x', width: 1, height: 1, tags: [], status: 'pending', rejectionReason: null,
  createdAt: '2026-12-01T10:00:00Z', publishedAt: null,
});

async function ownPage(t: TestContext) {
  const net = controlledFetch(t);
  const root = new FakeNode('root');
  const parts = {
    title: new FakeNode('h2'), list: new FakeNode('ul'), pagination: new FakeNode('nav'), status: new FakeNode('p'), message: new FakeNode('div'),
    dialog: new FakeNode('dialog'), confirm: new FakeNode('button'), cancel: new FakeNode('button'),
  };
  root.found.set('#mis-ilustraciones', new FakeNode('section'));
  root.found.set('#mine-title', parts.title);
  for (const name of ['list', 'pagination', 'status', 'message'] as const) root.found.set(`[data-mine-${name}]`, parts[name]);
  root.found.set('#confirm-dialog', parts.dialog);
  root.found.set('#confirm-dialog-title', new FakeNode('h2'));
  root.found.set('#confirm-dialog-text', new FakeNode('p'));
  root.found.set('[data-confirm-dialog-confirm]', parts.confirm);
  root.found.set('[data-confirm-dialog-cancel]', parts.cancel);
  const { setUpOwnIllustrations } = await load<{ setUpOwnIllustrations: (root: FakeNode) => Promise<FakeNode | null> }>('components', 'own-illustrations.js');
  const ready = setUpOwnIllustrations(root);
  await turn();
  await net.answer('GET /api/me/illustrations', { illustrations: [ownDto(1)], total: 60, page: 1, pageSize: 20 });
  await ready;
  return { ...net, ...parts };
}

test('RN-22: «Mis ilustraciones» descarta las respuestas que llegan tarde: queda la última página pedida', async (t) => {
  const view = await ownPage(t);
  const next = view.pagination.all().at(-1)!;
  next.click(); // página 2
  next.click(); // otra vez, antes de que responda
  view.pagination.all().at(-1)!.click();
  await turn();
  const asked = 'GET /api/me/illustrations?page=2';
  assert.equal(view.pending().length, 3);
  // Responde antes la última; las otras dos llegan después con la lista vieja.
  const replies = view.pending().length;
  assert.equal(replies, 3);
  await view.answer(asked, { illustrations: [ownDto(7)], total: 60, page: 2, pageSize: 20 });
  assert.equal(view.list.textContent.includes('Dibujo 7'), false, 'era la primera petición, ya vieja');
  await view.answer(asked, failure(), 500);
  assert.equal(view.message.textContent.includes('Falló.'), false, 'ni el error de una petición vieja');
  await view.answer(asked, { illustrations: [ownDto(9)], total: 60, page: 2, pageSize: 20 });
  assert.ok(view.list.textContent.includes('Dibujo 9'));
});

test('RN-22: si «Retirar» falla, el foco vuelve a su botón y el error sale en el aviso flotante común', async (t) => {
  const view = await ownPage(t);
  const button = view.list.querySelector('button')!;
  button.focus();
  button.click();
  view.dialog.close('confirm');
  await turn();
  assert.equal(button.disabled, true);
  active = null; // el navegador suelta el foco de un botón desactivado
  await view.answer('POST /api/illustrations/1/withdraw', failure(), 500);
  const notice = main.querySelector('.floating-notice');
  assert.equal(notice?.textContent, 'Falló. (código de referencia: r-1)');
  assert.equal(notice?.getAttribute('role'), 'status');
  assert.ok(notice?.className.includes('floating-notice--error'));
  assert.equal(button.disabled, false);
  assert.equal(active, button);
});

// --- 4. Mi ficha de autor ---

test('RN-07: «Mi ficha de autor» no deja escribir hasta la primera carga correcta, y reintentar no pisa nada', async (t) => {
  const net = controlledFetch(t);
  const form = new FakeNode('form');
  const submit = new FakeNode('button');
  submit.disabled = true;
  const names = ['bio', 'website', 'instagram', 'x', 'youtube'];
  const fields = names.map(() => new FakeNode('input'));
  names.forEach((name, index) => form.found.set(`[name="${name}"]`, fields[index]!));
  form.found.set('button[type="submit"]', submit);
  form.found.set('[data-form-status]', new FakeNode('p'));
  const section = new FakeNode('section');
  const retry = new FakeNode('button');
  section.found.set('summary', new FakeNode('summary'));
  doc.found.set('#mi-ficha', section);
  doc.found.set('#own-author-form', form);
  doc.found.set('[data-own-author-note]', new FakeNode('p'));
  doc.found.set('[data-own-author-view]', new FakeNode('a'));
  doc.found.set('[data-own-author-retry]', retry);
  const { setUpOwnAuthor } = await load<{ setUpOwnAuthor: () => void }>('components', 'own-author.js');
  setUpOwnAuthor();
  const locked = () => [...fields.map((field) => field.disabled), submit.disabled];
  assert.deepEqual(locked(), Array<boolean>(6).fill(true));
  await turn();
  await net.answer('GET /api/me/author', failure(), 500);
  assert.deepEqual(locked(), Array<boolean>(6).fill(true), 'tras un fallo, tampoco');
  assert.equal(retry.hidden, false);
  retry.click();
  retry.click();
  await turn();
  assert.equal(net.pending().length, 1);
  await net.answer('GET /api/me/author', { author: { slug: null, published: false, bio: 'Hola', links: {} } });
  assert.deepEqual(locked(), Array<boolean>(6).fill(false));
  assert.equal(fields[0]?.value, 'Hola');
  fields[0]!.value = 'Escrito';
  retry.click();
  await turn();
  assert.equal(net.pending().length, 0, 'ya cargada, no se vuelve a pedir');
  assert.equal(fields[0]?.value, 'Escrito');
});

// --- 6. Detalle de una ilustración ---

test('RN-22: pulsar una etiqueta del detalle lo cierra (su enlace puede ser la misma página)', async () => {
  const dialog = new FakeNode('dialog');
  const tags = new FakeNode('ul');
  dialog.found.set('[data-detail-tags]', tags);
  doc.found.set('#illustration-detail', dialog);
  const { setUpIllustrationDetail } = await load<{ setUpIllustrationDetail: () => (illustration: object) => void }>('components', 'illustration-detail.js');
  setUpIllustrationDetail()({
    id: 7, title: 'Zorro', description: null, url: '/files/x', width: 10, height: 20, tags: ['gato', 'tinta'],
    author: { displayName: 'Ana', slug: 'ana' }, publishedAt: '2026-12-01T10:00:00Z', favorites: 3, favorited: false,
  });
  assert.equal(dialog.open, true);
  tags.querySelector('a')!.click();
  assert.equal(dialog.open, false);
});

// --- 8. Corazón con 429 ---

test('RN-13: con un 429, el aviso del corazón dice a qué hora se puede volver a intentar, como los formularios', async (t) => {
  const net = controlledFetch(t);
  const { createFavorite, favoriteButton } = await load<{
    createFavorite: (options: object) => object; favoriteButton: (favorite: object) => FakeNode;
  }>('components', 'favorite-button.js');
  const { failureOutcome } = await load<{ failureOutcome: (status: number, error: object) => { message: string } }>('utils', 'validate.js');
  favoriteButton(createFavorite({ title: 'Zorro', path: '/x', state: { favorites: 3, favorited: false } })).click();
  const error = failure({ code: 'RATE_LIMITED', message: 'Demasiadas peticiones.', retryAt: '2026-12-02T10:30:00Z' });
  await net.answer('PUT /x', error, 429);
  const text = main.querySelector('.floating-notice')?.textContent;
  assert.match(text ?? '', /Podrás volver a intentarlo a las \d{2}:\d{2}\./);
  assert.equal(text, failureOutcome(429, error).message);
});

// --- 9. Textos ---

test('Seguridad: un sustituto UTF-16 suelto es un carácter no válido, en el servidor y en el cliente; los emojis pasan', async () => {
  const client = await load<{ textProblem: typeof textProblem; displayNameProblem: (value: string) => string | null }>('utils', 'validate.js');
  for (const multiline of [true, false]) {
    const rule = { min: 1, max: 50, multiline };
    for (const check of [textProblem, client.textProblem]) {
      for (const bad of ['\ud800', 'a\udfffb', '\ude00\ud83d', '😀\ud83d']) assert.equal(check(bad, rule), 'Contiene caracteres no válidos', JSON.stringify(bad));
      for (const good of ['😀', '👩‍🎨', '🇪🇸', '𝒜bc', 'ñandú', '日本語']) assert.equal(check(good, rule), null, good);
    }
  }
  assert.equal(textProblem('a\nb', { min: 1, max: 50, multiline: true }), null);
  assert.equal(client.textProblem('a\nb', { min: 1, max: 50, multiline: true }), null);
});

// --- 1, 5 y 7. Páginas ---

test('Seguridad: en la vista previa de una obra no aprobada, el autor va sin enlace (su ficha puede no existir)', () => {
  assert.match(source('pages', 'comic.ts'), /authorLink\(comic\.authorCredit, comic\.status === 'approved' \? comic\.authorSlug : null, true\)/);
});

test('RN-22: si el envío falla con el diálogo de compartir ya cerrado, se vuelve a abrir antes de mostrar el error', () => {
  const ts = source('pages', 'community.ts');
  assert.match(ts, /if \(!result\.ok\) \{[\s\S]{0,250}if \(!shareDialog\.open\) shareDialog\.showModal\(\);\s*return failureOutcome\(result\.status, result\.error\);/);
});

test('RN-22: el mensaje del tablero se anuncia (role="status") y, si falla la carga, se puede reintentar', () => {
  const html = read(paths.publicDir, 'pages', 'community.html');
  assert.match(html, /<p class="community__message" role="status" data-board-message><\/p>/);
  assert.match(html, /<button class="button button--outline[^"]*" type="button" data-board-retry hidden>Reintentar<\/button>/);
  const ts = source('pages', 'community.ts');
  assert.match(ts, /\[data-board-retry\]/);
  assert.match(ts, /addEventListener\('click', \(\) => void loadBoard\(\)\)/);
});
