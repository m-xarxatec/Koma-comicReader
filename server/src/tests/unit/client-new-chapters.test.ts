import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { paths } from '../../config/paths.js';

// Portada con «Nuevos capítulos» y las páginas /novedades y /generos (1-dic, aprobado por el desarrollador pese a las
// funciones congeladas). Se leen los archivos como texto, sin navegador; las funciones puras se importan de client/dist.

interface ClientNewChapters {
  HOME_NEW_CHAPTERS: number;
  NEW_CHAPTERS_PAGE_SIZE: number;
  chapterLine: (number: number, title: string, moreSameDay: number) => string;
  dayLabel: (publishedAt: string, now?: Date) => string;
}
interface Keyed { slug: string }
interface ClientCatalog {
  hasMorePages: (page: number, total: number, pageSize?: number) => boolean;
  mergeBy: <T>(shown: readonly T[], incoming: readonly T[], key: (item: T) => string) => { all: T[]; added: T[] };
  mergeBySlug: <T extends Keyed>(shown: readonly T[], incoming: readonly T[]) => { all: T[]; added: T[] };
}

const load = <T>(...parts: string[]) => import(pathToFileURL(path.join(paths.clientDistDir, ...parts)).href) as Promise<T>;
const news = await load<ClientNewChapters>('utils', 'new-chapters.js');
const catalog = await load<ClientCatalog>('utils', 'catalog.js');

const read = (...parts: string[]) => readFileSync(path.join(paths.publicDir, ...parts), 'utf8');
const css = (file: string) => read('styles', 'components', file).replace(/\/\*[\s\S]*?\*\//g, '');
const source = (...parts: string[]) => readFileSync(path.join(paths.root, 'client', 'src', ...parts), 'utf8');
const count = (text: string, part: string) => text.split(part).length - 1;
const section = (html: string, id: string) => html.slice(html.indexOf(`id="${id}"`), html.indexOf('</section>', html.indexOf(`id="${id}"`)));

function filesUnder(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'tests' ? [] : filesUnder(full, pattern);
    return pattern.test(entry.name) ? [full] : [];
  });
}

test('RN-06: (novedades) la portada enseña 6 capítulos y /novedades pide de 24 en 24', () => {
  assert.equal(news.HOME_NEW_CHAPTERS, 6);
  assert.equal(news.NEW_CHAPTERS_PAGE_SIZE, 24);
});

test('RN-06: (novedades) la línea del capítulo no repite el título predeterminado y suma los demás del mismo día', () => {
  assert.equal(news.chapterLine(4, 'El regreso', 0), 'Capítulo 4 · El regreso');
  assert.equal(news.chapterLine(4, 'Capítulo 4', 0), 'Capítulo 4');
  assert.equal(news.chapterLine(4, '  Capítulo 4 ', 0), 'Capítulo 4', 'con espacios alrededor');
  assert.equal(news.chapterLine(4, 'Capítulo 3', 0), 'Capítulo 4 · Capítulo 3', 'solo el de su número es el predeterminado');
  assert.equal(news.chapterLine(4, '', 0), 'Capítulo 4');
  assert.equal(news.chapterLine(4, 'El regreso', 3), 'Capítulo 4 · El regreso (y 3 más)');
  assert.equal(news.chapterLine(12, 'Capítulo 12', 1), 'Capítulo 12 (y 1 más)');
});

test('RN-06: (novedades) la fecha dice hoy, ayer o hace N días por día de Madrid, y desde 7 días la fecha corta', () => {
  const now = new Date('2026-12-01T10:00:00Z'); // 1-dic, 11:00 en Madrid
  assert.equal(news.dayLabel('2026-12-01T09:00:00Z', now), 'hoy');
  assert.equal(news.dayLabel('2026-11-30T23:30:00Z', now), 'hoy', '00:30 del 1-dic en Madrid');
  assert.equal(news.dayLabel('2026-11-30T22:59:00Z', now), 'ayer', '23:59 del 30-nov en Madrid');
  assert.equal(news.dayLabel('2026-11-29T12:00:00Z', now), 'hace 2 días');
  assert.equal(news.dayLabel('2026-11-25T12:00:00Z', now), 'hace 6 días');
  assert.equal(news.dayLabel('2026-11-24T12:00:00Z', now), '24 nov 2026');
  assert.equal(news.dayLabel('2026-11-04T12:00:00Z', now), '4 nov 2026');
  assert.equal(news.dayLabel('2026-12-03T12:00:00Z', now), 'hoy', 'una fecha futura cuenta como hoy');
  assert.equal(news.dayLabel('no es una fecha', now), '');
  // Cambio de hora (25-oct-2026): los días se cuentan por calendario, no de 24 en 24 horas.
  assert.equal(news.dayLabel('2026-10-24T22:30:00Z', new Date('2026-10-25T23:30:00Z')), 'ayer');
});

