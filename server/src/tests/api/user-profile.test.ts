import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { api, startTestServer } from './helpers.js';
import { createUser, type TestUser } from './reading-fixtures.js';

// Perfil ampliado (2-dic): foto, «Sobre mí» y redes (CU-23; RN-10, RN-12) contra koma_test. Almacenamiento local y
// temporal de multer en carpetas propias de este archivo.
const storageDir = mkdtempSync(path.join(tmpdir(), 'koma-profile-storage-'));
const uploadTmp = mkdtempSync(path.join(tmpdir(), 'koma-profile-tmp-'));
process.env['STORAGE_DRIVER'] = 'local';
process.env['STORAGE_LOCAL_DIR'] = storageDir;
process.env['TMPDIR'] = uploadTmp;

const srv = startTestServer();
after(async () => {
  await rm(storageDir, { recursive: true, force: true });
  await rm(uploadTmp, { recursive: true, force: true });
});

const db = async () => (await import('../../db/pool.js')).pool;

const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const png = (width = 256, height = 256) =>
  Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), 0x49, 0x48, 0x44, 0x52, ...be32(width), ...be32(height), 8, 6, 0, 0, 0, ...be32(0)]);

interface Profile {
  avatarUrl: string | null;
  about: string | null;
  website: string | null;
  instagram: string | null;
  x: string | null;
  youtube: string | null;
  tiktok: string | null;
}

function putAvatar(user: TestUser | null, content: Uint8Array = png()) {
  const form = new FormData();
  form.append('image', new Blob([content]), 'foto.png');
  return fetch(`${srv.baseUrl}/api/me/avatar`, { method: 'PUT', headers: { Origin: srv.origin, ...(user && { Cookie: user.cookie }) }, body: form });
}
const deleteAvatar = (user: TestUser) => api(srv, 'DELETE', '/api/me/avatar', { cookie: user.cookie });
const getProfile = (user: TestUser | null) => api(srv, 'GET', '/api/me/profile', user ? { cookie: user.cookie } : {});
const patchMe = (user: TestUser, body: unknown) => api(srv, 'PATCH', '/api/me', { cookie: user.cookie, body });

async function auditOf(res: Response) {
  const { findByRequestId } = await import('../../modules/audit/audit.repository.js');
  return findByRequestId(await db(), res.headers.get('x-request-id') ?? '');
}
async function avatarKey(id: number): Promise<string | null> {
  const { rows } = await (await db()).query<{ avatar_key: string | null }>('SELECT avatar_key FROM users WHERE id = $1', [id]);
  return rows[0]!.avatar_key;
}
async function assertError(res: Response, status: number, code: string, field?: string) {
  assert.equal(res.status, status, await res.clone().text());
  const body = (await res.json()) as { code: string; fields?: Record<string, string> };
  assert.equal(body.code, code);
  if (field) assert.ok(body.fields?.[field], `fields.${field} en ${JSON.stringify(body.fields)}`);
}

test('RN-10: PUT /api/me/avatar guarda la foto (firma PNG), devuelve su URL firmada y audita user.update_profile', async () => {
  const user = await createUser('reader');
  const res = await putAvatar(user);
  assert.equal(res.status, 200, await res.clone().text());
  const { profile } = (await res.json()) as { profile: Profile };
  assert.match(profile.avatarUrl ?? '', /^\/files\/[0-9a-f-]{36}\.png\?/);
  const key = await avatarKey(user.id);
  assert.match(key ?? '', /^[0-9a-f-]{36}\.png$/);
  assert.ok(readdirSync(storageDir).includes(key!));
  assert.deepEqual(readdirSync(uploadTmp), []);

  const [entry, ...rest] = await auditOf(res);
  assert.equal(rest.length, 0);
  assert.equal(entry?.action, 'user.update_profile');
  assert.equal(entry?.actorId, user.id);
  assert.deepEqual(entry?.before, { avatarKey: null });
  assert.deepEqual(entry?.after, { avatarKey: key });

  // Cambiarla sustituye la clave y borra la anterior del almacenamiento.
  assert.equal((await putAvatar(user)).status, 200);
  const next = await avatarKey(user.id);
  assert.notEqual(next, key);
  assert.ok(!readdirSync(storageDir).includes(key!));
});

test('RN-10: una foto con firma no válida se rechaza (415) sin guardar nada; sin sesión, 401', async () => {
  const user = await createUser('reader');
  await assertError(await putAvatar(user, new TextEncoder().encode('<svg>no</svg>')), 415, 'UNSUPPORTED_FILE');
  assert.equal(await avatarKey(user.id), null);
  assert.deepEqual(readdirSync(uploadTmp), []);
  await assertError(await putAvatar(null), 401, 'UNAUTHENTICATED');
});

