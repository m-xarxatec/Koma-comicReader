import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { PoolClient } from 'pg';
import {
  BULK,
  BACKDATE,
  DAY_MS,
  REQUEST_ACCOUNT_FROM,
  REQUEST_SPECS,
  sampleLabels,
  SUSPENDED_ACCOUNTS,
  bulkAccounts,
  bulkMode,
  planBackdate,
  type BulkMode,
  checkBulkTarget,
  createRng,
  parseBulkArgs,
  pastDate,
  planComments,
  planFavorites,
  planReads,
  planReports,
  type ChapterInfo,
} from './demo-bulk-plan.js';
import { flatImagePng, type Rgb } from './demo-png.js';

// `npm run demo:masivo` (2-dic): simula 30 días de una plataforma muy usada sobre las obras y capítulos ya publicados,
// SOLO en la BD local (demo-guard.ts; `--bd-test` admite además koma_test para probarlo). No crea obras. Todo por SQL
// en una transacción, con la auditoría de las acciones sensibles en ella: altas (system.seed), suscripciones fake,
// reportes revisados (report.resolve/dismiss), solicitudes de autor (approve/reject + user.author_grant) y 3
// suspensiones (user.suspend), estas dos últimas con el mismo servicio que usa el panel del admin. Idempotente: si ya
// existen las cuentas masivo* y ya tienen lecturas, avisa y no toca nada; si existen sin lecturas (modo completar),
// solo antedata las obras importadas, simula lecturas y comentarios. Antedatar (sin auditoría: datos de demo) mueve
// comics.created_at, chapters.published_at/created_at y panels.created_at de las obras importadas (author_id NULL)
// cuyos capítulos aprobados se publicaron hace menos de 2 días; una segunda ejecución ya no las encuentra. Las muestras de las solicitudes se generan en un temporal del sistema.

const SAMPLE_SIZE = { width: 800, height: 1200 } as const;
const WHITE: Rgb = [255, 255, 255];

interface Totals {
  backdated: number;
  accounts: number;
  premium: number;
  reads: number;
  progress: number;
  comments: number;
  favorites: { comics: number; authors: number; illustrations: number };
  reports: { pending: number; resolved: number; dismissed: number };
  requests: { pending: number; approved: number; rejected: number };
  suspended: number;
}

type Audit = typeof import('../modules/audit/audit.service.js');

async function backdate(client: PoolClient, now: number): Promise<number> {
  const { rows } = await client.query<{ comic_id: number; chapter_ids: number[] }>(
    `SELECT co.id AS comic_id, array_agg(ch.id ORDER BY ch.number) AS chapter_ids
     FROM comics co JOIN chapters ch ON ch.comic_id = co.id AND ch.status = 'approved' AND ch.deleted_at IS NULL
     WHERE co.author_id IS NULL
     GROUP BY co.id
     HAVING min(ch.published_at) > now() - make_interval(days => $1::int)
     ORDER BY co.id`,
    [BACKDATE.recentDays],
  );
  const plan = planBackdate(createRng(BULK.seed + 1), rows.map((r) => r.chapter_ids.length));
  const at = (minutesAgo: number): Date => new Date(now - minutesAgo * 60_000);
  for (const [i, row] of rows.entries()) {
    const p = plan[i]!;
    await client.query('UPDATE comics SET created_at = $2 WHERE id = $1', [row.comic_id, at(p.comicMinutesAgo)]);
    for (const [k, chapterId] of row.chapter_ids.entries()) {
      const published = at(p.chapterMinutesAgo[k]!);
      await client.query('UPDATE chapters SET published_at = $2, created_at = $2 WHERE id = $1', [chapterId, published]);
      await client.query('UPDATE panels SET created_at = $2 WHERE chapter_id = $1', [chapterId, published]);
    }
  }
  return rows.length;
}

