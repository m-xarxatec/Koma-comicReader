import { checkDemoTarget, type DemoTarget, type DemoTargetInput } from './demo-guard.js';

// Plan puro de `npm run demo:masivo` (sin `env` ni BD: lo importa el test unitario). Todo sale de un PRNG con semilla
// fija, así que dos ejecuciones sobre la misma BD planifican lo mismo. Las fechas van como «días atrás + minutos
// hacia atrás» desde ahora: el script las convierte con `pastDate`, siempre en el pasado.

export const BULK = {
  seed: 20261202,
  accounts: 150,
  premiumRatio: 0.15,
  days: 30,
  reads: 5000,
  comments: 600,
  favorites: 800,
  reports: 60,
  suspended: 3,
} as const;

export const DAY_MS = 86_400_000;

// mulberry32: suficiente para datos de demostración, reproducible y sin dependencias.
export type Rng = () => number;
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (rng: Rng, min: number, max: number): number => min + Math.floor(rng() * (max - min + 1));
const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
function weighted(rng: Rng, weights: readonly number[], total: number): number {
  let r = rng() * total;
  for (const [i, w] of weights.entries()) {
    r -= w;
    if (r < 0) return i;
  }
  return weights.length - 1;
}
// Pesos tipo Zipf en un orden barajado: unas pocas obras se llevan casi todo.
function zipfWeights(rng: Rng, count: number, exponent: number): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const weights = new Array<number>(count).fill(0);
  order.forEach((index, rank) => (weights[index] = 1 / (rank + 1) ** exponent));
  return weights;
}

export function pastDate(now: number, daysAgo: number, minuteOffset: number): Date {
  return new Date(now - daysAgo * DAY_MS - minuteOffset * 60_000);
}

// --- Destino ---

export function parseBulkArgs(args: readonly string[]): { testDb: boolean } {
  let testDb = false;
  for (const arg of args) {
    if (arg === '--bd-test') testDb = true;
    else throw new Error(`Argumento no reconocido: ${arg} (solo --bd-test)`);
  }
  return { testDb };
}

// Las mismas comprobaciones de demo-guard. Con --bd-test solo se acepta la BD de tests local (para probar el script
// contra koma_test, que `npm run test:api` reinicia); nunca otra.
export function checkBulkTarget(input: DemoTargetInput, testDb: boolean): DemoTarget {
  const result = checkDemoTarget(input);
  if (!testDb) return result;
  if (result.ok) return { ok: false, reason: '--bd-test solo admite una BD que termine en _test' };
  if (!result.reason.endsWith('es la BD de tests')) return result;
  const url = new URL(input.DATABASE_URL ?? '');
  return { ok: true, dbHost: url.hostname, dbName: decodeURIComponent(url.pathname.slice(1)) };
}

// --- Cuentas ---

const FIRST_NAMES = ['Lucía', 'Hugo', 'Martina', 'Mateo', 'Sofía', 'Leo', 'Valeria', 'Daniel', 'Paula', 'Álvaro', 'Julia', 'Pablo', 'Carmen', 'Diego', 'Noa', 'Marcos', 'Irene', 'Adrián', 'Elena', 'Javier', 'Claudia', 'Sergio', 'Alba', 'Iker', 'Nerea', 'Raúl', 'Ainhoa', 'Óscar', 'Marta', 'Gonzalo'] as const;
const LAST_NAMES = ['García', 'Martín', 'López', 'Sánchez', 'Romero', 'Navarro', 'Torres', 'Ruiz', 'Gil', 'Serrano', 'Molina', 'Ortega', 'Delgado', 'Castro', 'Vidal', 'Rubio', 'Méndez', 'Iglesias', 'Prieto', 'Herrera'] as const;
const NICKS = ['lectora_nocturna', 'viñetasdelsur', 'tintaycafe', 'elgatolector', 'mangaenmadrid', 'paginaporpagina', 'nubedetinta', 'bocadillos', 'trazofino', 'lunadepapel'] as const;

