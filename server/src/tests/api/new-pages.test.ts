import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.js';

// Páginas /novedades y /generos (1-dic): públicas, sin página activa en la cabecera (no cambia).
const srv = startTestServer();
const count = (html: string, text: string) => html.split(text).length - 1;
const get = (path: string) => fetch(`${srv.baseUrl}${path}`, { redirect: 'manual' });

const PAGES = [
  { path: '/novedades', title: 'Nuevos capítulos · Koma', script: '/js/pages/new-chapters.js' },
  { path: '/generos', title: 'Géneros · Koma', script: '/js/pages/genres.js' },
];

test('Seguridad: (1-dic) /novedades y /generos son públicas: 200, su título, un solo h1, sin marcadores y con su requestId', async () => {
  for (const page of PAGES) {
    const res = await get(page.path);
    const html = await res.text();
    assert.equal(res.status, 200, page.path);
    assert.match(res.headers.get('content-type') ?? '', /^text\/html/);
    assert.equal(res.headers.get('cache-control'), 'no-store', page.path);
    assert.ok(html.includes(`<title>${page.title}</title>`), page.path);
    assert.ok(html.includes(`<script type="module" src="${page.script}"></script>`), page.path);
    assert.equal(count(html, '<h1'), 1, page.path);
    assert.equal(count(html, '{{') + count(html, '<!-- @'), 0, page.path);
    assert.ok(html.includes(`<meta name="request-id" content="${res.headers.get('x-request-id')}">`), page.path);
    assert.equal(count(html, 'aria-current="page"'), 1, `${page.path}: solo la miga actual; la cabecera no marca nada`);
  }
});

test('Seguridad: /novedades/ y /generos/ redirigen con 301 a la ruta sin barra, con su query, y el destino responde 200', async () => {
  for (const page of PAGES) {
    const res = await get(`${page.path}/?x=1`);
    assert.equal(res.status, 301, page.path);
    assert.equal(res.headers.get('location'), `${page.path}?x=1`, page.path);
    const target = await get(res.headers.get('location') ?? '');
    assert.equal(target.status, 200, `${page.path}: el destino`);
  }
});
