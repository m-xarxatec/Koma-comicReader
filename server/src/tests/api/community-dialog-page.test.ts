import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.js';

// /comunidad tras la revisión del bloque 6 (17-nov): la retirada se confirma con el diálogo común del componente
// (D2) y, al volver a pintar «Mis ilustraciones», el foco va a su título. Desde el 1-dic, «Mis ilustraciones» y su
// confirmación están en /perfil (components/own-illustrations.ts).
const srv = startTestServer();
const count = (html: string, text: string) => html.split(text).length - 1;

async function profileHtml(): Promise<string> {
  const { pool } = await import('../../db/pool.js');
  const { signSession } = await import('../../modules/auth/auth.service.js');
  const { rows } = await pool.query<{ id: number; token_version: number }>(
    `INSERT INTO users (email, password_hash, display_name) VALUES ($1, 'sin-uso', 'Lectora') RETURNING id, token_version`,
    [`retirar-${crypto.randomUUID()}@paginas.test`],
  );
  const user = rows[0]!;
  const cookie = `koma_session=${signSession({ id: user.id, tokenVersion: user.token_version })}`;
  return (await fetch(`${srv.baseUrl}/perfil`, { headers: { cookie } })).text();
}

test('Seguridad: /perfil confirma la retirada con el diálogo común (#confirm-dialog), sin el propio; /comunidad ya no lo lleva', async () => {
  const html = await profileHtml();
  assert.equal(count(html, '<dialog'), 1, 'confirmación');
  assert.match(html, /<dialog class="confirm-dialog" id="confirm-dialog" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-text">/);
  assert.equal(count(html, 'data-confirm-dialog-confirm'), 1);
  assert.equal(count(html, 'data-confirm-dialog-cancel'), 1);
  assert.equal(count(html, 'withdraw-dialog'), 0, 'sin el diálogo propio');
  assert.equal(count(html, 'community-dialog'), 0, 'sin sus clases');
  assert.ok(html.includes('<link rel="stylesheet" href="/styles/components/confirm-dialog.css">'), 'estilos del diálogo común');
  const community = await (await fetch(`${srv.baseUrl}/comunidad`)).text();
  assert.equal(count(community, 'id="confirm-dialog"'), 0, '/comunidad ya no retira');
});

test('Seguridad: el título de «Mis ilustraciones» puede recibir el foco al retirar o cambiar de página', async () => {
  const html = await profileHtml();
  assert.ok(html.includes('<h2 class="profile-card__title" id="mine-title" tabindex="-1">Mis ilustraciones</h2>'));
});
