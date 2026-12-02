// Valores numéricos fijos del plan, en un solo sitio (CLAUDE.md: "nunca dispersos"). Los configurables
// desde el panel viven en `settings` (RN-16); los de despliegue, en el entorno (config/env.ts).
// El cliente que necesite alguno lo duplica de forma explícita (tests/unit/client-parity.test.ts).

// Mayor valor de un INTEGER de PostgreSQL: números de capítulo y medidas de viñeta (rutas, importación y subidas).
export const PG_MAX_INT = 2_147_483_647;

// RN-10: subidas e importación.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PANELS_PER_CHAPTER = 150;

// RN-01: lectura por número de capítulo y token del anuncio del invitado (contrato del bloque 2).
export const FREE_CHAPTERS = 2; // caps. 1 y 2: libres para todos y sin consumo (RN-01, RN-02)
export const AD_CHAPTER = 3; // el invitado lo lee tras un anuncio
export const AD_TOKEN_MAX_AGE_SECONDS = 30 * 60;

// RN-03: el registrado sin premium ve un anuncio intersticial cada 5 primeras lecturas (reads_since_ad).
export const INTERSTITIAL_EVERY = 5;

// Estadísticas del invitado (modelo_datos.md, "Estadísticas"; decisión D3): cookie firmada con los últimos
// capítulos ya contados.
export const GUEST_READS_MAX = 50;
export const GUEST_READS_COOKIE_DAYS = 30;

// Catálogo (contrato del bloque 2).
export const CATALOG_PAGE_SIZE = 24;
export const CATALOG_QUERY_MAX_LENGTH = 100;
export const CATALOG_MAX_TAGS = 10;
export const FEATURED_COMICS = 6; // final de la portada, por lecturas de READS_WINDOW_LONG_DAYS días
export const POPULAR_GENRES = 4; // portada, por lecturas de READS_WINDOW_LONG_DAYS días
export const NEW_CHAPTERS_PAGE_SIZE = 24; // novedades (GET /api/new-chapters): una tarjeta por obra

// Textos del bloque 3 (contrato, D5), en puntos de código y sin espacios en los extremos (utils/text.ts).
export const COMIC_TITLE_MAX = 100;
export const COMIC_SYNOPSIS_MAX = 1000;
export const AUTHOR_CREDIT_MAX = 100;
export const CONTENT_WARNING_MAX = 200;
export const CHAPTER_TITLE_MAX = 100;
export const COMIC_TAGS_MAX = 10; // de 1 a 10, con al menos una de tipo genre
export const SLUG_MAX_LENGTH = 80; // antes del sufijo -2, -3… (RN-09)

// RN-11: comentarios por viñeta (el CHECK de 006 repite el máximo).
export const COMMENT_BODY_MAX = 500;
export const COMMENTS_PAGE_SIZE = 50;

// RN-19: panel del autor (contrato del bloque 3, "Panel del autor"). Ventanas con hoy incluido.
export const READS_WINDOW_SHORT_DAYS = 7;
export const READS_WINDOW_LONG_DAYS = 30;
export const AUTHOR_RECENT_COMMENTS = 10;

// RN-20: estadísticas globales del admin (contrato del bloque 5). Las ventanas de días son las de RN-19.
export const ADMIN_TOP_COMICS = 5;
export const STATS_RECENT_HOURS = 24; // «Eventos recientes»: la única ventana móvil, en horas y no en días

// RN-04: pago simulado (driver fake) y seed de la cuenta premium (contrato del bloque 4).
export const FAKE_PREMIUM_DAYS = 30;

// Administración (contrato del bloque 4).
export const REVIEW_QUEUE_MAX = 100; // de cada tipo (obras y capítulos); counts da el total real
export const REJECTION_REASON_MAX = 500; // D3
export const ADMIN_PAGE_SIZE = 50;
export const ADMIN_QUERY_MAX_LENGTH = 100;
export const AUDIT_ENTITY_ID_MAX = 40;

// RN-16: rangos de los parámetros de lectura (el panel del admin, CU-36). El cliente los duplica.
export const READING_SETTINGS_RANGES = {
  waitMinutes: { min: 1, max: 1440 },
  maxBalance: { min: 1, max: 20 },
  refill: { min: 1, max: 10 },
} as const;

// Open Graph (contrato del bloque 5): sinopsis de og:description en /obra/:slug, en puntos de código y «…» incluido.
export const OG_DESCRIPTION_MAX = 200;

// RN-22: ilustraciones de la comunidad (contrato del bloque 6). La imagen sigue RN-10 (MAX_IMAGE_BYTES).
export const ILLUSTRATION_TITLE_MAX = 100;
export const ILLUSTRATION_DESCRIPTION_MAX = 500;
export const ILLUSTRATION_TAGS_MAX = 5; // de 0 a 5
export const ILLUSTRATION_TAG_MIN = 2; // caracteres de cada etiqueta, ya normalizada
export const ILLUSTRATION_TAG_MAX = 30;
export const ILLUSTRATION_PENDING_MAX = 5; // pendientes de revisión por usuario
export const ILLUSTRATION_QUERY_MAX = 100; // búsqueda del tablero, en puntos de código
export const ILLUSTRATIONS_PAGE_SIZE = 24;
export const ILLUSTRATION_TOP_TAGS = 30; // etiquetas más usadas que acompañan al tablero

// Fichas de autor (1-dic): bio con la regla común de textos, enlaces https y páginas de la ficha pública.
export const AUTHOR_BIO_MAX = 500;
export const AUTHOR_LINK_MAX = 200;
// Perfil ampliado (2-dic): «Sobre mí» de cada cuenta, con la regla común de textos (varias líneas).
export const USER_ABOUT_MAX = 500;
export const AUTHOR_PAGE_SIZE = 24; // obras e ilustraciones de /api/authors/:slug
// Créditos de las obras de la plataforma: su ficha nace como editorial. La migración 011 repite la lista.
export const PUBLISHER_CREDITS = ['KOMA Original', 'KOMA Originals'] as const;

// Corazones y favoritos (1-dic): listas propias y límite por usuario de dar y quitar (RN-13).
export const FAVORITES_PAGE_SIZE = 24;
export const FAVORITES_PER_MINUTE = 60;

// Solicitud para ser autor (2-dic)
export const AUTHOR_REQUEST_SAMPLES_MAX = 3; // páginas de muestra, de 1 a 3 (RN-10 en cada una)
export const AUTHOR_REQUEST_NAME_MAX = 50; // nombre artístico
export const AUTHOR_REQUEST_MOTIVATION_MAX = 1000;

// Reportes de contenido (2-dic)
export const REPORT_DETAILS_MAX = 300; // texto opcional del reporte (regla común de textos)
export const REPORTS_PER_HOUR = 20; // RN-13: por usuario
