import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestServer } from './helpers.js';

// /tutoriales (CU-42): sección estática «Canales recomendados» con enlaces externos que no filtran window.opener.
const srv = startTestServer();

test('Seguridad: (CU-42) /tutoriales muestra «Canales recomendados» con 5 enlaces a YouTube y rel noopener', async () => {
  const html = await (await fetch(`${srv.baseUrl}/tutoriales`)).text();
  assert.match(html, /<section class="tutorials-channels"[^>]*>\s*<h2[^>]*>Canales recomendados<\/h2>/);
  const handles = ['JakoDelBueno', 'ProkoTV', 'edgardoodles', 'superani', 'pikat'];
  const links = [...html.matchAll(/<a class="tutorials-channels__link"([^>]*)>/g)].map((m) => m[1] ?? '');
  assert.equal(links.length, handles.length);
  handles.forEach((h, i) => {
    assert.ok(links[i]?.includes(`href="https://www.youtube.com/@${h}"`), h);
    assert.ok(links[i]?.includes('target="_blank"'), h);
    assert.ok(links[i]?.includes('rel="noopener noreferrer"'), h);
    assert.ok(html.includes(`>@${h}</span>`), `handle visible ${h}`);
  });
});
