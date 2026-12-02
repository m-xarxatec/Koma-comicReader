import { rm } from 'node:fs/promises';
import { REVIEW_QUEUE_MAX } from '../../config/limits.js';
import { pool, withTransaction } from '../../db/pool.js';
import { storage } from '../../integrations/storage/index.js';
import { AppError } from '../../utils/app-error.js';
import * as audit from '../audit/audit.service.js';
import type { RequestContext } from '../auth/auth.service.js';
import { canRequestAuthorRole } from '../auth/permissions.js';
import { withUpload, type StoredImage, type UploadedFile } from '../comics/comics.service.js';
import type { User } from '../users/users.repository.js';
import { changeUserIn } from '../users/users.service.js';
import * as repository from './author-requests.repository.js';
import type { AuthorRequestRow } from './author-requests.repository.js';
import type { AuthorRequestInput } from './author-requests.schema.js';

// Solicitud para ser autor (2-dic; docs/plan_mvp.md, «Pulido»). Las páginas de muestra no se publican: solo salen,
// con URL firmada, al solicitante y al admin. Las claves nunca salen de aquí.

export interface AuthorRequestDto {
  id: number;
  artistName: string;
  motivation: string;
  portfolioUrl: string | null;
  comicTitle: string;
  synopsis: string;
  genre: { slug: string; name: string };
  samples: { url: string }[];
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminAuthorRequestDto extends AuthorRequestDto {
  user: { id: number; displayName: string; email: string };
}

async function toDto(row: AuthorRequestRow): Promise<AuthorRequestDto> {
  return {
    id: row.id,
    artistName: row.artistName,
    motivation: row.motivation,
    portfolioUrl: row.portfolioUrl,
    comicTitle: row.comicTitle,
    synopsis: row.synopsis,
    genre: row.genre,
    samples: await Promise.all(row.sampleKeys.map(async (key) => ({ url: await storage.signedUrl(key) }))),
    status: row.status,
    rejectionReason: row.rejectionReason,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}

const forbidden = () => new AppError(403, 'FORBIDDEN', 'Tu cuenta no puede solicitar el rol de autor');
const pendingExists = () => new AppError(409, 'CONFLICT', 'Ya tienes una solicitud pendiente de revisión');
const notFound = () => new AppError(404, 'NOT_FOUND', 'La solicitud no existe');

// GET /api/me/author-request: la última, o null.
export async function getOwn(user: User): Promise<AuthorRequestDto | null> {
  const row = await repository.findLatestByUser(pool, user.id);
  return row ? toDto(row) : null;
}

// Antes de multer: sin permiso (403) o con una pendiente (409), no se escribe nada en disco.
export async function checkRequester(user: User): Promise<void> {
  if (!canRequestAuthorRole(user)) throw forbidden();
  if (await repository.hasPending(pool, user.id)) throw pendingExists();
}

// Guarda cada página con withUpload (RN-10: firma y 415) anidadas: si una falla, se borran las ya guardadas.
function storeAll(files: UploadedFile[], requestId: string, use: (images: StoredImage[]) => Promise<number>, stored: StoredImage[] = []): Promise<number> {
  const [first, ...rest] = files;
  if (!first) return use(stored);
  return withUpload(first, requestId, (image) => storeAll(rest, requestId, use, [...stored, image]));
}

// POST /api/me/author-request. Sin páginas, 400 en fields.images (más de 3 lo corta multer).
export async function submit(user: User, input: AuthorRequestInput, files: UploadedFile[], ctx: RequestContext): Promise<AuthorRequestDto> {
  try {
    if (files.length === 0) throw new AppError(400, 'VALIDATION_ERROR', 'Revisa los datos enviados', { fields: { images: 'Sube de 1 a 3 páginas de muestra' } });
    const genreTagId = await repository.findGenreId(pool, input.genre);
    if (genreTagId === null) throw new AppError(400, 'VALIDATION_ERROR', 'Revisa los datos enviados', { fields: { genre: 'Elige un género de la lista' } });
    const id = await storeAll(files, ctx.requestId, (images) =>
      withTransaction(async (client) => {
        if (await repository.hasPending(client, user.id)) throw pendingExists();
        let created: number;
        try {
          created = await repository.insert(client, { userId: user.id, ...input, genreTagId, sampleKeys: images.map((image) => image.key) });
        } catch (err) {
          if ((err as { code?: string }).code === '23505') throw pendingExists(); // dos envíos a la vez
          throw err;
        }
        await audit.record(client, {
          action: 'author_request.create',
          actorId: user.id,
          entityType: 'author_requests',
          entityId: String(created),
          after: { artistName: input.artistName, comicTitle: input.comicTitle, genre: input.genre, samples: images.length },
          ...ctx,
        });
        return created;
      }),
    );
    return toDto((await repository.findById(pool, id))!);
  } finally {
    await Promise.all(files.map((file) => rm(file.path, { force: true })));
  }
}

// GET /api/admin/author-requests: las pendientes, de la más antigua a la más nueva.
export async function listPending(): Promise<AdminAuthorRequestDto[]> {
  const rows = await repository.listPending(pool, REVIEW_QUEUE_MAX);
  return Promise.all(rows.map(async (row) => ({ ...(await toDto(row)), user: { id: row.userId, displayName: row.userName, email: row.userEmail } })));
}

export type AuthorRequestReview = { decision: 'approve' } | { decision: 'reject'; reason: string };

// POST /api/admin/author-requests/:id/approve|reject. Orden: 404, 409 (ya revisada). Aprobar reutiliza el cambio de
// usuario del admin (user.author_grant, con sus reglas) y audita además author_request.approve; todo en una transacción.
export async function review(admin: User, id: number, decision: AuthorRequestReview, ctx: RequestContext): Promise<void> {
  await withTransaction(async (client) => {
    const request = await repository.findStateForUpdate(client, id);
    if (!request) throw notFound();
    if (request.status !== 'pending') throw new AppError(409, 'CONFLICT', 'La solicitud ya está revisada');
    const base = { actorId: admin.id, entityType: 'author_requests' as const, entityId: String(id), before: { status: 'pending' }, ...ctx };
    if (decision.decision === 'approve') {
      await changeUserIn(client, admin, request.userId, { isAuthor: true }, ctx);
      await repository.review(client, id, admin.id, 'approved', null);
      await audit.record(client, { ...base, action: 'author_request.approve', after: { status: 'approved', userId: request.userId } });
    } else {
      await repository.review(client, id, admin.id, 'rejected', decision.reason);
      await audit.record(client, { ...base, action: 'author_request.reject', after: { status: 'rejected', reason: decision.reason } });
    }
  });
}