test('Seguridad: (novedades) «Ver más» reutiliza las funciones del catálogo: tamaño de página y sin repetir obras', () => {
  assert.equal(catalog.hasMorePages(1, 25), true);
  assert.equal(catalog.hasMorePages(1, 25, 24), true);
  assert.equal(catalog.hasMorePages(1, 25, 30), false);
  assert.equal(catalog.hasMorePages(2, 48, 24), false);
  const a = { comic: { slug: 'a' }, number: 3 };
  const b = { comic: { slug: 'b' }, number: 1 };
  const merged = catalog.mergeBy([a], [{ comic: { slug: 'a' }, number: 4 }, b], (item) => item.comic.slug);
  assert.deepEqual(merged, { all: [a, b], added: [b] });
  assert.deepEqual(catalog.mergeBySlug([{ slug: 'x' }], [{ slug: 'x' }, { slug: 'y' }]).added, [{ slug: 'y' }]);
});

test('RN-06: home.html: «Nuevos capítulos» en lugar de «Más para leer», oculta al empezar, con la cuadrícula del catálogo y «Ver todos»', () => {
  const html = read('pages', 'home.html');
  assert.ok(!html.includes('Más para leer'));
  assert.ok(!html.includes('comic-grid--shelf'));
  assert.match(html, /<section class="content-section" id="novedades" aria-labelledby="novedades-title" hidden>/);
  const block = section(html, 'novedades');
  assert.match(block, /<h2 class="section-heading__title" id="novedades-title">Nuevos capítulos<\/h2>/);
  assert.match(block, /<a class="text-link" href="\/novedades">Ver todos /);
  assert.match(block, /<div class="comic-grid comic-grid--catalog" id="[a-z-]+"><\/div>/);
  assert.ok(html.indexOf('id="novedades"') < html.indexOf('id="generos"'), 'en el sitio de «Más para leer»');
  assert.match(section(html, 'generos'), /<a class="text-link" href="\/generos">Ver todos /);
});

