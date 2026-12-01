import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pool } from '../../db/pool.js';
import { createLocalStorage } from '../../integrations/storage/local.js';
import { importContent } from '../../scripts/import-content.js';
import { deriveKey } from '../../utils/signing.js';

// Fichas de autor (1-dic) al importar content/ (RN-18): cada obra importada asegura la ficha de su crédito en su
// transacción, sin auditoría propia; «KOMA Original» y «KOMA Originals» nacen como editorial.

const RUN = randomBytes(3).toString('hex');
const TAG = `t${RUN}-autores`;

let workDir = '';
before(async () => {
  workDir = await mkdtemp(path.join(tmpdir(), 'koma-autores-'));
});
after(async () => {
  await rm(workDir, { recursive: true, force: true });
  await pool.end();
});

const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
const png = (width: number, height: number) =>
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), ...ascii('IHDR'), ...be32(width), ...be32(height), 8, 6, 0, 0, 0]);

// content/ con una obra por crédito (slug → crédito).
async function run(comics: Record<string, string>) {
  const base = await mkdtemp(path.join(workDir, 'caso-'));
  const contentDir = path.join(base, 'content');
  await mkdir(contentDir);
  await writeFile(path.join(contentDir, 'tags.json'), JSON.stringify([{ slug: TAG, name: 'Género de autores', type: 'genre' }]));
  for (const [slug, credit] of Object.entries(comics)) {
    await mkdir(path.join(contentDir, slug, '001'), { recursive: true });
    await writeFile(
      path.join(contentDir, slug, 'comic.json'),
      JSON.stringify({ title: 'Obra', synopsis: 'Sinopsis.', authorCredit: credit, license: 'CC BY 4.0', licenseUrl: null, isAdult: false, contentWarning: null, tags: [TAG] }),
    );
    await writeFile(path.join(contentDir, slug, '001', '001.png'), png(800, 1200));
  }
  const storage = createLocalStorage({ dir: path.join(base, 'storage'), ttlSeconds: 60, signingKey: deriveKey('k'.repeat(48), 'files') });
  const requestId = randomUUID();
  const summary = await importContent({ contentDir, storage, requestId });
  return { summary, requestId };
}

const authorOf = async (credit: string) =>
  (await pool.query<{ slug: string; kind: string; credit_name: string }>('SELECT slug, kind, credit_name FROM authors WHERE credit_key = author_credit_key($1)', [credit])).rows;

test('RN-18: importar una obra asegura la ficha de su crédito (una por crédito normalizado) sin auditoría propia', async () => {
  const credit = `Importada Autora ${RUN}`;
  const { summary, requestId } = await run({ [`i${RUN}-uno`]: credit, [`i${RUN}-dos`]: `importada  AUTORA ${RUN}` });
  assert.equal(summary.comicsCreated, 2);
  const rows = await authorOf(credit);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.slug, `importada-autora-${RUN}`);
  assert.equal(rows[0]!.kind, 'person');
  const { rows: audit } = await pool.query<{ action: string }>('SELECT action FROM audit_log WHERE request_id = $1', [requestId]);
  assert.ok(audit.every((row) => row.action === 'content.import'));
});

test('RN-07: los créditos «KOMA Original» y «KOMA Originals» se importan como editorial', async () => {
  await run({ [`i${RUN}-koma`]: 'KOMA Original', [`i${RUN}-komas`]: 'KOMA Originals' });
  for (const credit of ['KOMA Original', 'KOMA Originals']) {
    const rows = await authorOf(credit);
    assert.equal(rows.length, 1, credit);
    assert.equal(rows[0]!.kind, 'publisher', credit);
  }
});