export interface BulkAccount {
  n: number;
  email: string;
  displayName: string;
  daysAgo: number; // alta: entre 2 y 30 días atrás
  minuteOffset: number;
  premium: boolean;
}

export function bulkAccounts(rng: Rng): BulkAccount[] {
  const premiumCount = Math.round(BULK.accounts * BULK.premiumRatio);
  const premiumSet = new Set<number>();
  while (premiumSet.size < premiumCount) premiumSet.add(int(rng, 1, BULK.accounts - 20)); // las últimas, sin premium
  return Array.from({ length: BULK.accounts }, (_, i) => {
    const n = i + 1;
    const style = rng();
    const first = pick(rng, FIRST_NAMES);
    const last = pick(rng, LAST_NAMES);
    const displayName = style < 0.55 ? `${first} ${last}` : style < 0.8 ? `${first} ${last[0]}.` : `${pick(rng, NICKS)}${n}`;
    return { n, email: `masivo${n}@demo.test`, displayName, daysAgo: int(rng, 2, BULK.days), minuteOffset: int(rng, 0, 1439), premium: premiumSet.has(n) };
  });
}

// --- Lecturas (RN-21: viñeta máxima) ---

export interface ChapterInfo {
  comicIndex: number;
  number: number;
  panels: number;
  ageDays: number; // días completos desde la publicación
}
export interface PlannedRead {
  account: number; // índice en bulkAccounts
  chapter: number; // índice en la lista de capítulos
  daysAgo: number;
  minuteOffset: number;
  lastPanel: number;
}

export function planReads(rng: Rng, accounts: readonly BulkAccount[], chapters: readonly ChapterInfo[], target: number): PlannedRead[] {
  const comicCount = Math.max(0, ...chapters.map((c) => c.comicIndex + 1));
  const comicWeights = zipfWeights(rng, comicCount, 1.2);
  const weights = chapters.map((c) => (c.ageDays >= 2 && c.panels > 0 ? comicWeights[c.comicIndex]! / c.number ** 0.6 : 0));
  const total = weights.reduce((s, w) => s + w, 0);
  const activity = accounts.map(() => 0.3 + rng() ** 2 * 3); // unos pocos leen muchísimo
  const activityTotal = activity.reduce((s, w) => s + w, 0);
  const reads: PlannedRead[] = [];
  if (total === 0) return reads;
  const seen = new Set<string>();
  for (let tries = 0; reads.length < target && tries < target * 10; tries++) {
    const chapter = weighted(rng, weights, total);
    const account = weighted(rng, activity, activityTotal);
    const key = `${account}:${chapter}`;
    const maxDays = Math.min(BULK.days, chapters[chapter]!.ageDays - 1, accounts[account]!.daysAgo - 1);
    if (seen.has(key) || maxDays < 1) continue;
    seen.add(key);
    const panels = chapters[chapter]!.panels;
    const finished = rng() < 0.7;
    reads.push({ account, chapter, daysAgo: int(rng, 1, maxDays), minuteOffset: int(rng, 0, 1439), lastPanel: finished ? panels : int(rng, 1, panels) });
  }
  return reads;
}

// --- Comentarios (RN-11) ---

