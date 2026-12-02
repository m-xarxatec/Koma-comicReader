import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { paths } from '../../config/paths.js';
import { REPORT_DETAILS_MAX } from '../../config/limits.js';
import { REPORT_REASONS, REPORT_TARGET_TYPES, reportBody } from '../../modules/reports/reports.schema.js';

// Reportes de contenido (2-dic): el cliente (client/src/utils/reports.ts) duplica motivos, tipos y límite del servidor.
interface ClientReports {
  REPORT_DETAILS_MAX: number;
  REPORT_REASONS: Record<string, string>;
  REPORT_TARGET_LABELS: Record<string, string>;
  detailsProblem: (value: string) => string | null;
}
const client = (await import(pathToFileURL(path.join(paths.clientDistDir, 'utils/reports.js')).href)) as ClientReports;

test('Seguridad: el diálogo de reporte usa los mismos motivos, tipos y límite que el servidor', () => {
  assert.equal(client.REPORT_DETAILS_MAX, REPORT_DETAILS_MAX);
  assert.deepEqual(Object.keys(client.REPORT_REASONS), [...REPORT_REASONS]);
  assert.deepEqual(Object.keys(client.REPORT_TARGET_LABELS), [...REPORT_TARGET_TYPES]);
});

test('Seguridad: el texto opcional del reporte se acepta y rechaza igual que en el servidor', () => {
  for (const value of ['', '   ', 'Motivo', 'x'.repeat(300), 'x'.repeat(301), 'línea\nsegunda', 'con\u0007control']) {
    const server = reportBody.safeParse({ targetType: 'comment', targetId: 1, reason: 'spam', details: value });
    const expected = server.success ? null : server.error.issues[0]!.message;
    assert.equal(client.detailsProblem(value), expected, JSON.stringify(value).slice(0, 30));
  }
});
