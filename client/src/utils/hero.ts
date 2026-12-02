// Carrusel del hero de la portada (D22, 18-nov: cambia D6, cuyo banner queda como última diapositiva): las 2 obras más nuevas del
// catálogo y después el banner, rotando. Funciones puras; el DOM está en components/hero-carousel.ts.

export const HERO_COMICS = 2;
// Cada diapositiva se ve 7 s. Sin botón de pausa (decisión del desarrollador, 1-dic; afecta a WCAG 2.2.2).
export const HERO_INTERVAL_MS = 7000;

export interface RotationState {
  count: number;
  hovered: boolean;
  focused: boolean;
  reducedMotion: boolean;
  pageHidden: boolean;
}

// Las obras del carrusel: las 2 primeras del catálogo (las más nuevas).
export function heroComics<T>(comics: readonly T[]): T[] {
  return comics.slice(0, HERO_COMICS);
}

export function nextSlide(current: number, count: number): number {
  return count > 0 ? (current + 1) % count : 0;
}

// Se para con el ratón o el foco dentro, con la pestaña oculta y con movimiento reducido.
export function shouldRotate(state: RotationState): boolean {
  return state.count > 1 && !state.hovered && !state.focused && !state.reducedMotion && !state.pageHidden;
}
