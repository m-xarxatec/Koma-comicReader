// Estas constantes duplican explícitamente el contrato de GET /api/comics.
export const CATALOG_QUERY_MAX_LENGTH = 100;
export const CATALOG_MAX_TAGS = 10;
export const CATALOG_PAGE_SIZE = 24;

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function queryProblem(q: string): string | null {
  const value = q.trim();
  // Como zod 4 en el servidor: cuenta puntos de código, no unidades UTF-16 (un emoji cuenta 1, no 2).
  if (Array.from(value).length > CATALOG_QUERY_MAX_LENGTH) return `La búsqueda no puede pasar de ${CATALOG_QUERY_MAX_LENGTH} caracteres`;
  if (value.includes('\u0000')) return 'La búsqueda contiene caracteres no válidos';
  return null;
}

export function tagsProblem(tags: string): string | null {
  if (tags === '') return null;
  const unique = new Set(tags.split(','));
  if ([...unique].some((slug) => !SLUG_PATTERN.test(slug))) return 'Etiqueta no válida';
  if (unique.size > CATALOG_MAX_TAGS) return `Puedes combinar como mucho ${CATALOG_MAX_TAGS} etiquetas`;
  return null;
}

export function readCatalogState(search: URLSearchParams): { q: string; tags: string[]; page: number } {
  const q = (search.get('q') ?? '').trim();
  const tagValues = search.getAll('tags');
  const tags = tagValues.length === 0 || (tagValues.length === 1 && tagValues[0] === '')
    ? []
    : [...new Set(tagValues.flatMap((value) => value.split(',')))];
  const pageValue = Number(search.get('page') ?? '1');
  const page = Number.isSafeInteger(pageValue) && pageValue >= 1 ? pageValue : 1;
  return { q, tags, page };
}

// Enlace al catálogo con esas etiquetas.
export function catalogHref(tags: readonly string[]): string {
  return `/catalogo${catalogQueryString({ q: '', tags, page: 1 })}`;
}

// ¿Quedan páginas por pedir? Por páginas y no por obras pintadas: si se retira una, no se piden páginas vacías sin fin.
// También en /novedades, con su tamaño de página.
export function hasMorePages(page: number, total: number, pageSize: number = CATALOG_PAGE_SIZE): boolean {
  return page * pageSize < total;
}

// Añade los elementos nuevos sin repetir ninguno (por su clave): si se publica una obra entre dos páginas, la siguiente
// trae repetidas. En /novedades la clave es el slug de la obra de cada tarjeta.
export function mergeBy<T>(shown: readonly T[], incoming: readonly T[], key: (item: T) => string): { all: T[]; added: T[] } {
  const seen = new Set(shown.map(key));
  const added: T[] = [];
  for (const item of incoming) {
    if (seen.has(key(item))) continue;
    seen.add(key(item));
    added.push(item);
  }
  return { all: [...shown, ...added], added };
}

export function mergeBySlug<T extends { slug: string }>(shown: readonly T[], incoming: readonly T[]): { all: T[]; added: T[] } {
  return mergeBy(shown, incoming, (item) => item.slug);
}

export function countLabel(total: number): string {
  return `${total} ${total === 1 ? 'obra' : 'obras'}`;
}

// El total puede bajar mientras se mira (una obra retirada): nunca dice «60 de 59».
export function progressLabel(shown: number, total: number): string {
  return `Mostrando ${shown} de ${Math.max(shown, total)}`;
}

export function catalogQueryString(state: { q: string; tags: readonly string[]; page: number }): string {
  const query = new URLSearchParams();
  if (state.q) query.set('q', state.q);
  if (state.tags.length > 0) query.set('tags', state.tags.join(','));
  if (state.page !== 1) query.set('page', String(state.page));
  const value = query.toString();
  return value ? `?${value}` : '';
}

// Géneros visibles con el filtro plegado (pulido, 2-dic).
export const CATALOG_GENRES_FOLDED = 4;

// Primero los marcados (todos, aunque pasen del límite), luego el resto en el orden de la API hasta `limit`.
export function foldGenres<T extends { slug: string }>(genres: readonly T[], checked: readonly string[], limit: number): { visible: T[]; hidden: T[] } {
  const marked = genres.filter((genre) => checked.includes(genre.slug));
  const rest = genres.filter((genre) => !checked.includes(genre.slug));
  const free = Math.max(0, limit - marked.length);
  return { visible: [...marked, ...rest.slice(0, free)], hidden: rest.slice(free) };
}
