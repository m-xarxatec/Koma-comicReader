import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { paths } from '../../config/paths.js';

// Catálogo en su página (1-dic): /catalogo con buscador, géneros y «Ver más»; la portada, con los más leídos y un enlace.
// Se leen los archivos como texto, sin navegador; las funciones puras se importan de client/dist.

interface Item { slug: string }
interface ClientCatalog {
  CATALOG_PAGE_SIZE: number;
  hasMorePages: (page: number, total: number) => boolean;
  mergeBySlug: <T extends Item>(shown: readonly T[], incoming: readonly T[]) => { all: T[]; added: T[] };
  countLabel: (total: number) => string;
  progressLabel: (shown: number, total: number) => string;
  catalogHref: (tags: readonly string[]) => string;
}
const catalog = (await import(pathToFileURL(path.join(paths.clientDistDir, 'utils', 'catalog.js')).href)) as ClientCatalog;

const read = (...parts: string[]) => readFileSync(path.join(paths.publicDir, ...parts), 'utf8');
const css = (...parts: string[]) => read('styles', ...parts).replace(/\/\*[\s\S]*?\*\//g, '');
const source = (name: string) => readFileSync(path.join(paths.root, 'client', 'src', 'pages', name), 'utf8');
const count = (text: string, part: string) => text.split(part).length - 1;

function filesUnder(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(full, pattern);
    return pattern.test(entry.name) ? [full] : [];
  });
}

test('Seguridad: (CU-01) quedan más obras mientras las páginas pedidas no cubran el total', () => {
  assert.equal(catalog.CATALOG_PAGE_SIZE, 24);
  assert.equal(catalog.hasMorePages(1, 0), false);
  assert.equal(catalog.hasMorePages(1, 24), false);
  assert.equal(catalog.hasMorePages(1, 25), true);
  assert.equal(catalog.hasMorePages(2, 48), false);
  assert.equal(catalog.hasMorePages(2, 60), true);
  assert.equal(catalog.hasMorePages(3, 60), false);
});

test('Seguridad: (CU-01) al añadir una página no se repite ninguna obra, aunque el catálogo haya cambiado', () => {
  const a = { slug: 'a' };
  const b = { slug: 'b' };
  const c = { slug: 'c' };
  assert.deepEqual(catalog.mergeBySlug([a, b], [{ slug: 'b' }, c]), { all: [a, b, c], added: [c] });
  assert.deepEqual(catalog.mergeBySlug([], [a, { slug: 'a' }, b]), { all: [a, b], added: [a, b] }, 'ni dentro de la misma página');
  assert.deepEqual(catalog.mergeBySlug([a], [{ slug: 'a' }]), { all: [a], added: [] });
  const shown = [a];
  catalog.mergeBySlug(shown, [b]);
  assert.deepEqual(shown, [a], 'no cambia la lista que recibe');
});

test('Seguridad: (CU-01) contador y aviso del catálogo, en singular y en plural, sin pasarse del total', () => {
  assert.equal(catalog.countLabel(0), '0 obras');
  assert.equal(catalog.countLabel(1), '1 obra');
  assert.equal(catalog.countLabel(60), '60 obras');
  assert.equal(catalog.progressLabel(48, 60), 'Mostrando 48 de 60');
  assert.equal(catalog.progressLabel(60, 59), 'Mostrando 60 de 60', 'se retiró una obra ya pintada');
});

test('Seguridad: (CU-01) los enlaces a un género llevan a /catalogo?tags=', () => {
  assert.equal(catalog.catalogHref(['drama']), '/catalogo?tags=drama');
  assert.equal(catalog.catalogHref(['drama', 'magia']), '/catalogo?tags=drama%2Cmagia');
  assert.equal(catalog.catalogHref([]), '/catalogo');
});

