import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import * as limits from '../../config/limits.js';
import { paths } from '../../config/paths.js';
import { boardQuery } from '../../modules/illustrations/illustrations.schema.js';
import { HEADER_MARKER, renderTemplate } from '../../utils/layout.js';

// Buscador por página (2-dic): estado de la URL de /comunidad, filtro de /tutoriales y cabecera con y sin buscador. Se
// carga el JS compilado del cliente (client/dist); el HTML y el CSS se leen como texto.

interface BoardState {
  q?: string;
  tag: string | null;
  page: number;
}
interface ClientIllustrations {
  ILLUSTRATION_QUERY_MAX: number;
  readBoardState: (search: URLSearchParams) => BoardState;
  boardQueryString: (state: BoardState) => string;
  boardHref: (state: BoardState) => string;
  boardCountText: (total: number, state: BoardState) => string;
  boardEmptyText: (total: number, state: BoardState) => string;
  boardActions: (total: number, state: BoardState) => { clear: boolean; all: boolean };
}
interface Tutorial {
  title: string;
  description: string;
}
interface ClientTutorials {
  readTutorialsQuery: (search: URLSearchParams) => string;
  tutorialsHref: (q: string) => string;
  tutorialMatches: (tutorial: Tutorial, q: string) => boolean;
  tutorialsStatus: (shown: number, total: number, q: string) => string;
}

const load = <T>(file: string) => import(pathToFileURL(path.join(paths.clientDistDir, file)).href) as Promise<T>;
const board = await load<ClientIllustrations>('utils/illustrations.js');
const tutorials = await load<ClientTutorials>('utils/tutorials.js');
const read = (...parts: string[]) => readFileSync(path.join(...parts), 'utf8');
const count = (html: string, text: string) => html.split(text).length - 1;

test('RN-22: q vive en la URL del tablero: se recorta, y la que el servidor rechazaría se descarta', () => {
  const state = (query: string) => board.readBoardState(new URLSearchParams(query));
  assert.deepEqual(state('q=gatos&tag=fan-art&page=2'), { q: 'gatos', tag: 'fan-art', page: 2 });
  assert.deepEqual(state('q=%20%20gatos%20'), { q: 'gatos', tag: null, page: 1 });
  assert.deepEqual(state('q='), { tag: null, page: 1 });
  assert.deepEqual(state('q=%20'), { tag: null, page: 1 });
  for (const q of ['a'.repeat(limits.ILLUSTRATION_QUERY_MAX + 1), 'a\u0000b', 'a\u0007b', '\ud800']) {
    const search = { get: (name: string) => (name === 'q' ? q : null) } as unknown as URLSearchParams;
    assert.deepEqual(board.readBoardState(search), { tag: null, page: 1 }, JSON.stringify(q));
    assert.equal(boardQuery.safeParse({ q }).success, false, `el servidor también rechaza ${JSON.stringify(q)}`);
  }
  for (const q of ['a'.repeat(limits.ILLUSTRATION_QUERY_MAX), '😀'.repeat(limits.ILLUSTRATION_QUERY_MAX), '50% _', "O'Brien"]) {
    assert.equal(state(new URLSearchParams({ q }).toString()).q, q);
    assert.equal(boardQuery.parse({ q }).q, q);
  }
  assert.equal(boardQuery.parse({}).q, '');
  assert.equal(board.ILLUSTRATION_QUERY_MAX, limits.ILLUSTRATION_QUERY_MAX);
});

test('RN-22: la consulta y los enlaces del tablero conservan q, escapada, junto a la etiqueta y la página', () => {
  assert.equal(board.boardQueryString({ q: 'gatos', tag: null, page: 1 }), '?q=gatos');
  assert.equal(board.boardQueryString({ q: 'a&b=c #1', tag: 'fan-art', page: 3 }), '?q=a%26b%3Dc+%231&tag=fan-art&page=3');
  assert.equal(board.boardQueryString({ q: '', tag: null, page: 1 }), '');
  assert.equal(board.boardHref({ q: 'gatos', tag: null, page: 2 }), '/comunidad?q=gatos&page=2#tablero');
});

test('RN-22: el tablero dice cuántos resultados hay y con qué filtro, y ofrece quitarlo', () => {
  assert.equal(board.boardCountText(3, { q: 'gatos', tag: null, page: 1 }), '3 ilustraciones para «gatos».');
  assert.equal(board.boardCountText(1, { q: 'gatos', tag: 'tinta', page: 1 }), '1 ilustración para «gatos» con la etiqueta #tinta.');
  assert.equal(board.boardCountText(2, { tag: null, page: 1 }), '2 ilustraciones.');
  assert.equal(board.boardEmptyText(0, { tag: null, page: 1 }), 'Todavía no hay ilustraciones. ¡Comparte la primera!');
  assert.equal(board.boardEmptyText(0, { tag: 'tinta', page: 1 }), 'Todavía no hay ilustraciones con la etiqueta #tinta.');
  assert.equal(board.boardEmptyText(0, { q: 'gatos', tag: null, page: 1 }), 'No hay ilustraciones para «gatos».');
  assert.equal(board.boardEmptyText(30, { q: 'gatos', tag: null, page: 9 }), 'Esta página no tiene ilustraciones.');
  assert.deepEqual(board.boardActions(3, { tag: 'tinta', page: 1 }), { clear: false, all: false });
  assert.deepEqual(board.boardActions(3, { q: 'gatos', tag: null, page: 1 }), { clear: true, all: false });
  assert.deepEqual(board.boardActions(0, { q: 'gatos', tag: null, page: 1 }), { clear: false, all: true }, 'las dos llevarían al mismo sitio');
  assert.deepEqual(board.boardActions(0, { q: 'gatos', tag: 'tinta', page: 1 }), { clear: true, all: true });
  assert.deepEqual(board.boardActions(0, { tag: null, page: 1 }), { clear: false, all: false });
});

