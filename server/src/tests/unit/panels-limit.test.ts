import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import * as limits from '../../config/limits.js';
import { paths } from '../../config/paths.js';
import * as reading from '../../modules/reading/reading.schema.js';

// Máximo de imágenes por capítulo (RN-10; 150 desde el 1-dic).

test('RN-10: un capítulo admite como mucho 150 imágenes, igual en el servidor, el cliente y tools/import_comics.py', async () => {
  const client = (await import(pathToFileURL(path.join(paths.clientDistDir, 'utils', 'validate.js')).href)) as { MAX_PANELS_PER_CHAPTER: number };
  const python = readFileSync(path.join(paths.root, 'tools', 'import_comics.py'), 'utf8');
  assert.equal(limits.MAX_PANELS_PER_CHAPTER, 150);
  assert.equal(client.MAX_PANELS_PER_CHAPTER, 150);
  assert.match(python, /^MAX_PANELS_PER_CHAPTER = 150$/m);
});

test('RN-21: el progreso acepta la viñeta 150 y rechaza la 151', () => {
  assert.equal(reading.progressBody.safeParse({ panel: 150 }).success, true);
  assert.equal(reading.progressBody.safeParse({ panel: 151 }).success, false);
});
