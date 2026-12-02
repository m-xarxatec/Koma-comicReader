import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REQUEST_SPECS, sampleLabels } from '../../scripts/demo-bulk-plan.js';
import { flatImagePng } from '../../scripts/demo-png.js';

test('Seguridad: demo:masivo dibuja las muestras de todas las solicitudes solo con letras que demo-png sabe pintar', () => {
  for (const [i, spec] of REQUEST_SPECS.entries()) {
    for (let page = 1; page <= spec.samples; page++) {
      const lines = sampleLabels(i, page);
      assert.ok(lines.length > 0);
      assert.doesNotThrow(() => flatImagePng(80, 120, [0, 0, 0], [255, 255, 255], lines), `solicitud ${i + 1}, página ${page}`);
    }
  }
});
