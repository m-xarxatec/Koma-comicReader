import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { paths } from '../../config/paths.js';
import { NEW_CHAPTERS_PAGE_SIZE } from '../../config/limits.js';

// El cliente duplica el tamaño de página de /novedades (sin bundler): debe coincidir con el del servidor.
test('Seguridad: NEW_CHAPTERS_PAGE_SIZE del cliente es igual al de config/limits', async () => {
  const url = pathToFileURL(path.join(paths.root, 'client', 'dist', 'utils', 'new-chapters.js')).href;
  const client = (await import(url)) as { NEW_CHAPTERS_PAGE_SIZE: unknown };
  assert.equal(client.NEW_CHAPTERS_PAGE_SIZE, NEW_CHAPTERS_PAGE_SIZE);
});
