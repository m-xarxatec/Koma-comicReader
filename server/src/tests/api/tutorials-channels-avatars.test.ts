import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { paths } from '../../config/paths.js';
import { startTestServer } from './helpers.js';

// /tutoriales (CU-42): cada tarjeta de «Canales recomendados» lleva el avatar del canal servido en local (demo sin internet, CSP sin imágenes externas).
const srv = startTestServer();

test('CU-42: cada tarjeta de canal lleva su avatar local en /icons/channels/ y el archivo existe', async () => {
  const html = await (await fetch(`${srv.baseUrl}/tutoriales`)).text();
  const cards = [...html.matchAll(/<a class="tutorials-channels__link"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1] ?? '');
  const handles = ['JakoDelBueno', 'ProkoTV', 'edgardoodles', 'superani', 'pikat'];
  assert.equal(cards.length, handles.length);
  handles.forEach((h, i) => {
    const src = `/icons/channels/${h.toLowerCase()}.webp`;
    const img = cards[i]?.match(/<img [^>]*>/)?.[0] ?? '';
    assert.ok(img.includes(`src="${src}"`), h);
    assert.ok(img.includes('alt=""') && img.includes('loading="lazy"'), h);
    assert.ok(/width="\d+"/.test(img) && /height="\d+"/.test(img), h);
    assert.ok(existsSync(path.join(paths.publicDir, src)), `existe ${src}`);
  });
});