test('Seguridad: (CU-01) catalog.html: título, un solo h1, buscador GET a /catalogo siempre visible, aviso sin JS y zona de estado', () => {
  const html = read('pages', 'catalog.html');
  assert.match(html, /<title>Catálogo · Koma<\/title>/);
  assert.equal(count(html, '<h1'), 1);
  assert.match(html, /<form class="catalog-filters" action="\/catalogo" method="get" role="search"/);
  assert.equal(count(html, '<details'), 0, 'sin desplegable');
  assert.match(html, /<input [^>]*name="q"[^>]*type="search"/);
  assert.match(html, /<fieldset[^>]*>\s*<legend[^>]*>Géneros<\/legend>/);
  assert.match(html, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
  assert.equal(count(html, 'role="status"'), 1);
  assert.match(html, /<button [^>]*id="catalog-more"[^>]*hidden>Ver más<\/button>/);
  assert.match(html, /<button [^>]*id="catalog-retry"[^>]*hidden>Reintentar<\/button>/);
  assert.match(html, /<div class="comic-grid comic-grid--catalog" id="catalog-grid">/);
  assert.match(html, /<script type="module" src="\/js\/pages\/catalog\.js"><\/script>/);
});

test('Seguridad: (CU-01) catalog.ts ignora page, no dispara dos cargas a la vez, pinta sin innerHTML y conserva las validaciones', () => {
  const ts = source('catalog.ts');
  assert.match(ts, /queryProblem\(/);
  assert.match(ts, /tagsProblem\(/);
  assert.match(ts, /if \(store\.loading\) return;/);
  assert.match(ts, /mergeBySlug\(/);
  assert.match(ts, /hasMorePages\(/);
  assert.ok(!ts.includes('state.page'), 'la página de la URL no se usa');
  assert.ok(!ts.includes('innerHTML'));
});

test('Seguridad: (CU-01) home.html: sin filtros ni paginación, «Los más leídos» y el enlace a /catalogo, que no depende de JS', () => {
  const html = read('pages', 'home.html');
  for (const gone of ['catalog-filters', 'catalog-pagination', '<details', 'comic-grid--trending']) assert.equal(count(html, gone), 0, gone);
  const featured = html.slice(html.indexOf('id="destacados"'), html.indexOf('</section>', html.indexOf('id="destacados"')));
  assert.match(featured, /<h2 class="section-heading__title" id="destacados-title">Los más leídos<\/h2>/);
  assert.match(featured, /<div class="comic-grid comic-grid--catalog" id="featured-grid">/);
  assert.match(featured, /<a class="button button--primary[^"]*" href="\/catalogo">Ver catálogo completo/);
  assert.match(featured, /role="status"/);
  assert.match(featured, /id="featured-retry"[^>]*hidden>Reintentar</);
  assert.match(html, /<div class="comic-grid comic-grid--catalog[^"]*" id="trending-grid">/, 'home.html conserva la cuadrícula #trending-grid (comic-grid--catalog)');
});

test('RN-19: home.ts pide los más leídos a GET /api/featured-comics, y el hero sigue con GET /api/comics', () => {
  const ts = source('home.ts');
  assert.equal(count(ts, "'/api/featured-comics'"), 1);
  assert.equal(count(ts, "'/api/comics'"), 1);
  assert.match(ts, /Todavía no hay obras publicadas/);
  for (const gone of ['settleCatalogScroll', 'scrollToCatalog', "'/api/tags'", 'innerHTML', 'location.search']) assert.ok(!ts.includes(gone), gone);
});

test('Seguridad: (CU-01) ninguna plantilla ni fuente enlaza ya al catálogo de la portada (#catalogo ni /?tags=)', () => {
  const files = [
    ...filesUnder(path.join(paths.publicDir, 'pages'), /\.html$/),
    ...filesUnder(path.join(paths.publicDir, 'errors'), /\.html$/),
    ...filesUnder(path.join(paths.root, 'client', 'src'), /\.ts$/),
    ...['utils', 'middlewares', 'modules'].flatMap((dir) => filesUnder(path.join(paths.root, 'server', 'src', dir), /\.ts$/)),
  ];
  const wrong = files
    .filter((file) => /#catalogo|["'`]\/\?(?:q|tags|page)=|`\/\$\{catalogQueryString/.test(readFileSync(file, 'utf8')))
    .map((file) => path.relative(paths.root, file));
  assert.deepEqual(wrong, []);
});

test('Seguridad: (CSS) el género seleccionado se ilumina con borde y brillo de tokens y además lleva marca de verificación', () => {
  const sheet = css('components', 'catalog-filters.css');
  const checked = /\.catalog-filters__choice:has\(:checked\)\s*\{([^}]*)\}/.exec(sheet)?.[1] ?? '';
  assert.match(checked, /border-color:\s*var\(--color-accent\)/);
  assert.match(checked, /box-shadow:\s*var\(--shadow-glow-selected\)/);
  assert.match(sheet, /:checked \+ \.catalog-filters__mark \.icon\s*\{[^}]*visibility:\s*visible/);
  assert.match(sheet, /\.catalog-filters__choice:has\(:focus-visible\)\s*\{[^}]*outline:/);
  assert.match(source('catalog.ts'), /#icon-check/);
});

test('Seguridad: (CSS) la tarjeta señalada se ilumina con teclado, dedo y ratón; el hover, solo donde hay ratón', () => {
  const sheet = css('components', 'comic-card.css');
  const lit = /\.comic-card:has\(\.comic-card__link:focus-visible\),\s*\.comic-card:active\s*\{([^}]*)\}/.exec(sheet)?.[1] ?? '';
  assert.match(lit, /border-color:\s*var\(--color-accent\)/);
  assert.match(lit, /box-shadow:\s*var\(--shadow-glow-card\)/);
  for (const name of ['comic-card.css', 'catalog-filters.css']) {
    const text = css('components', name);
    const media = text.indexOf('@media (hover: hover)');
    assert.notEqual(media, -1, name);
    assert.ok(!text.slice(0, media).includes(':hover'), `${name}: ningún :hover fuera de @media (hover: hover)`);
  }
  assert.match(sheet, /@media \(prefers-reduced-motion: reduce\)/);
  for (const name of ['--shadow-glow-card', '--shadow-glow-selected']) assert.match(css('variables.css'), new RegExp(`${name}:[^;]*var\\(--color-`), name);
});

test('Seguridad: (CSS) sin estilos ni variables muertas tras sacar el catálogo de la portada', () => {
  const all = readdirSync(path.join(paths.publicDir, 'styles', 'components')).map((file) => css('components', file)).join('\n');
  for (const gone of ['comic-grid--trending', 'home-cover--compact', 'catalog-filters__summary', 'catalog-filters__form']) assert.ok(!all.includes(gone), gone);
  for (const gone of ['--home-shelf-cover-width', '--font-size-home-cover-letter-compact', '--home-card-slide-width-wide', '--home-trending-width-wide', '--home-filters-']) {
    assert.ok(!css('variables.css').includes(gone), gone);
  }
});
