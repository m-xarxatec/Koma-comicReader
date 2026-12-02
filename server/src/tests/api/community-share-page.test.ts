import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.js';

// Encargo del 1-dic (RN-22): /comunidad con el botón principal arriba y el formulario en un <dialog>; «Mis
// ilustraciones» en /perfil (D7), oculta hasta que profile.ts la carga, que no lo hace para el admin.
const srv = startTestServer();
const get = (path: string, cookie?: string) => fetch(`${srv.baseUrl}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const count = (html: string, text: string) => html.split(text).length - 1;

async function sessionOf(role: 'user' | 'admin'): Promise<string> {
  const { pool } = await import('../../db/pool.js');
  const { signSession } = await import('../../modules/auth/auth.service.js');
  const { rows } = await pool.query<{ id: number; token_version: number }>(
    `INSERT INTO users (email, password_hash, display_name, role) VALUES ($1, 'sin-uso', 'Ilustradora', $2) RETURNING id, token_version`,
    [`compartir-${crypto.randomUUID()}@paginas.test`, role],
  );
  const user = rows[0]!;
  return `koma_session=${signSession({ id: user.id, tokenVersion: user.token_version })}`;
}

test('RN-22: /comunidad sin JS ofrece «Entra para compartir»; compartir y el panel del admin llegan ocultos, y el formulario va en su diálogo', async () => {
  const html = await (await get('/comunidad')).text();
  assert.equal(count(html, '>Entra para compartir</a>'), 1);
  assert.match(html, /<button [^>]*data-share-open hidden>/);
  assert.match(html, /<a [^>]*href="\/admin" data-share-admin hidden>/);
  assert.equal(count(html, 'Ver tablero'), 0);
  assert.equal(count(html, 'id="mis-ilustraciones"'), 0, '«Mis ilustraciones» está en /perfil');
  assert.equal(count(html, 'id="compartir"'), 0);
  assert.match(html, /<dialog class="share-dialog" id="share-dialog"[^>]*>\s*<form [^>]*method="post"/);
  assert.ok(html.includes('<link rel="stylesheet" href="/styles/components/share-dialog.css">'));
  assert.ok(!html.includes('confirm-dialog'), 'sin el diálogo de retirada');
});

test('RN-22: /perfil de un lector lleva «Mis ilustraciones» oculta (sin JS no se ve) y el diálogo común de confirmación', async () => {
  const html = await (await get('/perfil', await sessionOf('user'))).text();
  assert.match(html, /<section class="profile-card profile-card--wide own-illustrations" id="mis-ilustraciones" aria-labelledby="mine-title" hidden data-own-illustrations>/);
  assert.ok(html.includes('<h2 class="profile-card__title" id="mine-title" tabindex="-1">Mis ilustraciones</h2>'));
  assert.equal(count(html, '<dialog class="confirm-dialog" id="confirm-dialog"'), 1);
  assert.equal(count(html, 'data-confirm-dialog-confirm'), 1);
});

test('RN-22: /perfil del admin marca data-plan="admin", con el que profile.ts no muestra «Mis ilustraciones»', async () => {
  const html = await (await get('/perfil', await sessionOf('admin'))).text();
  assert.ok(html.includes('data-plan="admin"'));
  assert.match(html, /id="mis-ilustraciones" [^>]*hidden/);
});

test('Seguridad: el componente, sus estilos y los del diálogo se sirven; /perfil sin sesión redirige al login', async () => {
  for (const asset of ['/js/components/own-illustrations.js', '/styles/components/own-illustrations.css', '/styles/components/share-dialog.css']) {
    assert.equal((await get(asset)).status, 200, asset);
  }
  const res = await get('/perfil');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/entrar?next=%2Fperfil');
});
