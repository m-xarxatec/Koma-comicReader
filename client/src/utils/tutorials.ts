// Direcciones de los reproductores de /tutoriales (CU-42; contrato del bloque 6, D12 y D13) y búsqueda de la página
// (2-dic). Funciones puras: las prueban tests/unit/client-tutorials.test.ts y client-page-search.test.ts.

// Id de un vídeo de YouTube. Repite YOUTUBE_ID_PATTERN de server/src/config/tutorials.ts (el test compara los dos).
export const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

// Único origen que la CSP admite en un marco (frame-src): el reproductor de YouTube sin cookies (D12).
const EMBED_BASE = 'https://www.youtube-nocookie.com/embed/';

// El id llega de la API, pero se valida otra vez aquí: nunca se monta una URL con un valor sin comprobar.
export function embedUrl(id: string): string | null {
  return YOUTUBE_ID_PATTERN.test(id) ? `${EMBED_BASE}${id}` : null;
}

// Respaldo local (D13): el archivo que sirve GET /videos/:file.
export function localVideoUrl(id: string): string | null {
  return YOUTUBE_ID_PATTERN.test(id) ? `/videos/${id}.mp4` : null;
}

// El mismo reproductor, para el visor (712e119): se crea al pulsar «Ver tutorial», así que empieza solo.
// playsinline evita que iOS lo pase a pantalla completa. frame-src no cambia: la query no cuenta para la CSP.
export function autoplayEmbedUrl(id: string): string | null {
  const url = embedUrl(id);
  return url === null ? null : `${url}?autoplay=1&playsinline=1`;
}

// Portada de cada tarjeta: client/public/icons/tutorials/<id>.webp, 640 × 360 (la genera /anadir-video; un test
// comprueba que cada vídeo de la lista tiene la suya).
export function coverUrl(id: string): string | null {
  return YOUTUBE_ID_PATTERN.test(id) ? `/icons/tutorials/${id}.webp` : null;
}

// Solo la primera portada cae siempre en la primera pantalla (client/CLAUDE.md): las demás, con carga diferida.
export const coverLoading = (index: number): 'eager' | 'lazy' => (index === 0 ? 'eager' : 'lazy');

// --- Búsqueda (buscador de la cabecera): su estado vive en la URL (/tutoriales?q=…) y filtra en la propia página ---

export const readTutorialsQuery = (search: URLSearchParams) => (search.get('q') ?? '').trim();

export function tutorialsHref(q: string): string {
  const value = q.trim();
  return value === '' ? '/tutoriales' : `/tutoriales?${new URLSearchParams({ q: value }).toString()}`;
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Todas las palabras, en el título o en la descripción; sin ninguna, coincide siempre.
export function tutorialMatches(tutorial: { title: string; description: string }, q: string): boolean {
  const text = plain(`${tutorial.title} ${tutorial.description}`);
  return plain(q).split(/\s+/u).every((word) => text.includes(word));
}

export function tutorialsStatus(shown: number, total: number, q: string): string {
  if (total === 0) return 'Todavía no hay tutoriales. Vuelve pronto.';
  if (q === '') return '';
  if (shown === 0) return `No hay tutoriales para «${q}».`;
  return `${shown} ${shown === 1 ? 'tutorial' : 'tutoriales'} para «${q}».`;
}
