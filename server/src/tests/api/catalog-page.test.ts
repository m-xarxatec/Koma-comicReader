import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.js';

// Página /catalogo (1-dic): pública, marcada como «Explorar», y los enlaces antiguos de la portada (/?q=, /?tags=, /?page=)
// llevan a ella con su query.
const srv = startTestServer();
const count = (html: string, text: string) => html.split(text).length - 1;
const get = (path: string) => fetch(`${srv.baseUrl}${path}`, { redirect: 'manual' });

test('Seguridad: (CU-01) /catalogo es pública: 200, su título, un solo h1, sin marcadores y «Explorar» como página activa', async () => {
  for (const path of ['/catalogo', '/catalogo?q=a&tags=drama&page=9']) {
    const res = await get(path);
    const html = await res.text();
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type') ?? '', /^text\/html/);
    assert.ok(html.includes('<title>Catálogo · Koma</title>'), path);
    assert.equal(count(html, '<h1'), 1, path);
    assert.equal(count(html, '{{') + count(html, '<!-- @'), 0, path);
    assert.ok(html.includes(`<meta name="request-id" content="${res.headers.get('x-request-id')}">`), path);
    assert.equal(count(html, 'href="/catalogo" aria-current="page"'), 2, `${path}: cabecera y navegación móvil`);
    assert.equal(count(html, 'href="/" aria-current="page"'), 0, path);
  }
});

test('Seguridad: (CU-01) /catalogo/ redirige con 301 a la ruta sin barra, con su query', async () => {
  const res = await get('/catalogo/?q=a');
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), '/catalogo?q=a');
});

test('Seguridad: (CU-01) / con q, tags o page redirige con 302 relativo a /catalogo y conserva la query', async () => {
  for (const query of ['?q=a', '?q=', '?tags=drama', '?tags=drama&tags=comedia', '?tags=a,b&page=2', '?page=3', '?utm=x&q=%C3%B1%26b', '?q=//evil.com']) {
    const res = await get(`/${query}`);
    assert.equal(res.status, 302, query);
    assert.equal(res.headers.get('location'), `/catalogo${query}`, query);
  }
});

test('Seguridad: (CU-01) / sin q, tags ni page es la portada, también con otros parámetros', async () => {
  for (const path of ['/', '/?', '/?utm_source=x', '/?query=a', '/?Q=a']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.ok((await res.text()).includes('<title>Koma</title>'), path);
  }
});

test('Seguridad: (CU-01) el buscador de la cabecera envía a /catalogo y ninguna página servida enlaza al catálogo de la portada', async () => {
  for (const [path, searches] of [['/', 1], ['/catalogo', 1], ['/premium', 0], ['/no-existe', 0]] as const) {
    const html = await (await get(path)).text();
    assert.equal(count(html, '<form class="site-search" role="search" action="/catalogo" method="get">'), searches, path);
    assert.equal(count(html, 'site-search"'), searches, path);
    assert.equal(count(html, '#catalogo'), 0, path);
  }
});