export type Tone = 'positive' | 'neutral' | 'negative';
const COMMENT_PARTS: Record<Tone, { lead: readonly string[]; tail: readonly string[] }> = {
  positive: {
    lead: ['Qué viñeta tan bonita', 'Me encanta cómo está dibujado esto', 'Este momento me ha puesto la piel de gallina', 'Por fin pasa algo', 'El color de esta página es precioso', 'Me ha hecho reír en voz alta', 'Qué bien escrito está el diálogo', 'Esta expresión lo dice todo', 'Gran giro', 'Lo mejor del capítulo hasta ahora'],
    tail: ['.', ', sigo leyendo.', ', ojalá salga pronto el siguiente.', '. Diez de diez.', ', se nota el cariño.', ' :)', ', me lo guardo en favoritos.', '. Qué ganas de más.'],
  },
  neutral: {
    lead: ['¿Alguien sabe quién es el de la izquierda?', 'Creo que esto conecta con el primer capítulo', 'Releyendo para no perderme detalles', 'No me queda claro dónde están ahora', 'Apunto la fecha del cartel por si importa luego', 'Interesante cambio de escenario', 'Teoría: el narrador miente', 'Me recuerda a un cuento que leí de pequeño', 'Esto va a tener consecuencias', 'Primera vez que comento por aquí'],
    tail: ['.', ', a ver qué pasa.', '. ¿Qué opináis?', ', ya veremos.', '...', ', lo dejo aquí apuntado.'],
  },
  negative: {
    lead: ['Este capítulo se me ha hecho algo lento', 'El diálogo de esta viñeta queda un poco forzado', 'Cuesta leer el texto sobre este fondo', 'La transición desde la página anterior es confusa', 'Esperaba más de este momento', 'El cambio de estilo aquí no termina de encajar', 'Siento que esta escena se repite', 'El personaje actúa sin mucha lógica aquí', 'Le falta un poco de contexto a esta parte', 'El ritmo baja bastante en esta zona'],
    tail: ['.', ', aunque la historia me sigue gustando.', ', ojalá mejore en el siguiente.', '. Lo digo con cariño.', ', pero el dibujo compensa.', '. Una crítica constructiva.'],
  },
};

export interface PlannedComment {
  read: number; // índice en planReads
  position: number;
  minutesAfterRead: number;
  tone: Tone;
  body: string;
}

export function planComments(rng: Rng, reads: readonly PlannedRead[], target: number): PlannedComment[] {
  if (reads.length === 0) return [];
  return Array.from({ length: target }, () => {
    const read = Math.floor(rng() * reads.length);
    const r = rng();
    const tone: Tone = r < 0.55 ? 'positive' : r < 0.8 ? 'neutral' : 'negative';
    const parts = COMMENT_PARTS[tone];
    return { read, position: int(rng, 1, reads[read]!.lastPanel), minutesAfterRead: int(rng, 1, 60), tone, body: pick(rng, parts.lead) + pick(rng, parts.tail) };
  });
}

// --- Favoritos ---

export interface PlannedFavorite {
  account: number;
  target: number; // índice en la lista de obras, autores o ilustraciones
  daysAgo: number;
  minuteOffset: number;
}
export interface FavoritePlan {
  comics: PlannedFavorite[];
  authors: PlannedFavorite[];
  illustrations: PlannedFavorite[];
}

export function planFavorites(rng: Rng, accounts: readonly BulkAccount[], counts: { comics: number; authors: number; illustrations: number }, target: number): FavoritePlan {
  const share = counts.illustrations > 0 ? { comics: 0.5, authors: 0.2, illustrations: 0.3 } : { comics: 0.7, authors: 0.3, illustrations: 0 };
  const build = (count: number, wanted: number): PlannedFavorite[] => {
    const out: PlannedFavorite[] = [];
    if (count === 0) return out;
    const weights = zipfWeights(rng, count, 0.9);
    const total = weights.reduce((s, w) => s + w, 0);
    const seen = new Set<string>();
    for (let tries = 0; out.length < Math.min(wanted, count * accounts.length) && tries < wanted * 20; tries++) {
      const account = Math.floor(rng() * accounts.length);
      const t = weighted(rng, weights, total);
      if (seen.has(`${account}:${t}`)) continue;
      seen.add(`${account}:${t}`);
      out.push({ account, target: t, daysAgo: int(rng, 1, accounts[account]!.daysAgo - 1), minuteOffset: int(rng, 0, 1439) });
    }
    return out;
  };
  return {
    comics: build(counts.comics, Math.round(target * share.comics)),
    authors: build(counts.authors, Math.round(target * share.authors)),
    illustrations: build(counts.illustrations, Math.round(target * share.illustrations)),
  };
}

// --- Reportes ---