async function run(client: PoolClient, audit: Audit, requestId: string, passwordHash: string, sampleKeys: readonly string[][], totals: Totals, mode: Exclude<BulkMode, 'skip'>): Promise<void> {
  const { findByEmail } = await import('../modules/users/users.repository.js');
  const { changeUserIn } = await import('../modules/users/users.service.js');
  const ctx = { ip: null, requestId };
  const now = Date.now();
  const rng = createRng(BULK.seed);
  const accounts = bulkAccounts(rng);
  const admin = await findByEmail(client, 'admin@demo.test');
  if (!admin) throw new Error('Falta admin@demo.test: ejecuta antes npm run seed');
  totals.backdated = await backdate(client, now);

  // Cuentas (y premium simulado, como lo deja el driver fake: subscriptions active + premium_until).
  const userIds: number[] = [];
  if (mode === 'complete') {
    // Cuentas ya creadas: sus ids y su alta real (las lecturas van después de ella).
    const { rows } = await client.query<{ email: string; id: number; age_days: number }>(
      `SELECT lower(email) AS email, id, floor(extract(epoch FROM now() - created_at) / 86400)::int AS age_days FROM users WHERE lower(email) = ANY($1::text[])`,
      [accounts.map((a) => a.email)],
    );
    const byEmail = new Map(rows.map((r) => [r.email, r]));
    for (const a of accounts) {
      const row = byEmail.get(a.email);
      if (!row) throw new Error(`Falta ${a.email}: modo completar sin todas las cuentas`);
      userIds.push(row.id);
      a.daysAgo = row.age_days;
    }
  }
  for (const a of mode === 'full' ? accounts : []) {
    const createdAt = pastDate(now, a.daysAgo, a.minuteOffset);
    const { rows } = await client.query<{ id: number }>(
      'INSERT INTO users (email, password_hash, display_name, created_at, updated_at) VALUES ($1, $2, $3, $4, $4) RETURNING id',
      [a.email, passwordHash, a.displayName, createdAt],
    );
    const id = rows[0]!.id;
    userIds.push(id);
    await audit.record(client, { action: 'system.seed', actorId: null, entityType: 'users', entityId: String(id), after: { id, email: a.email }, ip: null, requestId });
    totals.accounts++;
    if (!a.premium) continue;
    const startedAt = new Date(createdAt.getTime() + DAY_MS / 2);
    const periodEnd = new Date(startedAt.getTime() + 31 * DAY_MS);
    const sub = await client.query<{ id: number }>(
      `INSERT INTO subscriptions (user_id, provider, provider_subscription_id, status, current_period_end, created_at, updated_at)
       VALUES ($1, 'fake', $2, 'active', $3, $4, $4) RETURNING id`,
      [id, `fake_${randomUUID()}`, periodEnd, startedAt],
    );
    await client.query('UPDATE users SET premium_until = $2 WHERE id = $1', [id, periodEnd]);
    await audit.record(client, { action: 'system.seed', actorId: null, entityType: 'subscriptions', entityId: String(sub.rows[0]!.id), after: { id: sub.rows[0]!.id, userId: id }, ip: null, requestId });
    totals.premium++;
  }

  // Capítulos publicados (obra aprobada, ninguno retirado), con sus viñetas.
  const { rows: chapterRows } = await client.query<{ id: number; comic_id: number; number: number; panels: number; age_days: number }>(
    `SELECT ch.id, ch.comic_id, ch.number,
            (SELECT count(*)::int FROM panels p WHERE p.chapter_id = ch.id) AS panels,
            floor(extract(epoch FROM now() - ch.published_at) / 86400)::int AS age_days
     FROM chapters ch JOIN comics co ON co.id = ch.comic_id
     WHERE co.status = 'approved' AND co.deleted_at IS NULL AND ch.status = 'approved' AND ch.deleted_at IS NULL
     ORDER BY co.id, ch.number`,
  );
  const comicIds = [...new Set(chapterRows.map((c) => c.comic_id))];
  const chapters: ChapterInfo[] = chapterRows.map((c) => ({ comicIndex: comicIds.indexOf(c.comic_id), number: c.number, panels: c.panels, ageDays: c.age_days }));

  const reads = planReads(rng, accounts, chapters, BULK.reads);
  const readAt: Date[] = [];
  for (const r of reads) {
    const at = pastDate(now, r.daysAgo, r.minuteOffset);
    readAt.push(at);
    const chapterId = chapterRows[r.chapter]!.id;
    await client.query('INSERT INTO chapter_reads (user_id, chapter_id, first_read_at, last_read_at, last_panel) VALUES ($1, $2, $3, $3, $4)', [userIds[r.account], chapterId, at, r.lastPanel]);
    await client.query(
      `INSERT INTO chapter_read_counts (chapter_id, day, user_reads) VALUES ($1, ($2::timestamptz AT TIME ZONE 'Europe/Madrid')::date, 1)
       ON CONFLICT (chapter_id, day) DO UPDATE SET user_reads = chapter_read_counts.user_reads + 1`,
      [chapterId, at],
    );
    totals.reads++;
    totals.progress++;
  }

  // Comentarios en viñetas leídas.
  const commentIds: number[] = [];
  for (const c of planComments(rng, reads, BULK.comments)) {
    const r = reads[c.read]!;
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO comments (panel_id, user_id, body, created_at)
       SELECT p.id, $3, $4, $5 FROM panels p WHERE p.chapter_id = $1 AND p.position = $2 RETURNING id`,
      [chapterRows[r.chapter]!.id, c.position, userIds[r.account], c.body, new Date(readAt[c.read]!.getTime() + c.minutesAfterRead * 60_000)],
    );
    if (rows[0]) commentIds.push(rows[0].id);
  }
  totals.comments = commentIds.length;
  if (mode === 'complete') return;

  // Favoritos.
  const authorIds = (await client.query<{ id: number }>('SELECT id FROM authors ORDER BY id')).rows.map((r) => r.id);
  const illustrationIds = (await client.query<{ id: number }>(`SELECT id FROM illustrations WHERE status = 'approved' AND deleted_at IS NULL ORDER BY id`)).rows.map((r) => r.id);
  const favorites = planFavorites(rng, accounts, { comics: comicIds.length, authors: authorIds.length, illustrations: illustrationIds.length }, BULK.favorites);
  const favoriteSets = [
    ['favorite_comics', 'comic_id', comicIds, favorites.comics, 'comics'],
    ['favorite_authors', 'author_id', authorIds, favorites.authors, 'authors'],
    ['favorite_illustrations', 'illustration_id', illustrationIds, favorites.illustrations, 'illustrations'],
  ] as const;
  for (const [table, column, ids, list, key] of favoriteSets) {
    for (const f of list) {
      // Tabla y columna de la lista fija de arriba, nunca de datos externos; los valores, parametrizados.
      await client.query(`INSERT INTO ${table} (user_id, ${column}, created_at) VALUES ($1, $2, $3)`, [userIds[f.account], ids[f.target], pastDate(now, f.daysAgo, f.minuteOffset)]);
      totals.favorites[key]++;
    }
  }

  // Reportes, parte revisados por el admin con su auditoría.
  const reports = planReports(rng, accounts, { comments: commentIds.length, comics: comicIds.length, illustrations: illustrationIds.length }, BULK.reports);
  for (const r of reports) {
    const targetId = r.type === 'comment' ? commentIds[r.target]! : r.type === 'comic' ? comicIds[r.target]! : illustrationIds[r.target]!;
    const createdAt = pastDate(now, r.daysAgo, r.minuteOffset);
    const resolvedAt = r.status === 'pending' ? null : new Date(createdAt.getTime() + r.reviewMinutes * 60_000);
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO reports (target_type, target_id, reporter_id, reason, details, status, resolved_by, resolved_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [r.type, targetId, userIds[r.account], r.reason, r.details, r.status, resolvedAt ? admin.id : null, resolvedAt, createdAt],
    );
    totals.reports[r.status]++;
    if (!resolvedAt) continue;
    await audit.record(client, {
      action: r.status === 'resolved' ? 'report.resolve' : 'report.dismiss',
      actorId: admin.id,
      entityType: 'reports',
      entityId: String(rows[0]!.id),
      before: { status: 'pending' },
      after: { status: r.status, resolvedAt: resolvedAt.toISOString() },
      ...ctx,
    });
  }

  // Solicitudes de autor.
  const genreIds = (await client.query<{ id: number }>(`SELECT id FROM tags WHERE type = 'genre' ORDER BY id`)).rows.map((r) => r.id);
  if (genreIds.length === 0) throw new Error('No hay etiquetas de género: ejecuta antes npm run seed');
  for (const [i, spec] of REQUEST_SPECS.entries()) {
    const account = REQUEST_ACCOUNT_FROM - 1 + i;
    const userId = userIds[account]!;
    const createdAt = pastDate(now, Math.max(1, accounts[account]!.daysAgo - 1), 60);
    const reviewedAt = spec.status === 'pending' ? null : new Date(createdAt.getTime() + 6 * 3_600_000);
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO author_requests (user_id, artist_name, motivation, portfolio_url, comic_title, synopsis, genre_tag_id, sample_keys,
                                    status, rejection_reason, reviewed_by, reviewed_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [userId, spec.artistName, spec.motivation, spec.portfolioUrl, spec.comicTitle, spec.synopsis, genreIds[i % genreIds.length], sampleKeys[i],
        spec.status, spec.rejectionReason, reviewedAt ? admin.id : null, reviewedAt, createdAt],
    );
    const id = rows[0]!.id;
    await audit.record(client, { action: 'author_request.create', actorId: userId, entityType: 'author_requests', entityId: String(id), after: { artistName: spec.artistName, comicTitle: spec.comicTitle, samples: spec.samples }, ip: null, requestId });
    totals.requests[spec.status]++;
    const base = { actorId: admin.id, entityType: 'author_requests' as const, entityId: String(id), before: { status: 'pending' }, ...ctx };
    if (spec.status === 'approved') {
      await changeUserIn(client, admin, userId, { isAuthor: true }, ctx); // user.author_grant, como el panel del admin
      await audit.record(client, { ...base, action: 'author_request.approve', after: { status: 'approved', userId } });
    } else if (spec.status === 'rejected') {
      await audit.record(client, { ...base, action: 'author_request.reject', after: { status: 'rejected', reason: spec.rejectionReason } });
    }
  }

  // Suspensiones (user.suspend, con el mismo servicio que el panel del admin).
  for (const n of SUSPENDED_ACCOUNTS) {
    await changeUserIn(client, admin, userIds[n - 1]!, { status: 'suspended' }, ctx);
    totals.suspended++;
  }
}

async function main(): Promise<void> {
  let options: { testDb: boolean };
  try {
    options = parseBulkArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`demo:masivo: ${(err as Error).message}. No se ha tocado nada.`);
    process.exitCode = 1;
    return;
  }
  const target = checkBulkTarget(process.env, options.testDb);
  if (!target.ok) {
    console.error(`demo:masivo: abortado: ${target.reason}. No se ha tocado nada.`);
    process.exitCode = 1;
    return;
  }

  const requestId = randomUUID();
  const { env } = await import('../config/env.js');
  const { pool, withTransaction } = await import('../db/pool.js');
  const { logger } = await import('../utils/logger.js');
  const audit = await import('../modules/audit/audit.service.js');
  const { hashPassword, passwordProblem } = await import('../utils/password.js');
  const { storage } = await import('../integrations/storage/index.js');
  console.log(`demo:masivo: BD ${target.dbName} en ${target.dbHost} · STORAGE_DRIVER=${env.STORAGE_DRIVER} · requestId ${requestId}`);

  let dir: string | undefined;
  try {
    const state = await pool.query<{ accounts: number; reads: number }>(
      `SELECT count(*)::int AS accounts,
              (SELECT count(*)::int FROM chapter_reads r JOIN users u2 ON u2.id = r.user_id WHERE u2.email LIKE 'masivo%@demo.test') AS reads
       FROM users WHERE email LIKE 'masivo%@demo.test'`,
    );
    const mode = bulkMode(state.rows[0]!);
    if (mode === 'skip') {
      console.log('demo:masivo: las cuentas masivo*@demo.test ya existen y tienen lecturas; no se ha tocado nada.');
      return;
    }
    if (mode === 'complete') console.log('demo:masivo: modo completar: las cuentas ya existen sin lecturas; solo antedato obras, lecturas y comentarios.');
    const readerPassword = env.SEED_READER_PASSWORD;
    if (!readerPassword || passwordProblem(readerPassword) !== null) {
      console.error('demo:masivo: falta una SEED_READER_PASSWORD válida (la del seed).');
      process.exitCode = 1;
      return;
    }
    const passwordHash = await hashPassword(readerPassword); // fuera de la transacción

    // Muestras (solo en limpio) sintéticas de las solicitudes, subidas por el driver configurado antes de la transacción.
    dir = await mkdtemp(path.join(tmpdir(), 'koma-masivo-'));
    const sampleKeys: string[][] = [];
    for (const [i, spec] of (mode === 'full' ? REQUEST_SPECS : []).entries()) {
      const keys: string[] = [];
      for (let page = 1; page <= spec.samples; page++) {
        const key = `${randomUUID()}.png`;
        const file = path.join(dir, key);
        const color: Rgb = [40 + ((i * 37) % 160), 60 + ((i * 53) % 140), 90 + ((i * 29) % 120)];
        await writeFile(file, flatImagePng(SAMPLE_SIZE.width, SAMPLE_SIZE.height, color, WHITE, sampleLabels(i, page)));
        await storage.put(key, file, 'image/png');
        keys.push(key);
      }
      sampleKeys.push(keys);
    }

    const totals: Totals = {
      backdated: 0,
      accounts: 0,
      premium: 0,
      reads: 0,
      progress: 0,
      comments: 0,
      favorites: { comics: 0, authors: 0, illustrations: 0 },
      reports: { pending: 0, resolved: 0, dismissed: 0 },
      requests: { pending: 0, approved: 0, rejected: 0 },
      suspended: 0,
    };
    await withTransaction((client) => run(client, audit, requestId, passwordHash, sampleKeys, totals, mode));
    logger.info('Datos masivos de demostración', { requestId, totals });
    const f = totals.favorites;
    const r = totals.reports;
    const q = totals.requests;
    console.log(
      [
        `Obras antedatadas: ${totals.backdated}`,
        `Cuentas: ${totals.accounts} (masivo1…${BULK.accounts}@demo.test, contraseña de SEED_READER_PASSWORD), ${totals.premium} premium`,
        `Lecturas: ${totals.reads} con viñeta máxima`,
        `Comentarios: ${totals.comments}`,
        `Favoritos: ${f.comics + f.authors + f.illustrations} (${f.comics} obras, ${f.authors} autores, ${f.illustrations} ilustraciones)`,
        `Reportes: ${r.pending + r.resolved + r.dismissed} (${r.pending} pendientes, ${r.resolved} resueltos, ${r.dismissed} descartados)`,
        `Solicitudes de autor: ${q.pending + q.approved + q.rejected} (${q.pending} pendientes, ${q.approved} aprobadas, ${q.rejected} rechazadas)`,
        `Cuentas suspendidas: ${totals.suspended}`,
      ].join('\n'),
    );
  } catch (err) {
    logger.error('Datos masivos de demostración: error', { requestId, err });
    process.exitCode = 1;
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
    await pool.end();
  }
}

if (import.meta.main) await main();
