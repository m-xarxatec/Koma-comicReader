import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { paths } from '../../config/paths.js';

// Portada (1-dic): la portada de las obras se integra en el hero como la mascota, sin caja, y «Accesos rápidos» solo se
// ve desde 64rem, donde no hay navegación móvil. Se leen las hojas como texto, sin comentarios.

const styles = (...parts: string[]) =>
  readFileSync(path.join(paths.publicDir, 'styles', ...parts), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

interface Rule {
  media: string | null; // el @media que la envuelve; null, de primer nivel
  selector: string;
  body: string;
}

function rules(css: string, media: string | null = null): Rule[] {
  const found: Rule[] = [];
  let at = 0;
  for (;;) {
    const open = css.indexOf('{', at);
    if (open === -1) return found;
    const selector = css.slice(at, open).trim();
    let depth = 1;
    let close = open + 1;
    for (; depth > 0 && close < css.length; close++) {
      if (css[close] === '{') depth++;
      else if (css[close] === '}') depth--;
    }
    const body = css.slice(open + 1, close - 1);
    if (selector.startsWith('@media')) found.push(...rules(body, selector));
    else for (const one of selector.split(',')) found.push({ media, selector: one.trim(), body }); // una por selector de la lista
    at = close;
  }
}

const hero = rules(styles('components', 'hero.css'));
const homeCover = rules(styles('components', 'home-cover.css'));
const quickLinks = rules(styles('components', 'quick-links.css'));
const body = (list: readonly Rule[], selector: string, media: string | null = null) =>
  list.filter((rule) => rule.selector === selector && rule.media === media).map((rule) => rule.body).join(';');

test('Seguridad: (hero) la portada de la obra y su columna no pintan fondo: se ve el degradado del hero, como con la mascota', () => {
  const image = [...hero, ...homeCover].filter((rule) => rule.selector.includes('.home-cover__image') && !rule.selector.includes('::'));
  assert.ok(image.length > 0);
  for (const rule of image) assert.doesNotMatch(rule.body, /background/, rule.selector);
  for (const rule of hero.filter((candidate) => /^\.hero__art(\.home-cover)?$/.test(candidate.selector))) {
    assert.doesNotMatch(rule.body, /background/, rule.selector);
  }
});

test('Seguridad: (hero) la portada se ve entera y flotando: sin recortar, con esquinas redondeadas y sombra de variables.css', () => {
  const image = body(hero, '.hero__art .home-cover__image');
  assert.match(image, /max-width:\s*[^;]*var\(--home-hero-cover-/);
  assert.match(image, /max-height:\s*[^;]*var\(--home-hero-cover-/);
  assert.doesNotMatch(image, /object-fit:\s*cover/);
  assert.match(image, /border-radius:\s*var\(--/);
  assert.match(image, /box-shadow:\s*var\(--shadow-home-hero-cover\)/);
  assert.match(styles('variables.css'), /--shadow-home-hero-cover:/);
});

test('Seguridad: (hero) la inicial de reserva no asoma detrás de la portada; sin imagen, sigue saliendo', () => {
  assert.match(body(hero, '.hero__art:has(.home-cover__image)::before'), /display:\s*none/);
  assert.match(body(homeCover, '.home-cover::before'), /content:\s*attr\(data-letter\)/);
});

test('Seguridad: (CSS) «Accesos rápidos» queda oculto por debajo de 64rem, donde existe la navegación móvil', () => {
  assert.match(body(quickLinks, '.quick-links'), /display:\s*none/);
  assert.match(body(quickLinks, '.quick-links', '@media (min-width: 64rem)'), /display:\s*grid/);
  assert.match(body(rules(styles('components', 'mobile-nav.css')), '.mobile-nav', '@media (min-width: 64rem)'), /display:\s*none/);
  assert.equal(quickLinks.filter((rule) => rule.media?.includes('40rem')).length, 0, 'sin reglas para anchos en los que no se ve');
});