test('RN-22: en /comunidad las etiquetas populares están a la vista (sin desplegable) y hay enlaces para quitar la búsqueda', () => {
  const html = read(paths.publicDir, 'pages', 'community.html').replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(!html.includes('<details'), 'sin desplegable');
  assert.match(html, /<nav class="tag-filter" aria-label="Etiquetas populares" data-board-tags hidden><\/nav>/);
  assert.match(html, /<a class="[^"]*" href="\/comunidad#tablero" data-board-clear hidden>Quitar búsqueda<\/a>/);
  assert.match(html, /<a class="[^"]*" href="\/comunidad#tablero" data-board-all hidden>Ver todas<\/a>/);
  const css = read(paths.publicDir, 'styles', 'components', 'community-page.css');
  for (const gone of ['community__fold', 'community__toggle', 'community-unfold']) assert.ok(!css.includes(gone), gone);
});

test('Seguridad: (CU-42) los tutoriales se filtran por título y descripción, sin mayúsculas ni acentos y con todas las palabras', () => {
  const tutorial = { title: 'Cómo dibujar OJOS', description: 'Anatomía básica, paso a paso.' };
  for (const q of ['', '   ', 'ojos', 'COMO', 'anatomia', 'Anatomía  ojos', 'paso dibu', 'dibujár']) {
    assert.equal(tutorials.tutorialMatches(tutorial, q), true, JSON.stringify(q));
  }
  for (const q of ['manos', 'ojos manos', '.*', '%']) assert.equal(tutorials.tutorialMatches(tutorial, q), false, JSON.stringify(q));
});

test('Seguridad: (CU-42) la búsqueda de tutoriales vive en la URL y su estado dice cuántos hay', () => {
  assert.equal(tutorials.readTutorialsQuery(new URLSearchParams('q=%20ojos%20')), 'ojos');
  assert.equal(tutorials.readTutorialsQuery(new URLSearchParams('')), '');
  assert.equal(tutorials.tutorialsHref('a&b ñ'), '/tutoriales?q=a%26b+%C3%B1');
  assert.equal(tutorials.tutorialsHref(' '), '/tutoriales');
  assert.equal(tutorials.tutorialsStatus(0, 0, ''), 'Todavía no hay tutoriales. Vuelve pronto.');
  assert.equal(tutorials.tutorialsStatus(0, 0, 'ojos'), 'Todavía no hay tutoriales. Vuelve pronto.');
  assert.equal(tutorials.tutorialsStatus(5, 5, ''), '');
  assert.equal(tutorials.tutorialsStatus(0, 5, 'ojos'), 'No hay tutoriales para «ojos».');
  assert.equal(tutorials.tutorialsStatus(1, 5, 'ojos'), '1 tutorial para «ojos».');
  assert.equal(tutorials.tutorialsStatus(2, 5, 'ojos'), '2 tutoriales para «ojos».');
  const html = read(paths.publicDir, 'pages', 'tutorials.html');
  assert.match(html, /<button class="[^"]*" type="button" data-tutorials-clear hidden>Ver todos<\/button>/);
  const ts = read(paths.root, 'client', 'src', 'pages', 'tutorials.ts');
  assert.match(ts, /history\.replaceState\(/);
  assert.ok(!ts.includes('innerHTML'));
});

test('Seguridad: la cabecera pone el buscador de cada página, y ninguno en las demás ni en las de error', () => {
  const header = (route: string, search?: boolean) => renderTemplate(HEADER_MARKER, {}, route, null, search);
  for (const [route, action] of [['/', '/catalogo'], ['/catalogo', '/catalogo'], ['/comunidad', '/comunidad'], ['/tutoriales', '/tutoriales']] as const) {
    assert.equal(count(header(route), `<form class="site-search" role="search" action="${action}" method="get">`), 1, route);
    assert.equal(count(header(route, false), 'site-search'), 0, `${route}: página de error`);
  }
  for (const route of ['', '/premium', '/perfil', '/leer/x/1', '/obra/x', '/constructor', '/__proto__']) assert.equal(count(header(route), 'site-search'), 0, route);
});

test('Seguridad: (CSS) sin buscador, en móvil la cabecera tiene una fila y las anclas cuentan con su altura', () => {
  const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
  const header = withoutComments(read(paths.publicDir, 'styles', 'components', 'site-header.css'));
  const mobile = header.slice(0, header.indexOf('@media'));
  assert.match(mobile, /grid-template-areas:\s*"brand account";/, 'la fila del buscador solo existe si está el buscador');
  assert.match(mobile, /\.site-search \{\s*grid-column: 1 \/ -1;/);
  const base = withoutComments(read(paths.publicDir, 'styles', 'base.css'));
  // :where: la misma especificidad que :root, para que manden los @media de 40, 64 y 80rem que van después.
  const rule = base.indexOf(':root:where(:not(:has(.site-search)))');
  assert.ok(rule !== -1 && rule < base.indexOf('@media'));
  assert.match(base.slice(rule), /^[^{]+\{\s*--scroll-offset: var\(--scroll-offset-single-row\);/);
  assert.match(read(paths.publicDir, 'styles', 'variables.css'), /--scroll-offset-single-row: calc\(var\(--header-height\) \+ var\(--space-4\) \+ env\(safe-area-inset-top\)\)/);
});
