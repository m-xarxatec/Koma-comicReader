import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import * as limits from '../../config/limits.js';
import { paths } from '../../config/paths.js';
import { AUTHOR_LINK_FIELDS, checkAuthorLink, type AuthorLinkField } from '../../modules/authors/authors.rules.js';
import { authorBody } from '../../modules/authors/authors.schema.js';

// Parte visible de las fichas de autor (1-dic): reglas duplicadas en el cliente con paridad, servicios, /autores/:slug y
// el nombre del autor como enlace. Se carga el JS compilado (client/dist) con un documento mínimo, sin navegador.

// --- Documento mínimo: lo que usan las tarjetas ---

class FakeNode {
  className = '';
  hidden = false;
  href = '';
  alt = '';
  src = '';
  type = '';
  target = '';
  rel = '';
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  readonly listeners: string[] = [];
  children: (FakeNode | string)[] = [];
  constructor(readonly tag: string) {}
  readonly classList = { add: (name: string) => void (this.className += ` ${name}`) };
  append(...nodes: (FakeNode | string)[]): void {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: (FakeNode | string)[]): void {
    this.children = nodes;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  addEventListener(type: string): void {
    this.listeners.push(type);
  }
  get textContent(): string {
    return this.children.map((child) => (typeof child === 'string' ? child : child.textContent)).join('');
  }
  set textContent(value: string) {
    this.children = [value];
  }
  all(): FakeNode[] {
    return this.children.flatMap((child) => (typeof child === 'string' ? [] : [child, ...child.all()]));
  }
  querySelector(selector: string): FakeNode | null {
    const name = selector.replace(/^\./, '');
    return this.all().find((node) => node.tag === selector || node.className.split(' ').includes(name)) ?? null;
  }
}
Object.assign(globalThis, {
  document: { createElement: (tag: string) => new FakeNode(tag), addEventListener: () => undefined },
});

interface Links { website: string | null; instagram: string | null; x: string | null; youtube: string | null }
interface ClientAuthors {
  AUTHOR_BIO_MAX: number;
  AUTHOR_LINK_MAX: number;
  AUTHOR_PAGE_SIZE: number;
  AUTHOR_LINK_FIELDS: readonly AuthorLinkField[];
  authorBioProblem: (value: string) => string | null;
  authorLinkProblem: (field: AuthorLinkField, value: string) => string | null;
  authorLinks: (links: Links) => { field: AuthorLinkField; label: string; href: string }[];
  authorHref: (slug: string) => string;
  authorKindLabel: (kind: 'person' | 'publisher') => string;
  authorInitial: (name: string) => string;
  authorInput: (values: Readonly<Record<string, string>>) => Record<string, string>;
}
interface ClientAuthorsService {
  getAuthor: (slug: string) => Promise<unknown>;
  getAuthorComics: (slug: string, page: number) => Promise<unknown>;
  getAuthorIllustrations: (slug: string, page: number) => Promise<unknown>;
  getOwnAuthor: () => Promise<unknown>;
  saveOwnAuthor: (input: object) => Promise<unknown>;
  listAuthors: (page: number) => Promise<unknown>;
  saveAuthor: (id: number, input: object) => Promise<unknown>;
}
interface Card { slug: string; title: string; authorCredit: string; authorSlug: string | null; coverUrl: null; tags: { slug: string; name: string; type: 'genre' }[] }
interface Illustration {
  id: number; title: string; description: null; url: string; width: number; height: number; tags: string[];
  author: { displayName: string; slug: string | null }; publishedAt: string;
}
const load = <T>(...parts: string[]) => import(pathToFileURL(path.join(paths.clientDistDir, ...parts)).href) as Promise<T>;
const authors = await load<ClientAuthors>('utils', 'authors.js');
const service = await load<ClientAuthorsService>('services', 'authors.js');
const { homeCard } = await load<{ homeCard: (comic: Card, index: number, options?: { showAuthor?: boolean }) => FakeNode }>('components', 'home-cover.js');
const { chapterCard } = await load<{ chapterCard: (chapter: object, index: number, now: Date) => FakeNode }>('components', 'chapter-card.js');
const { illustrationTile } = await load<{
  illustrationTile: (illustration: Illustration, open: () => void, options?: { showAuthor?: boolean }) => FakeNode;
}>('components', 'illustration-board.js');

const read = (...parts: string[]) => readFileSync(path.join(...parts), 'utf8');
const source = (...parts: string[]) => read(paths.root, 'client', 'src', ...parts);
const page = (name: string) => read(paths.publicDir, 'pages', name).replace(/<!--[\s\S]*?-->/g, '');
const css = (name: string) => read(paths.publicDir, 'styles', 'components', name).replace(/\/\*[\s\S]*?\*\//g, '');
const count = (text: string, part: string) => text.split(part).length - 1;

const comic: Card = { slug: 'obra-1', title: 'Obra 1', authorCredit: 'Ana & Co', authorSlug: 'ana', coverUrl: null, tags: [{ slug: 'drama', name: 'Drama', type: 'genre' }] };
const drawing: Illustration = {
  id: 7, title: 'Zorro', description: null, url: '/files/x', width: 10, height: 20, tags: [],
  author: { displayName: 'Ana', slug: 'ana' }, publishedAt: '2026-12-01T10:00:00Z',
};

// Ningún enlace ni botón dentro de otro.
function assertNotNested(node: FakeNode, inside = false): void {
  const interactive = node.tag === 'a' || node.tag === 'button';
  assert.ok(!(interactive && inside), `<${node.tag}> dentro de un enlace o botón`);
  for (const child of node.children) if (typeof child !== 'string') assertNotNested(child, inside || interactive);
}
const links = (node: FakeNode) => node.all().filter((child) => child.tag === 'a').map((child) => child.href);

// --- Reglas con paridad ---

test('RN-07: los límites de las fichas del cliente son los del servidor', () => {
  assert.equal(authors.AUTHOR_BIO_MAX, limits.AUTHOR_BIO_MAX);
  assert.equal(authors.AUTHOR_LINK_MAX, limits.AUTHOR_LINK_MAX);
  assert.equal(authors.AUTHOR_PAGE_SIZE, limits.AUTHOR_PAGE_SIZE);
  assert.deepEqual([...authors.AUTHOR_LINK_FIELDS], [...AUTHOR_LINK_FIELDS]);
});

test('Seguridad: los enlaces de una ficha dan el mismo mensaje en el cliente que en el servidor', () => {
  const prefix = 'https://example.com/';
  const values = [
    'javascript:alert(1)', 'data:text/html,x', 'http://instagram.com/koma', '//instagram.com/koma', 'instagram.com/koma', 'https:instagram.com/koma',
    'https://user:pass@instagram.com/koma', 'https://user@x.com/koma', 'https://@x.com/', 'https://youtube.com:8443/koma', 'https://x.com/ko ma',
    'https://x.com/\u0007', 'https://x.com\\@evil.tld', 'https://', 'https://instagram.com/koma', 'HTTPS://WWW.INSTAGRAM.COM/koma',
    'https://m.twitter.com/koma', 'https://x.com/koma', 'https://youtu.be/abc', 'https://youtube.com/@koma', 'https://instagram.com.evil.tld/',
    'https://evilinstagram.com/', 'https://foo.x.com/', 'https://instagram.com./', 'https://koma.example/', 'https://ñandú.example/ñ',
    prefix + 'a'.repeat(limits.AUTHOR_LINK_MAX - prefix.length), prefix + 'a'.repeat(limits.AUTHOR_LINK_MAX - prefix.length + 1),
    prefix + 'ñ'.repeat(limits.AUTHOR_LINK_MAX - prefix.length),
  ];
  for (const field of AUTHOR_LINK_FIELDS) {
    for (const value of values) {
      const server = checkAuthorLink(field, value);
      assert.equal(authors.authorLinkProblem(field, value), server.ok ? null : server.message, `${field}: ${value}`);
      assert.equal(authors.authorLinkProblem(field, `  ${value} `), server.ok ? null : server.message, 'recortado como en el servidor');
    }
    assert.equal(authors.authorLinkProblem(field, ''), null, 'vacío: se borra');
    assert.equal(authors.authorLinkProblem(field, '   '), null);
  }
});

test('RN-07: la biografía da el mismo mensaje en el cliente que en el servidor', () => {
  for (const bio of ['', '  ', 'Hola\r\nmundo', '🙂'.repeat(limits.AUTHOR_BIO_MAX), '🙂'.repeat(limits.AUTHOR_BIO_MAX + 1), 'con\u0007control']) {
    const parsed = authorBody.safeParse({ bio });
    assert.equal(authors.authorBioProblem(bio), parsed.success ? null : parsed.error.issues[0]!.message, JSON.stringify(bio));
  }
});

test('Seguridad: la ficha solo pinta enlaces https de una lista cerrada, en su orden y con su nombre', () => {
  assert.deepEqual(authors.authorLinks({ website: null, instagram: null, x: null, youtube: null }), []);
  assert.deepEqual(
    authors.authorLinks({ website: 'https://koma.example/', instagram: 'javascript:alert(1)', x: 'http://x.com/a', youtube: 'https://youtu.be/a' }),
    [
      { field: 'website', label: 'Web', href: 'https://koma.example/' },
      { field: 'youtube', label: 'YouTube', href: 'https://youtu.be/a' },
    ],
  );
  assert.deepEqual(authors.authorLinks({ website: 'data:text/html,x', instagram: 'no es una URL', x: '//x.com', youtube: '' }), []);
});

test('RN-07: ruta, tipo, inicial y cuerpo de una ficha', () => {
  assert.equal(authors.authorHref('koma-original'), '/autores/koma-original');
  assert.equal(authors.authorHref('a/b'), '/autores/a%2Fb');
  assert.equal(authors.authorKindLabel('person'), 'Autor');
  assert.equal(authors.authorKindLabel('publisher'), 'Editorial');
  assert.equal(authors.authorInitial('  ánima pérez'), 'Á');
  assert.equal(authors.authorInitial('漫画'), '漫');
  assert.equal(authors.authorInitial(' '), 'K');
  assert.deepEqual(authors.authorInput({ bio: 'Hola', website: 'https://a.es/', x: '', otro: 'no' }), {
    bio: 'Hola', website: 'https://a.es/', instagram: '', x: '', youtube: '',
  });
});

// --- Servicios ---

function captureFetch(t: TestContext) {
  const sent: { url: string; init: RequestInit }[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return Response.json({});
  });
  return sent;
}

test('RN-07: los servicios de las fichas piden sus rutas de la API', async (t) => {
  const sent = captureFetch(t);
  await service.getAuthor('koma');
  await service.getAuthorComics('koma', 2);
  await service.getAuthorIllustrations('koma', 3);
  await service.getOwnAuthor();
  await service.saveOwnAuthor({ bio: 'Hola' });
  await service.listAuthors(2);
  await service.saveAuthor(9, { kind: 'publisher' });
  assert.deepEqual(sent.map(({ url, init }) => `${init.method} ${url}`), [
    'GET /api/authors/koma',
    'GET /api/authors/koma/comics?page=2',
    'GET /api/authors/koma/illustrations?page=3',
    'GET /api/me/author',
    'PATCH /api/me/author',
    'GET /api/admin/authors?page=2',
    'PATCH /api/admin/authors/9',
  ]);
  assert.ok(source('services', 'authors.ts').includes("from './api.js'"));
});

// --- El nombre del autor es un enlace, nunca dentro de otro enlace ni de un botón ---

test('Seguridad: la tarjeta de obra enlaza a la obra y, aparte, al autor: ningún enlace dentro de otro', () => {
  const card = homeCard(comic, 0);
  assertNotNested(card);
  assert.deepEqual(links(card), ['/obra/obra-1', '/autores/ana']);
  const author = card.querySelector('.author-link');
  assert.ok(author?.textContent.endsWith('Ana & Co'));
  assert.ok(card.querySelector('.comic-card__link')?.textContent.includes('Obra 1'), 'el título da nombre al enlace de la obra');
});

test('RN-07: sin ficha, el autor de la tarjeta es texto normal; en su propia ficha no se repite', () => {
  const plain = homeCard({ ...comic, authorSlug: null }, 0);
  assert.deepEqual(links(plain), ['/obra/obra-1']);
  assert.ok(plain.querySelector('.comic-card__author')?.textContent.endsWith('Ana & Co'));
  const own = homeCard(comic, 0, { showAuthor: false });
  assert.deepEqual(links(own), ['/obra/obra-1']);
  assert.equal(own.querySelector('.comic-card__author'), null);
});

test('RN-06: la tarjeta de capítulo sigue con un solo enlace, al lector, y la fecha en lugar del autor', () => {
  const card = chapterCard(
    { comic: { slug: 'obra-1', title: 'Obra 1', authorCredit: 'Ana', authorSlug: 'ana', coverUrl: null }, number: 3, title: 'Fin', publishedAt: '2026-12-01T09:00:00Z', moreSameDay: 0 },
    0,
    new Date('2026-12-01T10:00:00Z'),
  );
  assertNotNested(card);
  assert.deepEqual(links(card), ['/leer/obra-1/3']);
  assert.ok(card.querySelector('.comic-card__link')?.textContent.endsWith('hoy'));
  assert.ok(!card.textContent.includes('Ana'));
});

test('Seguridad: la ilustración del mosaico se abre con su botón y el autor es un enlace aparte', () => {
  const tile = illustrationTile(drawing, () => undefined);
  assertNotNested(tile);
  assert.deepEqual(links(tile), ['/autores/ana']);
  const open = tile.querySelector('button');
  assert.equal(open?.attributes.get('aria-haspopup'), 'dialog');
  assert.ok(open?.textContent.includes('Zorro'));
  assert.equal(tile.querySelector('.illustration-tile__author')?.textContent, 'De Ana');
  const plain = illustrationTile({ ...drawing, author: { displayName: 'Ana', slug: null } }, () => undefined);
  assert.deepEqual(links(plain), []);
  assert.equal(plain.querySelector('.illustration-tile__author')?.textContent, 'De Ana');
  assert.equal(illustrationTile(drawing, () => undefined, { showAuthor: false }).querySelector('.illustration-tile__author'), null);
});

test('RN-07: la ficha de obra, el hero y el detalle de una ilustración usan el mismo enlace al autor', () => {
  for (const [folder, file] of [['pages', 'comic.ts'], ['components', 'hero-carousel.ts'], ['components', 'illustration-detail.ts']] as const) {
    assert.match(source(folder, file), /\bauthorLink\(/, file);
  }
});

test('Seguridad: (CSS) el enlace al autor llega a 44 px, se distingue al señalarlo y la tarjeta sigue entera pulsable', () => {
  const link = css('author-link.css');
  assert.match(link, /\.author-link::after\s*\{[^}]*var\(--touch-target\)/);
  assert.match(link, /@media \(hover: hover\)\s*\{\s*\.author-link:hover/);
  for (const [sheet, selector] of [['comic-card.css', '.comic-card__link::after'], ['illustration-board.css', '.illustration-tile__open::after']] as const) {
    const at = css(sheet).indexOf(`${selector} {`);
    assert.notEqual(at, -1, selector);
    assert.match(css(sheet).slice(at, css(sheet).indexOf('}', at)), /position:\s*absolute;[\s\S]*inset:\s*0/);
  }
  for (const name of ['home.html', 'catalog.html', 'comic.html', 'community.html', 'author-profile.html']) {
    assert.ok(page(name).includes('/styles/components/author-link.css'), name);
  }
  for (const sheet of ['author-link.css', 'comic-card.css', 'illustration-board.css', 'author-profile.css', 'admin-authors.css']) {
    assert.doesNotMatch(css(sheet), /z-index:\s*-?\d/, sheet);
  }
});

// --- Componentes compartidos del tablero ---

test('Seguridad: el mosaico y el detalle viven en componentes, sin copia en community.ts ni en author-profile.ts', () => {
  for (const name of ['community.ts', 'author-profile.ts']) {
    const ts = source('pages', name);
    assert.ok(ts.includes("from '../components/illustration-board.js'"), name);
    assert.ok(ts.includes("from '../components/illustration-detail.js'"), name);
    for (const gone of ["'illustration-tile", 'data-detail-image', 'innerHTML']) assert.ok(!ts.includes(gone), `${name}: ${gone}`);
  }
  assert.match(css('tag-filter.css'), /\.tag-filter__link\s*\{/);
  assert.ok(!css('community-page.css').includes('.tag-filter__link'));
});

// --- /autores/:slug ---

test('RN-07: author-profile.html: un h1 con el nombre del servidor, secciones ocultas, estado, reintento y aviso sin JS', () => {
  const html = page('author-profile.html');
  assert.equal(count(html, '<h1'), 1);
  assert.match(html, /<h1[^>]*>\{\{title\}\}<\/h1>/);
  assert.match(html, /<nav class="breadcrumb[^"]*" aria-label="Ruta de navegación">\s*<a class="breadcrumb__link" href="\/">Inicio<\/a>/);
  for (const id of ['obras', 'ilustraciones']) assert.match(html, new RegExp(`<section [^>]*id="${id}" aria-labelledby="${id}-title" hidden>`), id);
  assert.match(html, /<div class="comic-grid comic-grid--catalog" id="author-comics-grid"><\/div>/);
  assert.match(html, /<ul class="illustration-board" id="author-illustrations-grid"><\/ul>/);
  for (const id of ['author-comics-more', 'author-illustrations-more']) assert.match(html, new RegExp(`<button [^>]*id="${id}"[^>]*hidden>Ver más</button>`), id);
  assert.match(html, /<button [^>]*id="author-retry"[^>]*hidden>Reintentar<\/button>/);
  assert.match(html, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
  assert.match(html, /<dialog class="illustration-detail" id="illustration-detail" aria-labelledby="illustration-detail-title">/);
  assert.ok(!/\sstyle=|\son[a-z]+=|<script(?![^>]*\ssrc=)/.test(html), 'sin estilos ni scripts en línea');
});

test('Seguridad: author-profile.ts pinta los enlaces con rel y aviso de pestaña nueva, sin repetir y de página en página', () => {
  const ts = source('pages', 'author-profile.ts');
  assert.ok(ts.includes("'noopener noreferrer nofollow ugc'"));
  assert.ok(ts.includes("'_blank'"));
  assert.ok(ts.includes('(se abre en otra pestaña)'));
  assert.match(ts, /authorLinks\(/);
  assert.match(ts, /mergeBy\(/);
  assert.match(ts, /hasMorePages\([^)]*AUTHOR_PAGE_SIZE\)/);
  assert.match(ts, /showAuthor: false/);
  assert.match(css('author-profile.css'), /\.author-profile__bio\s*\{[^}]*white-space:\s*pre-line/);
});

// --- /perfil y /admin ---

test('RN-07: /perfil lleva «Mi ficha de autor» oculta y plegada, con los límites del servidor; profile.ts la arranca salvo para el admin', () => {
  const html = page('profile.html');
  const card = html.slice(html.indexOf('id="mi-ficha"'), html.indexOf('</section>', html.indexOf('id="mi-ficha"')));
  assert.match(html, /<section class="profile-card[^"]*" id="mi-ficha" aria-labelledby="own-author-title" hidden>/);
  assert.match(card, /<details class="profile-card__edit">/);
  assert.match(card, /<form class="form profile-card__form" id="own-author-form">/, 'sin action: un formulario no envía PATCH');
  for (const name of ['bio', ...AUTHOR_LINK_FIELDS]) assert.match(card, new RegExp(`name="${name}"`), name);
  assert.ok(card.includes(`Hasta ${limits.AUTHOR_BIO_MAX} caracteres.`));
  assert.match(card, /type="submit" disabled data-needs-js>/);
  assert.match(source('pages', 'profile.ts'), /setUpOwnAuthor\(/);
  const ts = source('components', 'own-author.ts');
  assert.match(ts, /bindForm\(/);
  assert.match(ts, /authorHref\(/);
});

test('RN-07: /admin lleva «Autores» con lista, mensaje y paginación, y el tipo solo se edita en las fichas importadas', () => {
  const html = page('admin.html');
  const section = html.slice(html.indexOf('<section id="autores"'), html.indexOf('</section>', html.indexOf('<section id="autores"')));
  for (const hook of ['message', 'table', 'rows', 'pager', 'count']) assert.equal(count(section, `data-${hook}="authors"`), 1, hook);
  assert.equal(count(html, 'href="#autores"'), 1);
  assert.match(source('components', 'author-edit-form.ts'), /if \(!author\.isAccount\)/);
  const admin = source('pages', 'admin.ts');
  assert.match(admin, /listAuthors\(/);
  assert.match(admin, /saveAuthor\(/);
  assert.doesNotMatch(admin, /\.innerHTML/);
});
