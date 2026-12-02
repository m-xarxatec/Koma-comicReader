import type { AuthorInput, AuthorKind, AuthorLinks } from '../services/authors.js';
import { textProblem, type Rules } from './validate.js';

// Fichas de autor (1-dic): reglas puras, sin DOM. El servidor es la fuente de verdad: se duplican de forma explícita
// config/limits.ts y modules/authors/authors.rules.ts, y tests/unit/client-authors.test.ts comprueba que dan lo mismo.

export const AUTHOR_BIO_MAX = 500;
export const AUTHOR_LINK_MAX = 200;
export const AUTHOR_PAGE_SIZE = 24;

export const AUTHOR_LINK_FIELDS = ['website', 'instagram', 'x', 'youtube'] as const;
export type AuthorLinkField = (typeof AUTHOR_LINK_FIELDS)[number];
export const AUTHOR_LINK_LABELS: Readonly<Record<AuthorLinkField, string>> = { website: 'Web', instagram: 'Instagram', x: 'X', youtube: 'YouTube' };
// Perfil de cada cuenta (2-dic): las mismas redes más TikTok (PROFILE_LINK_FIELDS de authors.rules.ts).
export const PROFILE_LINK_FIELDS = [...AUTHOR_LINK_FIELDS, 'tiktok'] as const;
export type ProfileLinkField = (typeof PROFILE_LINK_FIELDS)[number];
export const PROFILE_LINK_LABELS: Readonly<Record<ProfileLinkField, string>> = { ...AUTHOR_LINK_LABELS, tiktok: 'TikTok' };

// Dominios de cada red, enteros; valen también con www. y m.
const NETWORKS: Readonly<Record<Exclude<ProfileLinkField, 'website'>, { hosts: readonly string[]; label: string }>> = {
  instagram: { hosts: ['instagram.com'], label: 'instagram.com' },
  x: { hosts: ['x.com', 'twitter.com'], label: 'x.com o twitter.com' },
  youtube: { hosts: ['youtube.com', 'youtu.be'], label: 'youtube.com o youtu.be' },
  tiktok: { hosts: ['tiktok.com'], label: 'tiktok.com' },
};

const NOT_HTTPS = 'Debe ser un enlace completo que empiece por https://';
const TOO_LONG = `No puede pasar de ${AUTHOR_LINK_MAX} caracteres`;

function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export const authorBioProblem = (value: string) => textProblem(value, { min: 0, max: AUTHOR_BIO_MAX, multiline: true });

// Mismos mensajes que checkAuthorLink del servidor. Vacío: el enlace se borra.
export function authorLinkProblem(field: ProfileLinkField, raw: string): string | null {
  const value = raw.trim();
  if (value === '') return null;
  if ([...value].length > AUTHOR_LINK_MAX) return TOO_LONG;
  if (/[\s\p{Cc}\\]/u.test(value) || !/^https:\/\//i.test(value)) return NOT_HTTPS;
  const url = parseUrl(value);
  if (!url || url.protocol !== 'https:' || url.hostname === '' || url.port !== '') return NOT_HTTPS;
  if (url.username !== '' || url.password !== '' || (value.slice(8).split('/')[0] ?? '').includes('@')) {
    return 'El enlace no puede llevar usuario ni contraseña';
  }
  if (field !== 'website') {
    const { hosts, label } = NETWORKS[field];
    if (!hosts.some((host) => [host, `www.${host}`, `m.${host}`].includes(url.hostname))) return `El enlace debe ser de ${label}`;
  }
  return [...url.href].length > AUTHOR_LINK_MAX ? TOO_LONG : null;
}

// Perfil (2-dic): como authorLinkProblem, pero una red acepta también su handle («@nombre»), como handleToUrl del servidor.
const HANDLE = /^@?[A-Za-z0-9._-]{1,50}$/;
export function profileLinkProblem(field: ProfileLinkField, raw: string): string | null {
  const value = raw.trim();
  if (field !== 'website' && HANDLE.test(value)) return null;
  return authorLinkProblem(field, value);
}

// Reglas de bindForm de los dos formularios (/perfil y /admin).
export const AUTHOR_RULES: Rules = {
  bio: authorBioProblem,
  website: (value) => authorLinkProblem('website', value),
  instagram: (value) => authorLinkProblem('instagram', value),
  x: (value) => authorLinkProblem('x', value),
  youtube: (value) => authorLinkProblem('youtube', value),
};

export function authorInput(values: Readonly<Record<string, string>>): AuthorInput {
  return {
    bio: values['bio'] ?? '',
    website: values['website'] ?? '',
    instagram: values['instagram'] ?? '',
    x: values['x'] ?? '',
    youtube: values['youtube'] ?? '',
  };
}

// Los enlaces que se pintan: el servidor ya los comprobó; aquí se vuelve a exigir https antes de ponerlos en un href.
export function authorLinks(links: AuthorLinks): { field: AuthorLinkField; label: string; href: string }[] {
  return AUTHOR_LINK_FIELDS.flatMap((field) => {
    const href = links[field];
    return href && parseUrl(href)?.protocol === 'https:' ? [{ field, label: AUTHOR_LINK_LABELS[field], href }] : [];
  });
}

export const authorHref = (slug: string) => `/autores/${encodeURIComponent(slug)}`;
export const authorKindLabel = (kind: AuthorKind) => (kind === 'publisher' ? 'Editorial' : 'Autor');
export const authorInitial = (name: string) => ([...name.trim()][0] ?? 'K').toLocaleUpperCase('es');
