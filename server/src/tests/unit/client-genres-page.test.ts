import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { paths } from '../../config/paths.js';

// /generos (genre-grid--all): baldosas más grandes con tokens propios; la portada conserva los suyos.

const css = readFileSync(path.join(paths.publicDir, 'styles', 'components', 'genres.css'), 'utf8');

function block(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  assert.ok(start >= 0, `falta la regla ${selector}`);
  return css.slice(start, css.indexOf('}', start));
}

test('Seguridad: (CSS) /generos usa tokens propios de altura y texto y la portada conserva los suyos', () => {
  const all = block('.genre-grid--all .genre-tile');
  assert.match(all, /min-height:[^;]*var\(--genre-grid-tile-min-height\)/);
  assert.match(all, /font-size:\s*var\(--genre-grid-font-size\)/);
  const base = block('.genre-tile');
  assert.match(base, /var\(--home-genre-min-height\)/);
  assert.match(base, /font-size:\s*var\(--font-size-home-genre\)/);
});
