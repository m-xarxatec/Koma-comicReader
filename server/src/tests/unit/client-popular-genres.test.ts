import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { paths } from '../../config/paths.js';

// «Géneros populares» de la portada (1-dic): los pinta home.ts desde GET /api/tags/popular; el filtro está en /catalogo.

const html = readFileSync(path.join(paths.publicDir, 'pages', 'home.html'), 'utf8');
const source = readFileSync(path.join(paths.publicDir, '..', 'src', 'pages', 'home.ts'), 'utf8');

test('RN-19: la portada titula «Géneros populares» y la sección empieza oculta', () => {
  assert.match(html, /<section class="content-section" id="generos" aria-labelledby="generos-title" hidden>/);
  assert.match(html, /<h2 class="section-heading__title" id="generos-title">Géneros populares<\/h2>/);
  assert.ok(!html.includes('Explorar por género'));
});

test('RN-19: home.ts pide los géneros populares una sola vez, aparte de las demás secciones', () => {
  assert.equal(source.split("'/api/tags/popular'").length - 1, 1);
  assert.equal(source.split('loadPopularGenres()').length - 1, 2, 'la función y una sola llamada');
  assert.match(source, /^void loadPopularGenres\(\);$/m);
  assert.ok(!source.includes('innerHTML'));
});
