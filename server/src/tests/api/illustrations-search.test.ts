import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newImageKey } from '../../utils/image.js';
import { api, startTestServer } from './helpers.js';
import { createUser, RUN } from './reading-fixtures.js';

// Búsqueda del tablero (2-dic; RN-22, RN-06): `q` en GET /api/illustrations. El tablero es global y otros archivos
// publican a la vez: cada test busca textos con una palabra propia de esta ejecución.
const srv = startTestServer();

interface Board {
  illustrations: { id: number; title: string }[];
  tags: { tag: string; count: number }[];
  page: number;
  total: number;
}

let words = 0;
const ownWord = () => `zq${RUN}${++words}x`;

interface Seed {
  title?: string;
  description?: string;
  tags?: string[];
  status?: 'pending' | 'approved' | 'rejected';
  withdrawn?: boolean;
}
async function seed(userId: number, spec: Seed = {}): Promise<number> {
  const { pool } = await import('../../db/pool.js');
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO illustrations (user_id, title, description, image_key, width, height, status, rejection_reason, published_at, deleted_at)
     VALUES ($1, $2, $3, $4, 600, 900, $5::text, CASE WHEN $5::text = 'rejected' THEN 'Motivo' END,
             CASE WHEN $5::text = 'approved' THEN now() END, CASE WHEN $6::boolean THEN now() END)
     RETURNING id`,
    [userId, spec.title ?? 'Sembrada', spec.description ?? null, newImageKey('webp'), spec.status ?? 'approved', spec.withdrawn ?? false],
  );
  const id = rows[0]!.id;
  for (const tag of spec.tags ?? []) await pool.query('INSERT INTO illustration_tags (illustration_id, tag) VALUES ($1, $2)', [id, tag]);
  return id;
}

const get = (params: Record<string, string>) => api(srv, 'GET', `/api/illustrations?${new URLSearchParams(params)}`);
async function board(params: Record<string, string>): Promise<Board> {
  const res = await get(params);
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()) as Board;
}
const ids = (result: Board) => result.illustrations.map(({ id }) => id).sort((a, b) => a - b);

test('RN-22: q busca sin mayúsculas en el título, la descripción, el nombre visible del autor y las etiquetas', async () => {
  const { pool } = await import('../../db/pool.js');
  const reader = await createUser('reader');
  const named = await createUser('reader');
  const word = ownWord();
  await pool.query('UPDATE users SET display_name = $2 WHERE id = $1', [named.id, `Ana ${word}`]);
  const byTitle = await seed(reader.id, { title: `Un ${word.toUpperCase()} rojo` });
  const byDescription = await seed(reader.id, { description: `Línea\ncon ${word}` });
  const byAuthor = await seed(named.id);
  const byTag = await seed(reader.id, { tags: [`a-${word}`] });
  await seed(reader.id, { title: 'Otra cosa' });
  const result = await board({ q: `  ${word.toUpperCase()} ` });
  assert.deepEqual(ids(result), [byTitle, byDescription, byAuthor, byTag]);
  assert.equal(result.total, 4);
});

test('RN-22: q encuentra las etiquetas escritas con acentos, mayúsculas y espacios (la regla del slug)', async () => {
  const reader = await createUser('reader');
  const word = ownWord();
  const id = await seed(reader.id, { tags: [`acuarela-${word}-accion`] });
  for (const q of [`Acuarela ${word} Acción`, `#acuarela-${word}`, `ACUÁRELA ${word}`, `${word}-accion`]) {
    assert.deepEqual(ids(await board({ q })), [id], q);
  }
  assert.deepEqual(ids(await board({ q: `acuarela ${word} otra` })), []);
});

