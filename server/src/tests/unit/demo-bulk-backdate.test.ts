import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BACKDATE, BULK, bulkMode, createRng, planBackdate } from '../../scripts/demo-bulk-plan.js';

const COUNTS = [1, 2, 5, 12, 40, 150, 3, 8];
const MIN_PER_DAY = 1440;

test('Seguridad: antedatar reparte cada obra en los últimos 45 días, en orden y con el último capítulo hace ≥ 3 días', () => {
  const a = planBackdate(createRng(BULK.seed), COUNTS);
  assert.deepEqual(a, planBackdate(createRng(BULK.seed), COUNTS));
  assert.equal(a.length, COUNTS.length);
  for (const [i, comic] of a.entries()) {
    assert.equal(comic.chapterMinutesAgo.length, COUNTS[i]);
    assert.ok(comic.comicMinutesAgo <= BACKDATE.days * MIN_PER_DAY);
    assert.ok(comic.comicMinutesAgo > comic.chapterMinutesAgo[0]!, 'la obra se da de alta antes de su primer capítulo');
    for (let k = 1; k < comic.chapterMinutesAgo.length; k++) assert.ok(comic.chapterMinutesAgo[k]! < comic.chapterMinutesAgo[k - 1]!, 'orden de capítulos');
    assert.ok(comic.chapterMinutesAgo.at(-1)! >= BACKDATE.minLastDays * MIN_PER_DAY);
  }
  const lasts = new Set(a.map((c) => Math.floor(c.chapterMinutesAgo.at(-1)! / MIN_PER_DAY)));
  assert.ok(lasts.size > 2, 'unas obras más recientes que otras');
});

test('Seguridad: modo de demo:masivo según las cuentas y sus lecturas', () => {
  assert.equal(bulkMode({ accounts: 0, reads: 0 }), 'full');
  assert.equal(bulkMode({ accounts: 150, reads: 0 }), 'complete');
  assert.equal(bulkMode({ accounts: 150, reads: 12 }), 'skip');
});
