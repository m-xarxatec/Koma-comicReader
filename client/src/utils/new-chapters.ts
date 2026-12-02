// «Nuevos capítulos» (portada y /novedades, 1-dic): funciones puras de la tarjeta de capítulo; el DOM está en
// components/chapter-card.ts. Las constantes duplican explícitamente el contrato de GET /api/new-chapters.

// Tarjetas de la portada: las primeras de la primera página.
export const HOME_NEW_CHAPTERS = 6;
export const NEW_CHAPTERS_PAGE_SIZE = 24;

const TIME_ZONE = 'Europe/Madrid';
const DAY_MS = 86_400_000;
// Hasta 6 días se dice «hace N días»; desde 7, la fecha.
const RELATIVE_DAYS = 7;

// «Capítulo 4 · Título»; solo «Capítulo 4» si el título es el predeterminado (no se repite). Los demás capítulos del mismo
// día, entre paréntesis para no confundirlos con el título: «Capítulo 4 · El regreso (y 3 más)».
export function chapterLine(number: number, title: string, moreSameDay: number): string {
  const base = `Capítulo ${number}`;
  const clean = title.trim();
  const line = clean === '' || clean === base ? base : `${base} · ${clean}`;
  return moreSameDay > 0 ? `${line} (y ${moreSameDay} más)` : line;
}

const dayParts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const shortDate = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric' });

// Número de día del calendario de Madrid: no depende de la hora ni del cambio de hora.
function madridDay(date: Date): number {
  const parts = new Map(dayParts.formatToParts(date).map((part) => [part.type, part.value]));
  return Date.UTC(Number(parts.get('year')), Number(parts.get('month')) - 1, Number(parts.get('day'))) / DAY_MS;
}

// «hoy», «ayer», «hace N días» (2 a 6) o, desde 7 días, «4 nov 2026» (sin el punto de la abreviatura que ponen algunos
// navegadores). Una fecha futura cuenta como hoy; una no válida, ''.
export function dayLabel(publishedAt: string, now: Date = new Date()): string {
  const date = new Date(publishedAt);
  if (Number.isNaN(date.getTime())) return '';
  const days = madridDay(now) - madridDay(date);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  if (days < RELATIVE_DAYS) return `hace ${days} días`;
  return shortDate.format(date).replace(/\./g, '');
}