export type ReportType = 'comment' | 'comic' | 'illustration';
export type ReportReason = 'spam' | 'offensive' | 'inappropriate' | 'copyright' | 'other';
export type ReportStatus = 'pending' | 'resolved' | 'dismissed';
const REPORT_DETAILS = ['Parece publicidad repetida.', 'Creo que este dibujo ya circulaba con otra firma.', 'Destripa el final sin avisar.', 'El tono no es adecuado para todos los públicos.', 'Comentario repetido varias veces.', 'No estoy seguro, que lo revise alguien.'] as const;
const REASONS: readonly ReportReason[] = ['spam', 'offensive', 'inappropriate', 'copyright', 'other'];

export interface PlannedReport {
  account: number;
  type: ReportType;
  target: number; // índice en la lista de comentarios creados, obras o ilustraciones
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  daysAgo: number;
  minuteOffset: number;
  reviewMinutes: number; // tras la creación, si no está pendiente (menos de un día: sigue en el pasado)
}

export function planReports(rng: Rng, accounts: readonly BulkAccount[], counts: { comments: number; comics: number; illustrations: number }, target: number): PlannedReport[] {
  const types: ReportType[] = (['comment', 'comic', 'illustration'] as const).filter((t) => (t === 'comment' ? counts.comments : t === 'comic' ? counts.comics : counts.illustrations) > 0);
  const out: PlannedReport[] = [];
  const seen = new Set<string>();
  for (let tries = 0; out.length < target && tries < target * 50 && types.length > 0; tries++) {
    const type = types[out.length % types.length]!;
    const count = type === 'comment' ? counts.comments : type === 'comic' ? counts.comics : counts.illustrations;
    const account = Math.floor(rng() * accounts.length);
    const t = Math.floor(rng() * count);
    if (seen.has(`${account}:${type}:${t}`)) continue;
    seen.add(`${account}:${type}:${t}`);
    const s = rng();
    const reason = type === 'comment' ? pick(rng, ['spam', 'offensive', 'other'] as const) : pick(rng, REASONS);
    out.push({
      account,
      type,
      target: t,
      reason,
      details: rng() < 0.6 ? pick(rng, REPORT_DETAILS) : null,
      status: s < 0.5 ? 'pending' : s < 0.8 ? 'resolved' : 'dismissed',
      daysAgo: int(rng, 1, accounts[account]!.daysAgo - 1),
      minuteOffset: int(rng, 600, 1439),
      reviewMinutes: int(rng, 30, 540),
    });
  }
  return out;
}

// --- Solicitudes de autor (migración 015) ---

export interface RequestSpec {
  artistName: string;
  motivation: string;
  portfolioUrl: string | null;
  comicTitle: string;
  synopsis: string;
  samples: number;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
}

const req = (artistName: string, comicTitle: string, synopsis: string, samples: number, status: RequestSpec['status'], rejectionReason: string | null = null): RequestSpec => ({
  artistName,
  motivation: `Llevo años dibujando por mi cuenta y quiero publicar «${comicTitle}» por capítulos en Koma.`,
  portfolioUrl: samples > 1 ? `https://portfolio.example/${artistName.toLowerCase().replace(/[^a-z]+/g, '-')}` : null,
  comicTitle,
  synopsis,
  samples,
  status,
  rejectionReason,
});

// Texto de cada página de muestra: demo-png.ts solo pinta A B C D O P R T, dígitos y espacio.
// «A 3 / P 2» = solicitud 3, página 2.
export function sampleLabels(requestIndex: number, page: number): string[] {
  return [`A ${requestIndex + 1}`, `P ${page}`];
}

