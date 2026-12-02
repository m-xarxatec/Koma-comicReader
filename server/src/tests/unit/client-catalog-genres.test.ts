import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { paths } from '../../config/paths.js';

// Géneros plegados en /catalogo (pulido, 2-dic): función pura de client/dist/utils/catalog.js.

interface Tag { slug: string }
interface ClientCatalog {
  CATALOG_GENRES_FOLDED: number;
  foldGenres: <T extends Tag>(genres: readonly T[], checked: readonly string[], limit: number) => { visible: T[]; hidden: T[] };
}

const catalog = await import(pathToFileURL(path.join(paths.clientDistDir, 'utils', 'catalog.js')).href) as ClientCatalog;
const g = (...slugs: string[]): Tag[] => slugs.map((slug) => ({ slug }));
const slugs = (list: Tag[]) => list.map((t) => t.slug);

test('CU-01: plegados se ven 4 géneros en el orden de la API', () => {
  assert.equal(catalog.CATALOG_GENRES_FOLDED, 4);
  const r = catalog.foldGenres(g('a', 'b', 'c', 'd', 'e', 'f'), [], 4);
  assert.deepEqual(slugs(r.visible), ['a', 'b', 'c', 'd']);
  assert.deepEqual(slugs(r.hidden), ['e', 'f']);
});

test('CU-01: los marcados van primero entre los visibles', () => {
  const r = catalog.foldGenres(g('a', 'b', 'c', 'd', 'e', 'f'), ['f', 'x'], 4);
  assert.deepEqual(slugs(r.visible), ['f', 'a', 'b', 'c']);
  assert.deepEqual(slugs(r.hidden), ['d', 'e']);
});

test('CU-01: con más marcados que el límite se ven todos los marcados', () => {
  const r = catalog.foldGenres(g('a', 'b', 'c', 'd', 'e', 'f'), ['b', 'c', 'd', 'e', 'f'], 4);
  assert.deepEqual(slugs(r.visible), ['b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(slugs(r.hidden), ['a']);
});

test('CU-01: con 4 o menos géneros no hay ocultos', () => {
  assert.deepEqual(slugs(catalog.foldGenres(g('a', 'b', 'c', 'd'), [], 4).hidden), []);
});
