import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commentBody } from '../../modules/comments/comments.schema.js';
import {
  BULK,
  REQUEST_SPECS,
  bulkAccounts,
  checkBulkTarget,
  createRng,
  parseBulkArgs,
  planComments,
  planFavorites,
  planReads,
  planReports,
  type ChapterInfo,
} from '../../scripts/demo-bulk-plan.js';

const LOCAL = { NODE_ENV: 'development', STORAGE_DRIVER: 'local', PAYMENTS_DRIVER: 'fake' };
const CHAPTERS: ChapterInfo[] = Array.from({ length: 120 }, (_, i) => ({ comicIndex: i % 8, number: Math.floor(i / 8) + 1, panels: 5 + (i % 4), ageDays: 3 + (i % 40) }));

test('Seguridad: solo BD local; la de tests únicamente con --bd-test', () => {
  assert.equal(checkBulkTarget({ ...LOCAL, DATABASE_URL: 'postgres://u:p@localhost/koma' }, false).ok, true);
  assert.equal(checkBulkTarget({ ...LOCAL, DATABASE_URL: 'postgres://u:p@localhost/koma_test' }, false).ok, false);
  assert.equal(checkBulkTarget({ ...LOCAL, DATABASE_URL: 'postgres://u:p@localhost/koma_test' }, true).ok, true);
  assert.equal(checkBulkTarget({ ...LOCAL, DATABASE_URL: 'postgres://u:p@localhost/koma' }, true).ok, false);
  assert.equal(checkBulkTarget({ ...LOCAL, DATABASE_URL: 'postgres://u:p@ep-x.neon.tech/koma_test' }, true).ok, false);
  assert.equal(checkBulkTarget({ ...LOCAL, PAYMENTS_DRIVER: 'stripe', DATABASE_URL: 'postgres://u:p@localhost/koma' }, false).ok, false);
  assert.deepEqual(parseBulkArgs(['--bd-test']), { testDb: true });
  assert.throws(() => parseBulkArgs(['--otro']));
});

test('Seguridad: cuentas masivoN reproducibles, ~15 % premium y altas en los últimos 30 días', () => {
  const a = bulkAccounts(createRng(BULK.seed));
  const b = bulkAccounts(createRng(BULK.seed));
  assert.deepEqual(a, b);
  assert.equal(a.length, BULK.accounts);
  assert.equal(a[0]!.email, 'masivo1@demo.test');
  assert.equal(new Set(a.map((x) => x.email)).size, a.length);
  const premium = a.filter((x) => x.premium).length;
  assert.ok(premium >= 18 && premium <= 27, `premium ${premium}`);
  for (const x of a) assert.ok(x.daysAgo >= 2 && x.daysAgo <= BULK.days && x.displayName.length > 0);
  assert.ok(new Set(a.map((x) => x.displayName)).size > 100);
});

test('RN-21: lecturas únicas por cuenta y capítulo, después del alta y de la publicación, con viñeta máxima válida', () => {
  const rng = createRng(1);
  const accounts = bulkAccounts(rng);
  const reads = planReads(rng, accounts, CHAPTERS, BULK.reads);
  assert.ok(reads.length >= 4500 && reads.length <= BULK.reads, `lecturas ${reads.length}`);
  assert.equal(new Set(reads.map((r) => `${r.account}:${r.chapter}`)).size, reads.length);
  for (const r of reads) {
    const ch = CHAPTERS[r.chapter]!;
    assert.ok(r.daysAgo >= 1 && r.daysAgo < ch.ageDays && r.daysAgo < accounts[r.account]!.daysAgo);
    assert.ok(r.lastPanel >= 1 && r.lastPanel <= ch.panels);
    assert.ok(r.minuteOffset >= 0 && r.minuteOffset < 1440);
  }
  const perComic = new Map<number, number>();
  for (const r of reads) perComic.set(CHAPTERS[r.chapter]!.comicIndex, (perComic.get(CHAPTERS[r.chapter]!.comicIndex) ?? 0) + 1);
  const counts = [...perComic.values()].sort((x, y) => y - x);
  assert.ok(counts[0]! > counts.at(-1)! * 2, 'distribución desigual entre obras');
});

