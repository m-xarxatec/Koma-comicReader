import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.js';
import { createComic, createUser, RUN } from './reading-fixtures.js';

// Parte visible de las fichas de autor (1-dic): /autores/:slug, la tarjeta de /perfil, la sección de /admin y sus recursos.
const srv = startTestServer();
const get = (path: string, cookie?: string) => fetch(`${srv.baseUrl}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const count = (html: string, text: string) => html.split(text).length - 1;

test('RN-07: /autores/:slug llega completa: nombre en <title>, migas y h1, secciones ocultas y sin marcadores', async () => {
  const author = await createUser('author');
  await createComic({ name: 'ficha', authorId: author.id });
  const { pool } = await import('../../db/pool.js');
  const name = `<i>Autora</i> ${RUN}`;
  await pool.query('UPDATE users SET display_name = $1 WHERE id = $2', [name, author.id]);
  const { ensureAccountAuthor } = await import('../../modules/authors/authors.repository.js');
  await ensureAccountAuthor(pool, author.id);
  const { rows } = await pool.query<{ slug: string }>('SELECT slug FROM authors WHERE user_id = $1', [author.id]);
  const res = await get(`/autores/${rows[0]!.slug}`);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.ok(!html.includes('{{') && !html.includes('<!-- @'));
  assert.equal(count(html, `&lt;i&gt;Autora&lt;/i&gt; ${RUN}`), 3, 'título, migas y h1');
  assert.ok(!html.includes('<i>Autora'));
  assert.equal(count(html, '<h1'), 1);
  assert.equal(count(html, 'aria-current="page"'), 1, 'solo las migas');
  for (const id of ['obras', 'ilustraciones']) assert.match(html, new RegExp(`id="${id}"[^>]* hidden>`));
  assert.equal([...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>/g)].length, 0);
  for (const [, href] of html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)) assert.equal((await get(href!)).status, 200, href);
});

test('Seguridad: los módulos de las fichas se sirven en /js', async () => {
  for (const module of ['pages/author-profile', 'components/author-link', 'components/illustration-board', 'components/illustration-detail', 'components/own-author', 'components/author-edit-form', 'services/authors', 'utils/authors']) {
    assert.equal((await get(`/js/${module}.js`)).status, 200, module);
  }
});

test('RN-07: /perfil lleva «Mi ficha de autor» oculta hasta que la carga profile.ts', async () => {
  const html = await (await get('/perfil', (await createUser('reader')).cookie)).text();
  assert.match(html, /<section class="profile-card[^"]*" id="mi-ficha" aria-labelledby="own-author-title" hidden>/);
  assert.match(html, /<button [^>]*type="submit" disabled data-needs-js>Guardar ficha<\/button>/);
});

test('RN-07: /admin lleva la sección «Autores» y su enlace', async () => {
  const html = await (await get('/admin', (await createUser('admin')).cookie)).text();
  assert.equal(count(html, '<section id="autores"'), 1);
  assert.equal(count(html, 'href="#autores"'), 1);
});
