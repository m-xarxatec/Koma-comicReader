import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.js';
import { createComic, createUser } from './reading-fixtures.js';

// Parte visible de los corazones y favoritos (1-dic): las páginas que los llevan y sus recursos.
const srv = startTestServer();
const get = (path: string, cookie?: string) => fetch(`${srv.baseUrl}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const count = (html: string, text: string) => html.split(text).length - 1;

async function assertStyles(html: string, sheets: string[]): Promise<void> {
  for (const sheet of sheets) {
    const href = `/styles/components/${sheet}`;
    assert.equal(count(html, `<link rel="stylesheet" href="${href}">`), 1, sheet);
    assert.equal((await get(href)).status, 200, sheet);
  }
}

test('RN-06: /perfil lleva «Favoritos» oculto y con sus tres pestañas, para el lector y para el admin', async () => {
  for (const kind of ['reader', 'admin'] as const) {
    const html = await (await get('/perfil', (await createUser(kind)).cookie)).text();
    assert.match(html, /<section class="profile-card profile-card--wide favorites" id="favoritos" [^>]*hidden>/, kind);
    assert.equal(count(html, 'role="tab"'), 3, kind);
    assert.equal(count(html, 'role="tabpanel"'), 3, kind);
    assert.equal(count(html, '<dialog'), 1, kind);
    assert.ok(!html.includes('{{') && !html.includes('<!-- @'), kind);
    await assertStyles(html, ['favorites.css', 'favorite-button.css', 'floating-notice.css', 'comic-card.css', 'illustration-board.css', 'catalog-more.css']);
  }
});

test('RN-06: sin sesión, /perfil#favoritos pide entrar (los favoritos son solo de quien los da)', async () => {
  const res = await get('/perfil');
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location') ?? '', /^\/entrar\?next=/);
});

test('RN-06: la ficha de obra, /comunidad y la ficha de autor sirven los estilos del corazón y de su aviso', async () => {
  const author = await createUser('author');
  const comic = await createComic({ name: 'corazon', authorId: author.id });
  const { withTransaction } = await import('../../db/pool.js');
  const { ensureAccountAuthor } = await import('../../modules/authors/authors.repository.js');
  const slug = await withTransaction((client) => ensureAccountAuthor(client, author.id));
  for (const path of [`/obra/${comic.slug}`, '/comunidad', `/autores/${slug}`]) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    await assertStyles(await res.text(), ['favorite-button.css', 'floating-notice.css']);
  }
});

test('Seguridad: los módulos del corazón y de los favoritos se sirven en /js, y el icono está en el sprite', async () => {
  for (const module of ['components/favorite-button', 'components/favorites', 'components/gallery', 'components/icon', 'services/favorites', 'utils/favorites']) {
    assert.equal((await get(`/js/${module}.js`)).status, 200, module);
  }
  assert.ok((await (await get('/icons/sprite.svg')).text()).includes('id="icon-heart"'));
});