test('RN-06: home.ts pide los nuevos capítulos una vez, aparte de las demás secciones, y ya no reparte obras a «Más para leer»', () => {
  const ts = source('pages', 'home.ts');
  assert.equal(count(ts, "'/api/new-chapters'"), 1);
  assert.match(ts, /^void loadNewChapters\(\);$/m);
  assert.match(ts, /HOME_NEW_CHAPTERS/);
  assert.match(ts, /chapterCard\(/);
  for (const gone of ['splitHome', 'SHELF_SIZE', 'shelf', 'innerHTML']) assert.ok(!ts.includes(gone), gone);
});

test('Seguridad: (novedades) la tarjeta de capítulo reutiliza la de la obra (homeCard), enlaza al lector y pinta con textContent', () => {
  const ts = source('components', 'chapter-card.ts');
  assert.match(ts, /from '\.\/home-cover\.js'/);
  assert.match(ts, /homeCard\(/);
  assert.match(ts, /`\/leer\/\$\{encodeURIComponent\([^)]*\)\}\/\$\{[^}]*\}`/);
  assert.match(ts, /createElement\('time'\)/);
  assert.match(ts, /dateTime/);
  assert.ok(!ts.includes("createElement('img')"), 'la portada la pone comic-card');
  assert.ok(!ts.includes('innerHTML'));
});

test('RN-06: new-chapters.html: título, migas, un solo h1, cuadrícula, estado, «Ver más», reintento y aviso sin JS', () => {
  const html = read('pages', 'new-chapters.html');
  assert.match(html, /<title>Nuevos capítulos · Koma<\/title>/);
  assert.equal(count(html, '<h1'), 1);
  assert.match(html, /<h1 [^>]*>Nuevos capítulos<\/h1>/);
  assert.match(html, /<nav class="breadcrumb[^"]*" aria-label="Ruta de navegación">\s*<a class="breadcrumb__link" href="\/">Inicio<\/a>/);
  assert.match(html, /<div class="comic-grid comic-grid--catalog" id="new-chapters-grid"><\/div>/);
  assert.equal(count(html, 'role="status"'), 1);
  assert.match(html, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
  assert.match(html, /<button [^>]*id="new-chapters-more"[^>]*hidden>Ver más<\/button>/);
  assert.match(html, /<button [^>]*id="new-chapters-retry"[^>]*hidden>Reintentar<\/button>/);
  assert.match(html, /<script type="module" src="\/js\/pages\/new-chapters\.js"><\/script>/);
});

test('RN-06: new-chapters.ts: una carga a la vez, sin repetir obras, por páginas y con el aviso de vacío', () => {
  const ts = source('pages', 'new-chapters.ts');
  assert.match(ts, /`\/api\/new-chapters\?page=\$\{/);
  assert.match(ts, /if \(store\.loading\) return;/);
  assert.match(ts, /mergeBy\(/);
  assert.match(ts, /hasMorePages\(/);
  assert.match(ts, /progressLabel\(/);
  assert.match(ts, /Todavía no hay capítulos publicados/);
  assert.ok(!ts.includes('innerHTML'));
});

test('Seguridad: genres.html: título, migas, un solo h1, la cuadrícula de muchos géneros, estado, reintento y aviso sin JS', () => {
  const html = read('pages', 'genres.html');
  assert.match(html, /<title>Géneros · Koma<\/title>/);
  assert.equal(count(html, '<h1'), 1);
  assert.match(html, /<h1 [^>]*>Géneros<\/h1>/);
  assert.match(html, /<nav class="breadcrumb[^"]*" aria-label="Ruta de navegación">/);
  assert.match(html, /<div class="genre-grid genre-grid--all" id="genres-grid"><\/div>/);
  assert.equal(count(html, 'role="status"'), 1);
  assert.match(html, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
  assert.match(html, /<button [^>]*id="genres-retry"[^>]*hidden>Reintentar<\/button>/);
  assert.match(html, /<link rel="stylesheet" href="\/styles\/components\/genres\.css">/);
  assert.match(html, /<script type="module" src="\/js\/pages\/genres\.js"><\/script>/);
});

test('Seguridad: genres.ts pinta un enlace genre-tile por género de /api/tags/with-comics hacia el catálogo filtrado', () => {
  const ts = source('pages', 'genres.ts');
  assert.equal(count(ts, "'/api/tags/with-comics'"), 1);
  assert.match(ts, /catalogHref\(\[tag\.slug\]\)/);
  assert.match(ts, /'genre-tile'/);
  assert.match(ts, /Todavía no hay géneros con obras/);
  assert.ok(!ts.includes('innerHTML'));
});

test('Seguridad: (CSS) baldosas de género: 4 colores repetidos, modificador para muchas, hover solo con ratón y foco y dedo iluminados', () => {
  const sheet = css('genres.css');
  for (const n of [2, 3, 4]) assert.match(sheet, new RegExp(`\\.genre-tile:nth-child\\(4n \\+ ${n}\\)\\s*\\{[^}]*--color-home-genre-${n}`), String(n));
  assert.match(sheet, /\.genre-grid--all\s*\{/);
  const media = sheet.indexOf('@media (hover: hover)');
  assert.notEqual(media, -1);
  assert.ok(!sheet.slice(0, media).includes(':hover'), 'ningún :hover fuera de @media (hover: hover)');
  assert.match(sheet, /\.genre-tile:focus-visible,\s*\.genre-tile:active\s*\{/);
  assert.match(sheet, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.genre-tile\s*\{\s*transition:\s*none;/);
});

test('Seguridad: sin restos de «Más para leer» en client/ ni en server/src (shelf, SHELF_SIZE, comic-grid--shelf)', () => {
  const files = [
    ...filesUnder(path.join(paths.root, 'client', 'src'), /\.ts$/),
    ...filesUnder(path.join(paths.publicDir), /\.(html|css)$/),
    ...filesUnder(path.join(paths.root, 'server', 'src'), /\.ts$/),
  ];
  const wrong = files
    .filter((file) => /Más para leer|SHELF_SIZE|comic-grid--shelf|\bshelf\b/.test(readFileSync(file, 'utf8')))
    .map((file) => path.relative(paths.root, file));
  assert.deepEqual(wrong, []);
});
