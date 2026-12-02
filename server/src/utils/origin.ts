// Funciones puras del control CSRF por `Origin` (sin `env`: los tests unitarios las importan sin .env).

// Un origen exacto, tal como lo envía el navegador en `Origin`: http(s)://host[:puerto], en minúsculas,
// sin ruta, barra final, credenciales, puerto por defecto ni comodines.
export function isValidOrigin(value: string): boolean {
  if (value.includes('*')) return false; // la URL de WHATWG admite `*` en el host
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
  } catch {
    return false;
  }
}

// Sin `Origin` no se acepta: ningún navegador actual lo omite en una petición que modifica datos.
export function isAllowedOrigin(origin: string | undefined, allowed: ReadonlySet<string>): boolean {
  return origin !== undefined && allowed.has(origin);
}

// IPv4 privadas (RFC 1918): 10/8, 172.16/12 y 192.168/16. Nada público, de enlace local ni de bucle.
function isPrivateIPv4(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  return a === 10 || (a === 172 && b !== undefined && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

interface NetInfo { address: string; family: string; internal: boolean }
interface LanContext { nodeEnv: string; host: string; appUrl: string; port: number; mdnsHost?: string }

// Nombre que anuncia `npm run demo:mdns` (scripts/demo-mdns.ts) en la demo en Windows (docs/comandos.md, 10.12).
export const DEMO_MDNS_HOST = 'koma.local';

// Origen exacto http://host[:puerto], sin el puerto 80 (así lo envía el navegador); null si no es válido.
function httpOrigin(host: string, port: number): string | null {
  try {
    const origin = new URL(`http://${host}:${port}`).origin;
    return isValidOrigin(origin) ? origin : null;
  } catch {
    return null;
  }
}

// Orígenes exactos http://<ip-lan>:<puerto> para entrar desde otro dispositivo de la LAN en desarrollo.
// Solo con NODE_ENV=development, HOST=0.0.0.0 y APP_URL en http; nunca comodines ni IPs públicas. Con `mdnsHost`,
// también el origen exacto de ese nombre (http://koma.local, o con :PORT si no es 80).
export function lanOrigins(interfaces: NodeJS.Dict<NetInfo[]>, ctx: LanContext): string[] {
  if (ctx.nodeEnv !== 'development' || ctx.host !== '0.0.0.0' || new URL(ctx.appUrl).protocol !== 'http:') return [];
  return Object.values(interfaces)
    .flatMap((list) => list ?? [])
    .filter((nic) => nic.family === 'IPv4' && !nic.internal && isPrivateIPv4(nic.address))
    .map((nic) => nic.address)
    .concat(ctx.mdnsHost === undefined ? [] : [ctx.mdnsHost])
    .map((host) => httpOrigin(host, ctx.port))
    .filter((origin, i, all): origin is string => origin !== null && all.indexOf(origin) === i);
}
