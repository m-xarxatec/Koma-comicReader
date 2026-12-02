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
  {
    id: 'NfwuAZ6ycOs',
    title: 'Cómo dibujar anatomía básica (original)',
    description: 'Versión original del tutorial de anatomía básica para principiantes: proporciones y formas esenciales del cuerpo humano.',
  },
  {
    id: 'MN6CbilGXTo',
    title: 'Cómo dibujar cualquier pose desde cualquier ángulo: anatomía constructiva',
    description: 'Método de anatomía constructiva para dibujar el cuerpo en cualquier pose y desde cualquier ángulo.',
  },
  {
    id: '1r5NvZJkYvg',
    title: 'Los 7 peores errores de anatomía que puedes corregir ahora mismo',
    description: 'Repaso de los siete errores de anatomía más habituales al dibujar y cómo corregirlos.',
  },
  {
    id: 'z3fG6F_pi6M',
    title: 'Consejos rápidos de anatomía: brazos',
    description: 'Aprende a dibujar brazos de imaginación y a disfrutar del proceso.',
  },
  {
    id: 'V_E1ARR_AAg',
    title: 'Consejos rápidos de anatomía: la piel',
    description: 'Consejos para pintar tonos de piel de forma sencilla, examinando por fin la superficie de toda la anatomía.',
  },
  {
    id: 'WIKfVnr4CPM',
    title: 'Cómo renderizar como un artista de splash art',
    description: 'Técnicas para renderizar una ilustración al estilo de los artistas de splash art.',
  },
  {
    id: 'mi62WC9LqZA',
    title: 'Cómo pintar tonos de piel',
    description: 'Fragmento de un curso de Ahmed Aldoori sobre cómo superponer capas de pintura para crear distintos tonos de piel, con varios ejemplos.',
  },
  {
    id: 'P0P8iGs2jWI',
    title: 'Teoría del color básica para pintores digitales',
    description: 'Marco Bucci explica el tono, la saturación y el valor con la rueda de color, y por qué mezclar en digital difiere de los medios tradicionales.',
  },
  {
    id: 'k2BB-SxsYP0',
    title: 'El poder de la luz sobre los tonos de piel',
    description: 'Cómo influye la luz en el color de la piel al pintar en digital y qué cambia según su intensidad y su color.',
  },
  {
    id: 'NIXL6uEMFJk',
    title: 'Cómo sombrear pieles oscuras, luces y otras dudas de valor',
    description: 'Respuestas a preguntas sobre valores: cómo controlar luz y sombra ayuda a construir composiciones más sólidas.',
  },
  {
    id: 'xZDbfUXnabc',
    title: 'Dibuja cualquier cabeza en 4 pasos (poses extremas)',
    description: 'Cómo dibujar la cabeza desde ángulos difíciles y extremos, usando formas simples para establecer la perspectiva desde el principio.',
  },
  {
    id: 'uRf-JS5HLvg',
    title: 'Cómo dibujar al estilo webtoon y manhwa, con consejos para mejorar',
    description: 'Introducción al dibujo de cómic al estilo webtoon y manhwa, con consejos para mejorar tu trazo.',
  },
  {
    id: 'GTulR8m6IRw',
    title: 'Cómo mantener un webcómic con publicación diaria',
    description: 'Cómo plantear un webcómic realista para dibujarlo cada día, aunque tengas poco tiempo y energía.',
  },
  {
    id: 'xOfoC3qiDuA',
    title: 'Cómo crear un webcómic en Krita desde cero',
    description: 'Guía para empezar un webcómic en Krita desde cero, paso a paso.',
  },
  {
    id: 'm3UNAT0kO5s',
    title: 'Cómo usar Ibis Paint X: tutorial básico',
    description: 'Primeros pasos en Ibis Paint X: herramientas principales y cómo iniciarte en el dibujo digital con esta aplicación.',
  },
  {
    id: 'Mrt3uBkd3so',
    title: 'Cómo dibujo arte digital con Clip Studio Paint',
    description: 'Proceso de trabajo para dibujar una ilustración digital con Clip Studio Paint.',
  },
  {
    id: 'nBujAXvVH3k',
    title: 'Guía completa de Clip Studio Paint',
    description: 'Recorrido por Clip Studio Paint: interfaz, paneles de capas y herramientas, color y funciones principales.',
  },
  {
    id: 'XjgPkirBk7A',
    title: 'Clase gratuita: aprende Procreate desde cero',
    description: 'Clase introductoria para aprender Procreate desde cero y empezar con la ilustración digital.',
  },
  {
    id: 'enEmWgmi65c',
    title: 'Cómo usar Procreate desde cero: guía completa para principiantes',
    description: 'En este vídeo aprenderás cómo usar Procreate desde cero paso a paso. Si nunca has usado Procreate en iPad, esta guía completa para principiantes te enseñará la interfaz, las herramientas básicas y…',
  },
];