test('RN-21: con pocos capítulos no se inventan lecturas imposibles', () => {
  const rng = createRng(2);
  const reads = planReads(rng, bulkAccounts(rng), [{ comicIndex: 0, number: 1, panels: 3, ageDays: 1 }], 100);
  assert.equal(reads.length, 0);
});

test('RN-11: comentarios válidos sobre viñetas leídas, con tono positivo, neutro y negativo', () => {
  const rng = createRng(3);
  const accounts = bulkAccounts(rng);
  const reads = planReads(rng, accounts, CHAPTERS, BULK.reads);
  const comments = planComments(rng, reads, BULK.comments);
  assert.equal(comments.length, BULK.comments);
  const tones = new Set(comments.map((c) => c.tone));
  assert.deepEqual([...tones].sort(), ['negative', 'neutral', 'positive']);
  assert.ok(new Set(comments.map((c) => c.body)).size > 150, 'frases variadas');
  for (const c of comments) {
    const read = reads[c.read]!;
    assert.ok(c.position >= 1 && c.position <= read.lastPanel);
    assert.ok(c.minutesAfterRead >= 1 && c.minutesAfterRead <= 60);
    assert.equal(commentBody.safeParse({ body: c.body }).success, true, c.body);
  }
});

test('Seguridad: favoritos sin duplicados y sin ilustraciones si no hay', () => {
  const rng = createRng(4);
  const accounts = bulkAccounts(rng);
  const fav = planFavorites(rng, accounts, { comics: 8, authors: 5, illustrations: 12 }, BULK.favorites);
  const total = fav.comics.length + fav.authors.length + fav.illustrations.length;
  assert.ok(total >= 750 && total <= BULK.favorites, `favoritos ${total}`);
  for (const list of [fav.comics, fav.authors, fav.illustrations]) assert.equal(new Set(list.map((f) => `${f.account}:${f.target}`)).size, list.length);
  const none = planFavorites(createRng(4), accounts, { comics: 8, authors: 5, illustrations: 0 }, BULK.favorites);
  assert.equal(none.illustrations.length, 0);
});

test('Seguridad: reportes únicos por cuenta y objetivo, con parte pendiente, resuelta y descartada', () => {
  const rng = createRng(5);
  const accounts = bulkAccounts(rng);
  const reports = planReports(rng, accounts, { comments: 300, comics: 8, illustrations: 10 }, BULK.reports);
  assert.equal(reports.length, BULK.reports);
  assert.equal(new Set(reports.map((r) => `${r.account}:${r.type}:${r.target}`)).size, reports.length);
  assert.deepEqual([...new Set(reports.map((r) => r.status))].sort(), ['dismissed', 'pending', 'resolved']);
  assert.deepEqual([...new Set(reports.map((r) => r.type))].sort(), ['comic', 'comment', 'illustration']);
  for (const r of reports) {
    assert.ok(r.details === null || (r.details.length >= 1 && r.details.length <= 300));
    assert.ok(r.daysAgo >= 1 && r.daysAgo < accounts[r.account]!.daysAgo);
  }
  assert.equal(planReports(createRng(5), accounts, { comments: 10, comics: 2, illustrations: 0 }, 20).some((r) => r.type === 'illustration'), false);
});

test('Seguridad: solicitudes de autor 8 pendientes, 3 aprobadas y 3 rechazadas con motivo', () => {
  assert.equal(REQUEST_SPECS.length, 14);
  const by = (s: string) => REQUEST_SPECS.filter((r) => r.status === s);
  assert.equal(by('pending').length, 8);
  assert.equal(by('approved').length, 3);
  assert.equal(by('rejected').length, 3);
  for (const r of REQUEST_SPECS) {
    assert.equal(r.status === 'rejected', r.rejectionReason !== null);
    assert.ok(r.samples >= 1 && r.samples <= 3);
  }
});
