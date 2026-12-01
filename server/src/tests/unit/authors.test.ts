import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUTHOR_BIO_MAX, AUTHOR_LINK_MAX, AUTHOR_PAGE_SIZE, PUBLISHER_CREDITS } from '../../config/limits.js';
import { authorSlugBase, checkAuthorLink } from '../../modules/authors/authors.rules.js';
import { authorBody } from '../../modules/authors/authors.schema.js';

// Fichas de autor (1-dic): reglas puras del slug y de los enlaces.

const ok = (field: Parameters<typeof checkAuthorLink>[0], value: string) => {
  const result = checkAuthorLink(field, value);
  assert.ok(result.ok, `${field}: ${value} → ${result.ok ? '' : result.message}`);
  return result.value;
};
const bad = (field: Parameters<typeof checkAuthorLink>[0], value: string) => {
  const result = checkAuthorLink(field, value);
  assert.ok(!result.ok, `${field}: ${value} debería rechazarse`);
  return result.message;
};

test('RN-09: el slug de una ficha sale del nombre, sin acentos, en minúsculas y con «autor» si queda vacío', () => {
  assert.equal(authorSlugBase('Ánima Pérez'), 'anima-perez');
  assert.equal(authorSlugBase('  Ñandú   Çedilla  '), 'nandu-cedilla');
  assert.equal(authorSlugBase('KOMA Original'), 'koma-original');
  assert.equal(authorSlugBase('¡¡!!'), 'autor');
  assert.equal(authorSlugBase('漫画'), 'autor');
  assert.equal(authorSlugBase('a'.repeat(100)).length, 80);
  assert.equal(authorSlugBase(`${'a'.repeat(79)} b`), 'a'.repeat(79), 'sin guion al final tras recortar');
});

test('RN-07: límites de las fichas en config y créditos de la plataforma como editorial', () => {
  assert.equal(AUTHOR_BIO_MAX, 500);
  assert.equal(AUTHOR_LINK_MAX, 200);
  assert.equal(AUTHOR_PAGE_SIZE, 24);
  assert.deepEqual([...PUBLISHER_CREDITS], ['KOMA Original', 'KOMA Originals']);
});

test('Seguridad: los enlaces de una ficha solo admiten https absoluto, sin usuario ni contraseña ni puerto', () => {
  for (const field of ['website', 'instagram', 'x', 'youtube'] as const) {
    for (const value of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'http://instagram.com/koma',
      '//instagram.com/koma',
      'instagram.com/koma',
      'https:instagram.com/koma',
      'https://user:pass@instagram.com/koma',
      'https://user@instagram.com/koma',
      'https://instagram.com:8443/koma',
      'https://instagram.com/ko ma',
      'https://instagram.com/\u0007',
      'https://',
    ]) {
      bad(field, value);
    }
  }
  assert.equal(bad('website', 'https://user:pass@example.com/'), 'El enlace no puede llevar usuario ni contraseña');
  assert.equal(bad('website', 'http://example.com/'), 'Debe ser un enlace completo que empiece por https://');
});

test('Seguridad: cada red solo admite su dominio (con www. o m.), nunca por terminación ni por prefijo', () => {
  for (const value of ['https://instagram.com/koma', 'https://www.instagram.com/koma', 'https://m.instagram.com/koma', 'HTTPS://INSTAGRAM.COM/koma']) ok('instagram', value);
  for (const value of ['https://x.com/koma', 'https://www.x.com/koma', 'https://twitter.com/koma', 'https://m.twitter.com/koma']) ok('x', value);
  for (const value of ['https://youtube.com/@koma', 'https://www.youtube.com/@koma', 'https://m.youtube.com/@koma', 'https://youtu.be/abc']) ok('youtube', value);
  for (const value of [
    'https://instagram.com.evil.tld/koma',
    'https://evilinstagram.com/koma',
    'https://evil.tld/instagram.com',
    'https://instagram.com./koma',
    'https://foo.instagram.com/koma',
    'https://x.com.evil.tld/',
    'https://twitter.com.evil.tld/',
    'https://youtube.com.evil.tld/',
    'https://notyoutu.be/abc',
  ]) {
    const field = value.includes('instagram') ? 'instagram' : value.includes('youtu') ? 'youtube' : 'x';
    bad(field, value);
  }
  assert.equal(bad('instagram', 'https://x.com/koma'), 'El enlace debe ser de instagram.com');
  assert.equal(bad('x', 'https://instagram.com/koma'), 'El enlace debe ser de x.com o twitter.com');
  assert.equal(bad('youtube', 'https://x.com/koma'), 'El enlace debe ser de youtube.com o youtu.be');
  // La web personal admite cualquier dominio https.
  assert.equal(ok('website', 'https://Koma.example/Portfolio'), 'https://koma.example/Portfolio');
});

test('Seguridad: un enlace de más de 200 caracteres se rechaza; el de 200 se admite', () => {
  const prefix = 'https://example.com/';
  ok('website', prefix + 'a'.repeat(AUTHOR_LINK_MAX - prefix.length));
  assert.equal(bad('website', prefix + 'a'.repeat(AUTHOR_LINK_MAX - prefix.length + 1)), `No puede pasar de ${AUTHOR_LINK_MAX} caracteres`);
});

test('RN-07: la bio sigue la regla común de textos (0–500) y "" deja la bio y los enlaces en null', () => {
  const parsed = authorBody.parse({ bio: '  Hola\r\nmundo  ', website: '', instagram: ' https://instagram.com/koma ', x: '', youtube: '' });
  assert.deepEqual(parsed, { bio: 'Hola\nmundo', website: null, instagram: 'https://instagram.com/koma', x: null, youtube: null });
  assert.deepEqual(authorBody.parse({ bio: '   ' }), { bio: null });
  assert.deepEqual(authorBody.parse({}), {});
  assert.ok(authorBody.safeParse({ bio: '🙂'.repeat(AUTHOR_BIO_MAX) }).success);
  assert.ok(!authorBody.safeParse({ bio: '🙂'.repeat(AUTHOR_BIO_MAX + 1) }).success);
  assert.ok(!authorBody.safeParse({ bio: 'con\u0007control' }).success);
  assert.ok(!authorBody.safeParse({ bio: 3 }).success);
  const fields = authorBody.safeParse({ instagram: 'javascript:alert(1)' });
  assert.ok(!fields.success);
  assert.deepEqual(fields.error.issues[0]!.path, ['instagram']);
});