test('Seguridad: la foto de un usuario solo cambia la suya; otro no puede tocarla', async () => {
  const owner = await createUser('reader');
  const other = await createUser('reader');
  assert.equal((await putAvatar(owner)).status, 200);
  const ownerKey = await avatarKey(owner.id);
  assert.equal((await putAvatar(other)).status, 200);
  assert.equal((await deleteAvatar(other)).status, 200);
  assert.equal(await avatarKey(owner.id), ownerKey);
  assert.equal(await avatarKey(other.id), null);
});

test('RN-10: DELETE /api/me/avatar quita la foto y audita; sin foto, 200 sin auditoría', async () => {
  const user = await createUser('reader');
  await putAvatar(user);
  const key = await avatarKey(user.id);
  const res = await deleteAvatar(user);
  assert.equal(res.status, 200);
  assert.equal(((await res.json()) as { profile: Profile }).profile.avatarUrl, null);
  const [entry] = await auditOf(res);
  assert.deepEqual(entry?.before, { avatarKey: key });
  assert.deepEqual(entry?.after, { avatarKey: null });
  const again = await deleteAvatar(user);
  assert.equal(again.status, 200);
  assert.deepEqual(await auditOf(again), []);
});

test('RN-12: PATCH /api/me guarda «Sobre mí» y redes normalizadas, y audita solo lo que cambia', async () => {
  const user = await createUser('reader');
  const { rows } = await (await db()).query<{ display_name: string }>('SELECT display_name FROM users WHERE id = $1', [user.id]);
  const displayName = rows[0]!.display_name;
  const res = await patchMe(user, {
    displayName,
    about: '  Leo cómics de noche.\nSobre todo fantasía.  ',
    website: 'https://koma-lector.example/blog',
    instagram: '@koma_lector_demo',
    x: 'https://x.com/koma_lector_demo',
    youtube: '',
    tiktok: 'koma.lector',
  });
  assert.equal(res.status, 200, await res.clone().text());
  const body = (await res.json()) as { user: Record<string, unknown>; profile: Profile };
  assert.ok(!('about' in body.user));
  assert.deepEqual(body.profile, {
    avatarUrl: null,
    about: 'Leo cómics de noche.\nSobre todo fantasía.',
    website: 'https://koma-lector.example/blog',
    instagram: 'https://instagram.com/koma_lector_demo',
    x: 'https://x.com/koma_lector_demo',
    youtube: null,
    tiktok: 'https://www.tiktok.com/@koma.lector',
  });
  const [entry, ...rest] = await auditOf(res);
  assert.equal(rest.length, 0);
  assert.equal(entry?.action, 'user.update_profile');
  assert.deepEqual(Object.keys(entry?.after ?? {}).sort(), ['about', 'instagram', 'tiktok', 'website', 'x']);

  const profile = ((await (await getProfile(user)).json()) as { profile: Profile }).profile;
  assert.deepEqual(profile, body.profile);
  // Repetir lo mismo no escribe en la auditoría.
  const same = await patchMe(user, { displayName, about: 'Leo cómics de noche.\nSobre todo fantasía.' });
  assert.equal(same.status, 200);
  assert.deepEqual(await auditOf(same), []);
});

test('RN-12: PATCH /api/me rechaza «Sobre mí» demasiado largo y redes de otro dominio o sin https (400 por campo)', async () => {
  const user = await createUser('reader');
  const { rows } = await (await db()).query<{ display_name: string }>('SELECT display_name FROM users WHERE id = $1', [user.id]);
  const displayName = rows[0]!.display_name;
  await assertError(await patchMe(user, { displayName, about: 'a'.repeat(501) }), 400, 'VALIDATION_ERROR', 'about');
  await assertError(await patchMe(user, { displayName, about: 'hola\u0000' }), 400, 'VALIDATION_ERROR', 'about');
  await assertError(await patchMe(user, { displayName, instagram: 'https://evil.example/koma' }), 400, 'VALIDATION_ERROR', 'instagram');
  await assertError(await patchMe(user, { displayName, website: 'javascript:alert(1)' }), 400, 'VALIDATION_ERROR', 'website');
  await assertError(await patchMe(user, { displayName, tiktok: 'https://instagram.com/x' }), 400, 'VALIDATION_ERROR', 'tiktok');
  await assertError(await patchMe(user, { displayName, x: 'con espacios no' }), 400, 'VALIDATION_ERROR', 'x');
});

test('Seguridad: GET /api/me/profile exige sesión y no expone el correo', async () => {
  const user = await createUser('reader');
  await assertError(await getProfile(null), 401, 'UNAUTHENTICATED');
  const res = await getProfile(user);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(!text.includes('@'), text);
  const { profile } = JSON.parse(text) as { profile: Record<string, unknown> };
  assert.deepEqual(Object.keys(profile).sort(), ['about', 'avatarUrl', 'instagram', 'tiktok', 'website', 'x', 'youtube']);
});
