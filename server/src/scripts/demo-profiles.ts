import type { Queryable } from '../db/pool.js';

// Perfil ampliado de las cuentas demo (2-dic): «Sobre mí» y redes inventadas (marcas y handles ficticios, nada real).
// Sin foto: el cliente muestra las iniciales. Lo usan seed.ts y demo-data.ts; solo rellena lo que está vacío.
interface DemoProfile {
  about: string;
  website?: string;
  instagram?: string;
  x?: string;
  youtube?: string;
  tiktok?: string;
}

const handle = (h: string) => ({ instagram: `https://instagram.com/${h}`, x: `https://x.com/${h}`, tiktok: `https://www.tiktok.com/@${h}` });

export const DEMO_PROFILES: Readonly<Record<string, DemoProfile>> = {
  'admin@demo.test': {
    about: 'Cuido de que Koma sea un buen sitio para leer y dibujar. Si ves algo raro en una obra o un comentario, avísame.',
    website: 'https://koma-equipo.example/blog',
    x: 'https://x.com/koma_admin_demo',
  },
  'author@demo.test': {
    about: 'Dibujo historias de fantasía urbana con mucho café y poca prisa.\nPublico un capítulo nuevo cada dos semanas.',
    website: 'https://autora-demo.example',
    instagram: 'https://instagram.com/koma_autora_demo',
    youtube: 'https://youtube.com/@koma_autora_demo',
    tiktok: 'https://www.tiktok.com/@koma_autora_demo',
  },
  'premium@demo.test': {
    about: 'Lector compulsivo de webtoons. Mis favoritos: misterio, ciencia ficción y todo lo que tenga dragones.',
    instagram: 'https://instagram.com/koma_lector_premium',
    x: 'https://x.com/koma_lector_premium',
  },
  'reader@demo.test': {
    about: 'Leo cómics en el metro de camino al trabajo. Siempre busco obras nuevas que recomendar.',
    instagram: 'https://instagram.com/koma_lector_demo',
  },
  'ilustrador1@demo.test': { about: 'Ilustración nocturna, lunas y gatos. Acepto encargos pequeños.', ...handle('luna_trazos_demo') },
  'ilustrador2@demo.test': { about: 'Acuarela tradicional escaneada. Me encantan los paisajes marinos.', instagram: 'https://instagram.com/mar_acuarela_demo' },
  'ilustrador3@demo.test': { about: 'Tinta y rojo, nada más. Fan del cómic de terror clásico.', x: 'https://x.com/tinta_roja_demo' },
  'ilustrador4@demo.test': { about: 'Bocetos rápidos de personajes. Practico un poco cada día.', youtube: 'https://youtube.com/@pablo_bocetos_demo' },
  'ilustrador5@demo.test': { about: 'Pintura digital con aire de pincel seco. Fan art y personajes propios.', ...handle('sara_pincel_demo') },
  'ilustrador6@demo.test': { about: 'Hago tiras cómicas cortas sobre la vida en la oficina.', website: 'https://leo-vinetas.example' },
  'ilustrador7@demo.test': { about: 'Grafito y papel reciclado. Retratos y animales.', instagram: 'https://instagram.com/nora_lapiz_demo' },
  'ilustrador8@demo.test': { about: 'Color plano y paletas atrevidas. Estudio diseño gráfico.', tiktok: 'https://www.tiktok.com/@ivan_color_demo' },
  'ilustrador9@demo.test': { about: 'Dibujo arquitectura y ciudades imaginarias a lápiz.', x: 'https://x.com/alba_grafito_demo' },
  'ilustrador10@demo.test': { about: 'Sketchbook abierto: mechas, robots y alguna nave espacial.', youtube: 'https://youtube.com/@hugo_sketch_demo' },
};

// Solo cuentas sin «Sobre mí» todavía: no pisa lo que el usuario haya cambiado. Devuelve si escribió.
export async function fillDemoProfile(db: Queryable, email: string): Promise<boolean> {
  const profile = DEMO_PROFILES[email];
  if (!profile) return false;
  const { rowCount } = await db.query(
    `UPDATE users SET about = $2, website = $3, instagram = $4, x = $5, youtube = $6, tiktok = $7
     WHERE lower(email) = lower($1) AND about IS NULL`,
    [email, profile.about, profile.website ?? null, profile.instagram ?? null, profile.x ?? null, profile.youtube ?? null, profile.tiktok ?? null],
  );
  return (rowCount ?? 0) > 0;
}
