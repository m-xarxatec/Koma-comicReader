import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, startTestServer } from './helpers.js';
import { createComic, createUser, RUN, type TestUser } from './reading-fixtures.js';

// Limitador de los corazones (RN-13): 60 / min por usuario, compartido por las seis rutas y después de validar.
process.env['STORAGE_DRIVER'] = 'local';

const srv = startTestServer();
const FAVORITES_PER_MINUTE = 60;

const send = (method: string, path: string, user: TestUser) => api(srv, method, `/api/${path}/favorite`, { cookie: user.cookie });

test('RN-13: el corazón 61 en un minuto da 429 con retryAt, sumando las seis rutas; un 404 de la validación no cuenta y otro usuario no está limitado', async () => {
  const reader = await createUser('reader');
  const comic = await createComic({ name: 'limite' });
  const path = `comics/${comic.slug}`;
  for (let i = 0; i < 5; i++) {
    for (const bad of ['comics/No_Válido', 'illustrations/abc', 'authors/No_Válido']) assert.equal((await send('PUT', bad, reader)).status, 404);
  }
  // Todo intento validado cuenta, también un 404 del servicio.
  const routes = [path, 'illustrations/2147483647', `authors/no-existe-${RUN}`];
  for (let i = 0; i < FAVORITES_PER_MINUTE; i++) {
    const target = routes[i % 3]!;
    const res = await send(i % 2 ? 'DELETE' : 'PUT', target, reader);
    assert.equal(res.status, target === path ? 200 : 404, `intento ${i + 1}`);
  }
  for (const target of routes) {
    for (const method of ['PUT', 'DELETE']) {
      const res = await send(method, target, reader);
      assert.equal(res.status, 429, `${method} ${target}`);
      const body = (await res.json()) as { code: string; retryAt: string };
      assert.equal(body.code, 'RATE_LIMITED');
      assert.ok(Number(res.headers.get('retry-after')) > 0, 'Retry-After');
      assert.ok(Date.parse(body.retryAt) > Date.now(), 'retryAt en el futuro');
    }
  }
  // Consultar no cuenta ni se limita; otra cuenta sigue.
  assert.equal((await api(srv, 'GET', `/api/${path}/favorite`, { cookie: reader.cookie })).status, 200);
  assert.equal((await send('PUT', path, await createUser('reader'))).status, 200);
});
