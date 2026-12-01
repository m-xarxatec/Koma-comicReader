import { AUTHOR_LINK_MAX, SLUG_MAX_LENGTH } from '../../config/limits.js';
import { toSlug } from '../comics/comics.rules.js';

// Reglas puras de las fichas de autor (1-dic): slug y enlaces. Sin BD ni reloj.

// Slug de la ficha, del nombre al crearla (la regla de RN-09 con «autor» como respaldo). No cambia nunca, aunque
// cambie el nombre; el sufijo -2, -3… lo pone nextFreeSlug (comics.rules.ts).
export function authorSlugBase(name: string): string {
  const base = toSlug(name).slice(0, SLUG_MAX_LENGTH).replace(/-+$/, '');
  return base === '' ? 'autor' : base;
}

export const AUTHOR_LINK_FIELDS = ['website', 'instagram', 'x', 'youtube'] as const;
export type AuthorLinkField = (typeof AUTHOR_LINK_FIELDS)[number];

// Dominios de cada red, comparados enteros con el host ya normalizado por URL (minúsculas, punycode): nunca por
// terminación. Valen también con www. y m.
const NETWORKS: Readonly<Record<Exclude<AuthorLinkField, 'website'>, { hosts: readonly string[]; label: string }>> = {
  instagram: { hosts: ['instagram.com'], label: 'instagram.com' },
  x: { hosts: ['x.com', 'twitter.com'], label: 'x.com o twitter.com' },
  youtube: { hosts: ['youtube.com', 'youtu.be'], label: 'youtube.com o youtu.be' },
};
const allowedHosts = (hosts: readonly string[]) => new Set(hosts.flatMap((host) => [host, `www.${host}`, `m.${host}`]));

export type AuthorLinkResult = { ok: true; value: string } | { ok: false; message: string };

const NOT_HTTPS = 'Debe ser un enlace completo que empiece por https://';

// Un enlace de la ficha: URL absoluta https, sin usuario ni contraseña ni puerto, de AUTHOR_LINK_MAX caracteres como
// mucho; las redes, solo con su dominio. Recibe el texto ya recortado y devuelve la URL normalizada (la que se guarda).
export function checkAuthorLink(field: AuthorLinkField, value: string): AuthorLinkResult {
  if ([...value].length > AUTHOR_LINK_MAX) return { ok: false, message: `No puede pasar de ${AUTHOR_LINK_MAX} caracteres` };
  // Sin espacios ni caracteres de control dentro, y con las dos barras escritas (https:dominio no vale).
  if (/[\s\p{Cc}\\]/u.test(value) || !/^https:\/\//i.test(value)) return { ok: false, message: NOT_HTTPS };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, message: NOT_HTTPS };
  }
  if (url.protocol !== 'https:' || url.hostname === '' || url.port !== '') return { ok: false, message: NOT_HTTPS };
  if (url.username !== '' || url.password !== '' || value.slice(8).split('/')[0]!.includes('@')) {
    return { ok: false, message: 'El enlace no puede llevar usuario ni contraseña' };
  }
  if (field !== 'website') {
    const network = NETWORKS[field];
    if (!allowedHosts(network.hosts).has(url.hostname)) return { ok: false, message: `El enlace debe ser de ${network.label}` };
  }
  if ([...url.href].length > AUTHOR_LINK_MAX) return { ok: false, message: `No puede pasar de ${AUTHOR_LINK_MAX} caracteres` };
  return { ok: true, value: url.href };
}
