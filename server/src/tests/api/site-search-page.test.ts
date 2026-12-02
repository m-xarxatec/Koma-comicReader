import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.js';
import { createUser } from './reading-fixtures.js';

// Buscador de la cabecera según la página (2-dic): obras en / y /catalogo, ilustraciones en /comunidad y tutoriales en
// /tutoriales; en las demás, errores incluidos, no hay buscador.
const srv = startTestServer();

const get = (path: string, cookie?: string) => fetch(`${srv.baseUrl}${path}`, { redirect: 'manual', ...(cookie && { headers: { Cookie: cookie } }) });
const count = (html: string, text: string) => html.split(text).length - 1;

test('Seguridad: (CU-01) / y /catalogo llevan el buscador de obras', async () => {
  for (const path of ['/', '/catalogo', '/catalogo?q=a']) {
    const html = await (await get(path)).text();
    assert.equal(count(html, 'class="site-search"'), 1, path);
    assert.equal(count(html, '<form class="site-search" role="search" action="/catalogo" method="get">'), 1, path);
    assert.equal(count(html, 'placeholder="Buscar cómics, autores, géneros..."'), 1, path);
  }
});

test('RN-22: /comunidad lleva el buscador de ilustraciones y /tutoriales el de tutoriales, sin inyectar q en el HTML', async () => {
  for (const [path, label] of [['/comunidad', 'Buscar ilustraciones…'], ['/tutoriales', 'Buscar tutoriales…']] as const) {
    for (const url of [path, `${path}?q=%22%3E%3Cscript%3Exyz`]) {
      const res = await get(url);
      const html = await res.text();
      assert.equal(res.status, 200, url);
      assert.equal(count(html, 'class="site-search"'), 1, url);
      assert.equal(count(html, `<form class="site-search" role="search" action="${path}" method="get">`), 1, url);
      const input = /<input class="site-search__input"[^>]*>/.exec(html)?.[0] ?? '';
      assert.ok(input.includes(' name="q"'), url);
      assert.ok(input.includes(`placeholder="${label}"`), url);
      assert.ok(!input.includes('value='), url);
      const id = / id="([^"]+)"/.exec(input)?.[1];
      assert.equal(count(html, `<label class="visually-hidden" for="${id}">${label}</label>`), 1, url);
      assert.ok(!html.includes('xyz'), url);
    }
  }
});

test('Seguridad: ninguna otra página lleva el buscador', async () => {
  const cookie = (await createUser('reader')).cookie;
  for (const path of ['/premium', '/entrar', '/registro', '/novedades', '/generos']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.equal(count(await res.text(), 'site-search'), 0, path);
  }
  for (const path of ['/perfil', '/crear']) {
    const res = await get(path, cookie);
    assert.equal(res.status, 200, path);
    assert.equal(count(await res.text(), 'site-search'), 0, path);
  }
});

test('Seguridad: las páginas de error no llevan el buscador (404 y 403), tampoco en la ruta de una página que sí', async () => {
  const cookie = (await createUser('reader')).cookie;
  for (const [path, status] of [['/no-existe', 404], ['/comunidad/no-existe', 404], ['/obra/no-existe-nunca', 404], ['/admin', 403]] as const) {
    const res = await get(path, cookie);
    assert.equal(res.status, status, path);
    assert.equal(count(await res.text(), 'site-search'), 0, path);
  }
  // Un POST a una ruta con buscador acaba en su página de error (Origin ausente o ruta sin POST).
  for (const path of ['/comunidad', '/tutoriales', '/catalogo', '/']) {
    const res = await fetch(`${srv.baseUrl}${path}`, { method: 'POST', headers: { Origin: srv.origin } });
    assert.ok(res.status >= 400, path);
    assert.equal(count(await res.text(), 'site-search'), 0, path);
  }
});
