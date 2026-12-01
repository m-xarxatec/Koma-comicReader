import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDemoArgs } from '../../scripts/demo-data.js';

// `npm run demo:ilustradores` = demo:data --solo-ilustradores: solo las 10 cuentas de tools/import_illustrations.py
// (RN-22), sin obras de muestra, lectores, lecturas ni comentarios, para una app limpia.

test('RN-22: demo:data --solo-ilustradores crea solo las cuentas; sin argumentos, todo; otro argumento cancela', () => {
  assert.deepEqual(parseDemoArgs([]), { onlyIllustrators: false });
  assert.deepEqual(parseDemoArgs(['--solo-ilustradores']), { onlyIllustrators: true });
  assert.throws(() => parseDemoArgs(['--otra']), /Argumento no reconocido: --otra/);
});
