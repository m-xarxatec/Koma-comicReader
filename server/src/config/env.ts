import { networkInterfaces } from 'node:os';
import { z } from 'zod';
import { DEMO_MDNS_HOST, isValidOrigin, lanOrigins } from '../utils/origin.js';

const secret = z.string().min(32, { error: 'Debe tener al menos 32 caracteres aleatorios' });
const positiveInt = z.coerce.number().int().positive();
// Orígenes separados por comas; cada uno exacto, como lo envía el navegador en `Origin`.
const originList = z
  .string()
  .transform((value) => value.split(',').map((entry) => entry.trim()))
  .pipe(
    z.array(
      z.string().refine(isValidOrigin, {
        error: (issue) =>
          `«${String(issue.input)}» no es un origen válido: http(s)://host[:puerto], sin ruta, barra final ni comodines`,
      }),
    ),
  );

// Invitación de Discord (idea 10; contrato del bloque 5, D12): solo https y host discord.gg o discord.com. Se
// guarda serializada por URL (codifica, p. ej., las llaves), y layout.ts la escapa al inyectarla en el pie.
const discordInvite = z
  .url({ protocol: /^https$/, hostname: /^discord\.(gg|com)$/, error: 'Debe ser una invitación https de discord.gg o discord.com' })
  .transform((value) => new URL(value).href);

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'production']),
    PORT: z.coerce.number().int().min(1).max(65535),
    HOST: z.string(),
    APP_URL: z.url({ protocol: /^https?$/ }), // URLs absolutas que salen de la app (retorno de Stripe y Open Graph)
    ALLOWED_ORIGINS: originList.optional(), // control CSRF; si falta, el origen de APP_URL
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    JWT_SECRET: secret,
    COOKIE_SECRET: secret,
    COOKIE_SECURE: z.stringbool(),
    TRUST_PROXY: z.coerce.number().int().min(0), // número de saltos, nunca true (RN-13)
    AD_MIN_SECONDS: positiveInt,
    SIGNED_URL_TTL_SECONDS: positiveInt,
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']),
    CONTENT_DIR: z.string(),
    DISCORD_INVITE_URL: discordInvite.optional(), // sin ella, el pie no muestra el enlace y «Comunidad» sigue en «Próximamente» (D13)
    TUTORIAL_VIDEOS_DIR: z.string().optional(), // solo local (bloque 6, D13): carpeta con los <id>.mp4 de Tutoriales

    STORAGE_DRIVER: z.enum(['local', 'r2']),
    STORAGE_LOCAL_DIR: z.string(),
    R2_ACCOUNT_ID: z.string().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),
    R2_BUCKET: z.string().optional(),

    PAYMENTS_DRIVER: z.enum(['fake', 'stripe']),
    STRIPE_SECRET_KEY: z.string().startsWith('sk_test_', { error: 'Solo claves de modo prueba (sk_test_…)' }).optional(),
    STRIPE_PRICE_ID: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    STRIPE_TEST_CLOCK_ID: z.string().optional(),

    // Solo las usa `npm run seed`, que exige las suyas; el servidor no las necesita.
    SEED_ADMIN_PASSWORD: z.string().optional(),
    SEED_AUTHOR_PASSWORD: z.string().optional(),
    SEED_PREMIUM_PASSWORD: z.string().optional(),
    SEED_READER_PASSWORD: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    const requireVars = (keys: (keyof typeof env)[], reason: string) => {
      for (const key of keys) {
        if (env[key] === undefined) ctx.addIssue({ code: 'custom', path: [key], message: `Obligatoria ${reason}` });
      }
    };
    if (env.PAYMENTS_DRIVER === 'fake' && env.NODE_ENV === 'production') {
      ctx.addIssue({ code: 'custom', path: ['PAYMENTS_DRIVER'], message: 'El pago simulado está prohibido en producción' });
    }
    // Excepción a «no alojar vídeos» solo para la demo local sin internet: online (https) no se admite.
    if (env.TUTORIAL_VIDEOS_DIR !== undefined && new URL(env.APP_URL).protocol === 'https:') {
      ctx.addIssue({ code: 'custom', path: ['TUTORIAL_VIDEOS_DIR'], message: 'El respaldo local de vídeos solo vale en local: no se admite con APP_URL en https' });
    }
    if (env.PAYMENTS_DRIVER === 'stripe') {
      requireVars(['STRIPE_SECRET_KEY', 'STRIPE_PRICE_ID', 'STRIPE_WEBHOOK_SECRET'], 'con PAYMENTS_DRIVER=stripe');
    }
    if (env.STORAGE_DRIVER === 'r2') {
      requireVars(['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'], 'con STORAGE_DRIVER=r2');
    }
  });

function loadEnv() {
  // `--env-file` carga "VAR=" como cadena vacía: se trata como ausente.
  const source = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));
  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => {
      const key = issue.path.join('.');
      const missing = issue.code !== 'custom' && source[key] === undefined;
      return `  - ${key}: ${missing ? 'falta (ver .env.example)' : issue.message}`;
    });
    console.error(`Configuración inválida; revisa las variables de entorno:\n${lines.join('\n')}`);
    process.exit(1);
  }
  const data = result.data;
  // Solo en desarrollo con HOST=0.0.0.0 y http: añade los orígenes exactos de las IPv4 privadas de este arranque.
  const lan = lanOrigins(networkInterfaces(), { nodeEnv: data.NODE_ENV, host: data.HOST, appUrl: data.APP_URL, port: data.PORT, mdnsHost: DEMO_MDNS_HOST });
  const base = data.ALLOWED_ORIGINS ?? [new URL(data.APP_URL).origin];
  return { ...data, ALLOWED_ORIGINS: [...new Set([...base, ...lan])], LAN_ORIGINS: lan };
}

export const env = loadEnv();
export type Env = typeof env;

// Límite general del cuerpo (no es una variable de entorno): express.json en app.ts y express.raw del webhook
// de Stripe, que según el contrato del bloque 1 usa el mismo. Más → 413 PAYLOAD_TOO_LARGE.
export const JSON_BODY_LIMIT = '100kb';