test('Seguridad: en q, %, _ y \\ se buscan tal cual (no son comodines)', async () => {
  const reader = await createUser('reader');
  const word = ownWord();
  const percent = await seed(reader.id, { title: `${word} 50% de tinta` });
  const under = await seed(reader.id, { title: `${word} a_b` });
  const slash = await seed(reader.id, { title: `${word} c\\d` });
  await seed(reader.id, { title: `${word} 50 de aXb c/d` });
  assert.deepEqual(ids(await board({ q: `${word} 50%` })), [percent]);
  assert.deepEqual(ids(await board({ q: `${word} a_b` })), [under]);
  assert.deepEqual(ids(await board({ q: `${word} c\\d` })), [slash]);
  assert.deepEqual(ids(await board({ q: `${word}%tinta` })), []);
});

test('Seguridad: q solo con signos no equivale a buscar cualquier etiqueta, y una inyección SQL es solo un texto', async () => {
  const reader = await createUser('reader');
  const word = ownWord();
  const id = await seed(reader.id, { tags: [word] });
  const marked = await seed(reader.id, { title: `${word} ☂☂` });
  assert.deepEqual(ids(await board({ q: '☂☂', tag: word })), [], 'sin slug no coincide con las etiquetas');
  assert.ok(ids(await board({ q: '☂☂' })).includes(marked));
  for (const q of [`${word}' OR '1'='1`, `'; DROP TABLE illustrations; --`, `${word}') UNION SELECT 1 --`]) {
    assert.deepEqual(ids(await board({ q, tag: word })), [], q);
  }
  assert.deepEqual(ids(await board({ q: word })), [id, marked]);
});

test('RN-22: q se combina con tag y page: el total y las páginas respetan el filtro; las etiquetas más usadas no cambian', async () => {
  const reader = await createUser('reader');
  const word = ownWord();
  const tag = `t-${word}`;
  for (let i = 0; i < 25; i++) await seed(reader.id, { title: `Gato ${word}`, tags: [tag] });
  await seed(reader.id, { title: `Gato ${word}` });
  await seed(reader.id, { title: 'Perro', tags: [tag] });
  const first = await board({ q: `gato ${word}`, tag });
  assert.equal(first.total, 25);
  assert.equal(first.illustrations.length, 24);
  const second = await board({ q: `gato ${word}`, tag, page: '2' });
  assert.equal(second.total, 25);
  assert.equal(second.page, 2);
  assert.equal(second.illustrations.length, 1);
  assert.equal((await board({ q: `gato ${word}` })).total, 26);
  const none = await board({ q: `${word} inexistente` });
  assert.equal(none.total, 0);
  assert.ok(none.tags.length > 0, 'las etiquetas más usadas no dependen de la búsqueda');
});

test('RN-06: q solo encuentra ilustraciones públicas: ni pendientes, ni rechazadas, ni retiradas', async () => {
  const reader = await createUser('reader');
  const word = ownWord();
  const visible = await seed(reader.id, { title: word });
  await seed(reader.id, { title: word, status: 'pending', tags: [word] });
  await seed(reader.id, { title: word, status: 'rejected', description: word });
  await seed(reader.id, { title: word, withdrawn: true, tags: [word] });
  const result = await board({ q: word });
  assert.deepEqual(ids(result), [visible]);
  assert.equal(result.total, 1);
});

test('RN-22: q vacío no filtra y admite 100 puntos de código; más largo, repetido o con caracteres de control, 400', async () => {
  const reader = await createUser('reader');
  const tag = `v-${ownWord()}`;
  await seed(reader.id, { title: 'Una', tags: [tag] });
  await seed(reader.id, { title: 'Otra', tags: [tag] });
  for (const q of ['', '   ']) assert.equal((await board({ q, tag })).total, 2);
  assert.equal((await get({ q: '😀'.repeat(100) })).status, 200);
  for (const query of [`q=${'a'.repeat(101)}`, 'q=uno&q=dos', 'q=%00', 'q=a%00b', 'q=a%07b']) {
    const res = await api(srv, 'GET', `/api/illustrations?${query}`);
    assert.equal(res.status, 400, query.slice(0, 20));
    const body = (await res.json()) as { code: string; fields?: Record<string, string> };
    assert.equal(body.code, 'VALIDATION_ERROR');
    assert.ok(body.fields?.['q'], query.slice(0, 20));
  }
});
