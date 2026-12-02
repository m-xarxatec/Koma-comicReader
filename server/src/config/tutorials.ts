// Tutoriales (CU-42; contrato del bloque 6, D11): lista fija y versionada de vídeos de YouTube. Sin tabla ni gestión
// desde /admin: para añadir o quitar un vídeo se edita esta constante.

export interface Tutorial {
  id: string; // id de YouTube, 11 caracteres
  title: string;
  description: string;
}

// Id de un vídeo de YouTube y nombre de su archivo de respaldo local (D13): `<id>.mp4`.
export const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
export const VIDEO_FILE_PATTERN = /^[A-Za-z0-9_-]{11}\.mp4$/;

// Se añaden con la skill `/anadir-video <enlace>` (.claude/skills/anadir-video/), que saca el título y la descripción
// de YouTube; el orden de la lista es el de la página.
// Los textos que no están en español se traducen al añadir el vídeo (CLAUDE.md: textos de interfaz en español).
export const TUTORIALS: readonly Tutorial[] = [
  {
    id: 'XeIR7P82aPU',
    title: 'Cómo empezar a dibujar (para principiantes)',
    description: 'Me preguntan a menudo cómo se puede empezar a aprender a dibujar desde cero, así que este vídeo es para esas personas. Desde luego, hay fundamentos y técnicas que se pueden aprender, pero yo aprendí de otra manera…',
  },
  {
    id: 'AmoW_LqwQ40',
    title: 'Cómo dibujar anatomía básica',
    description: '¡Cómo dibujar anatomía si eres principiante! Es el primer vídeo de una nueva serie de tutoriales de arte. Espero que lo disfrutes. ¡Deja un comentario con los tutoriales de arte que te gustaría que hiciera en el futuro!',
  },
  {
    id: 't-8FuHla3H0',
    title: 'Cómo dibujar CUALQUIER pose desde CUALQUIER ángulo',
    description: 'Ser capaz de dibujar poses de imaginación ha sido siempre uno de mis grandes sueños como artista, así que hice todo lo posible por aprender POR FIN a hacerlo. Aunque fue mucho más difícil de lo que esperaba…',
  },
];