export const REQUEST_SPECS: readonly RequestSpec[] = [
  req('Tinta Norte', 'El último tranvía', 'Un conductor de tranvía descubre que su línea no aparece en ningún mapa.', 3, 'pending'),
  req('Marea Studio', 'Sal y escamas', 'Una pescadora firma un trato con una sirena para salvar su barca.', 2, 'pending'),
  req('Gris Perla', 'Ciudad de papel', 'Los edificios de una ciudad se doblan cada noche como origami.', 1, 'pending'),
  req('Rotulador Azul', 'Recreo infinito', 'Un patio de colegio donde el recreo nunca termina.', 2, 'pending'),
  req('Lápiz Duro', 'Guardianes del huerto', 'Tres abuelos defienden su huerto de una plaga muy organizada.', 1, 'pending'),
  req('Nube Roja', 'Mensajes en botellas', 'Una cartera recibe cartas escritas desde el futuro.', 3, 'pending'),
  req('Trazo Libre', 'La biblioteca hueca', 'Cada libro prestado deja un hueco en la memoria de quien lo devuelve.', 2, 'pending'),
  req('Papel Kraft', 'Vecinos del quinto', 'Una comunidad de vecinos con un secreto en el ascensor.', 1, 'pending'),
  req('Acuarela Sur', 'Verano en Cádiz', 'Dos primas pasan su último verano juntas antes de separarse.', 3, 'approved'),
  req('Plumilla Fina', 'Robots de barrio', 'Un taller de reparación de robots en un barrio de Valencia.', 2, 'approved'),
  req('Grafito Ocho', 'Noches de faro', 'Un faro abandonado que vuelve a encenderse cada luna llena.', 2, 'approved'),
  req('Boceto Rápido', 'Proyecto sin título', 'Todavía no tengo clara la historia.', 1, 'rejected', 'La muestra es demasiado breve para valorar la obra; envía al menos dos páginas terminadas.'),
  req('Fanart Total', 'Héroes famosos', 'Mis versiones de personajes de series conocidas.', 2, 'rejected', 'Koma solo publica obras originales: los personajes de terceros no están permitidos.'),
  req('Garabato Feliz', 'Mi gato', 'Tiras sueltas sobre mi gato.', 1, 'rejected', 'Las páginas no se leen bien a ese tamaño; revisa la resolución y vuelve a enviarla.'),
];
// Las cuentas que envían solicitudes y las suspendidas, por número masivoN (sin premium, fuera de las anteriores).
export const REQUEST_ACCOUNT_FROM = 131;
export const SUSPENDED_ACCOUNTS: readonly number[] = [146, 148, 150];

// --- Antedatar las obras importadas hoy (sin auditoría: datos de demo) ---

export const BACKDATE = { days: 45, minLastDays: 3, recentDays: 2 } as const;
const MIN_PER_DAY = 1440;
export interface BackdatedComic {
  comicMinutesAgo: number; // alta de la obra (comics.created_at)
  chapterMinutesAgo: number[]; // publicación de cada capítulo en orden de número, estrictamente decreciente
}

// Cada obra: último capítulo entre 3 y 20 días atrás, primero hasta 45 días atrás, alta de la obra antes del primero.
export function planBackdate(rng: Rng, chapterCounts: readonly number[]): BackdatedComic[] {
  const maxMin = BACKDATE.days * MIN_PER_DAY - 600;
  return chapterCounts.map((n) => {
    const last = int(rng, BACKDATE.minLastDays * MIN_PER_DAY, 20 * MIN_PER_DAY);
    const first = n <= 1 ? last : Math.max(last + n, int(rng, Math.min(maxMin, last + n * 120), maxMin));
    const chapterMinutesAgo = Array.from({ length: n }, (_, i) => (n <= 1 ? last : Math.round(first - ((first - last) * i) / (n - 1))));
    for (let i = 1; i < n; i++) if (chapterMinutesAgo[i]! >= chapterMinutesAgo[i - 1]!) chapterMinutesAgo[i] = chapterMinutesAgo[i - 1]! - 1;
    return { comicMinutesAgo: Math.min(BACKDATE.days * MIN_PER_DAY, first + int(rng, 10, 600)), chapterMinutesAgo };
  });
}

// full: ejecución en limpio · complete: cuentas sin lecturas (antedatar + lecturas + comentarios) · skip: no tocar nada.
export type BulkMode = 'full' | 'complete' | 'skip';
export function bulkMode(state: { accounts: number; reads: number }): BulkMode {
  if (state.accounts === 0) return 'full';
  return state.reads === 0 ? 'complete' : 'skip';
}
