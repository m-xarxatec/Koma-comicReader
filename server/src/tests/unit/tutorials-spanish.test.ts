import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { paths } from '../../config/paths.js';
import { TUTORIALS } from '../../config/tutorials.js';

// Los textos de los tutoriales están en español: se buscan con el filtro del cliente (client/dist).
interface ClientTutorials {
  tutorialMatches: (tutorial: { title: string; description: string }, q: string) => boolean;
}
const { tutorialMatches } = (await import(
  pathToFileURL(path.join(paths.clientDistDir, 'utils/tutorials.js')).href
)) as ClientTutorials;

const found = (q: string) => TUTORIALS.filter((tutorial) => tutorialMatches(tutorial, q)).map(({ id }) => id);

test('Seguridad: los tutoriales se encuentran buscando en español', () => {
  assert.ok(found('anatomía').includes('AmoW_LqwQ40'), 'anatomía');
  assert.ok(found('poses').includes('t-8FuHla3H0'), 'poses');
});

test('Seguridad: ningún título de tutorial se queda en inglés («How to…»)', () => {
  for (const { title } of TUTORIALS) assert.doesNotMatch(title, /^how to\b/i);
});
