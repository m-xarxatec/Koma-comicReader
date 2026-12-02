# Plan MVP · Koma — plataforma de cómics

Oct 30, 2026 · @M3 · Revisado tras `informe_auditoria2.md` (decisiones aprobadas el 30-oct).

## Índice

Cada sección (`##`) con su enlace y, tras los dos puntos, sus subsecciones (`###`). Para leer solo un tramo: `grep -n '^##' docs/plan_mvp.md` da la línea de cada título.

1. [Objetivo del MVP](#objetivo-del-mvp)
2. [Priorización por fases](#priorización-por-fases): Fase 1 — MVP; Fase 2 · bloque 5; Bloque 6 · Comunidad y Tutoriales; Fase 2 — si sobra tiempo antes de la entrega; Fase 3 — ampliación posterior
3. [Qué haremos y qué no haremos](#qué-haremos-y-qué-no-haremos)
4. [Limitaciones tecnológicas](#limitaciones-tecnológicas)
5. [Modelo de permisos](#modelo-de-permisos)
6. [Reglas de negocio](#reglas-de-negocio): Lectura; Contenido; Comunidad y cuentas
7. [Registro de auditoría y reversión](#registro-de-auditoría-y-reversión)
8. [Contenido desde directorios](#contenido-desde-directorios)
9. [Frontend: HTML, CSS y TypeScript](#frontend-html-css-y-typescript): HTML semántico por caso de uso; CSS responsivo sin framework; TypeScript en el cliente
10. [Backend y despliegue](#backend-y-despliegue): Proyecto y comandos; Recorrido de una petición; Decisiones del servidor; Variables de entorno
11. [Entornos de despliegue](#entornos-de-despliegue)
12. [Modelo de datos del MVP](#modelo-de-datos-del-mvp)
13. [Mapa de rutas HTML](#mapa-de-rutas-html)
14. [Contrato de la API del bloque 1](#contrato-de-la-api-del-bloque-1)
15. [Contrato de la API del bloque 2](#contrato-de-la-api-del-bloque-2)
16. [Contrato de la API del bloque 3](#contrato-de-la-api-del-bloque-3): Comentarios por viñeta; Compartir viñeta e iconos; Perfil; Obras del autor; Capítulos y viñetas; Vista previa del dueño y del admin; Panel del autor; Páginas; Errores de las subidas
17. [Contrato de la API del bloque 4](#contrato-de-la-api-del-bloque-4): Aprobación de contenido; Moderación de comentarios; Usuarios; Parámetros de lectura; Auditoría; Premium: Checkout, portal y pago simulado; Webhook de Stripe y `syncSubscription`; Seed del bloque 4; Páginas
18. [Contrato de la API del bloque 5](#contrato-de-la-api-del-bloque-5): Estadísticas globales; Exportación: vista de impresión; Punto de abandono; Open Graph; Enlace de Discord; Decisiones aprobadas
19. [Contrato de la API del bloque 6](#contrato-de-la-api-del-bloque-6): Comunidad; Admin: ilustraciones; Tutoriales; Páginas; Tests existentes que cambian; Decisiones aprobadas
20. [Pulido (11 – 24 nov)](#pulido-11--24-nov): Pasada de diseño; Fichas de autor; Corazones y favoritos; Reemplazo de capítulos importados; Actividad simulada para la demo; Decisiones aprobadas del pulido
21. [Convenciones, tests y definición de terminado](#convenciones-tests-y-definición-de-terminado): Convenciones; Tests; Revisión del código generado; Definición de terminado
22. [Errores: códigos, páginas y depuración](#errores-códigos-páginas-y-depuración): Códigos de estado; Páginas de error; Depuración
23. [Trampas conocidas (versiones actuales)](#trampas-conocidas-versiones-actuales)
24. [Calendario hasta el 30 de noviembre](#calendario-hasta-el-30-de-noviembre): Contingencia del 12 de noviembre; Contingencia del 14 de noviembre; Contingencia del 20 de noviembre
25. [Decisiones](#decisiones)
26. [Guía para CLAUDE.md](#guía-para-claudemd)

## Objetivo del MVP

El MVP es un lector de cómics desplegado y usable de punta a punta: un visitante encuentra una obra, la lee con límites según su rol, comenta una viñeta, paga premium en modo prueba, y un admin aprueba contenido y audita cada acción sensible. Quedan 26 días (30 oct → 25 nov), así que todo lo que no sostenga ese recorrido pasa a fase 2.

**Método y objetivo:** vibecoding. El código lo genera una IA (Claude Code) y el desarrollador lo especifica, revisa y corrige. El proceso se documenta en `docs/bitacora.md`.

**Criterio para entrar en el MVP** (debe cumplir al menos uno):

- Sin ello la app no funciona (auth, catálogo, lector, aprobación).
- Es la regla de negocio central (límites de lectura por rol, premium).
- Es lo que hace destacar el proyecto: comentarios por viñeta, seguridad visible (auditoría, rate limit, roles) y pago real en modo prueba.

**Este documento es la fuente del CLAUDE.md** (ver la sección final "Guía para CLAUDE.md"): lo que aquí se marque como "no haremos" no se implementa aunque surja la tentación.

## Priorización por fases

El MVP cubre 24 de los 41 casos de uso iniciales (el bloque 6 añade el CU-42), varios con un recorte explícito. Fase 2 se aborda solo si el MVP está desplegado y probado; fase 3 queda documentada como ampliación.

### Fase 1 — MVP (entrega)

| CU | Funcionalidad | Recorte en el MVP |
| --- | --- | --- |
| 01, 02 | Catálogo, búsqueda combinando etiquetas (Y), ficha con licencia y advertencias | El género es una etiqueta de tipo `genre` |
| 03, 04 | Lectura de invitado: caps. 1–2 libres, cap. 3 tras anuncio | — |
| 05, 13 | Comentarios por viñeta (leer y publicar), con contador por viñeta | Sin respuestas anidadas ni likes |
| 06 | Compartir viñeta: enlace profundo + Web Share / copiar enlace | Open Graph pasa a fase 2 (entra en el bloque 5) |
| 07, 08 | Registro e inicio de sesión | Sin 2FA ni referido |
| 12, 24 | Límites de lectura de registrado y lectura sin límites premium | — |
| 21, 27 | Suscripción premium con Stripe (modo prueba) y cancelación | Cancelar y cambiar tarjeta en el portal de Stripe; pago simulado mínimo sin internet |
| 23 | Editar perfil | Nombre y contraseña; avatar en fase 2 |
| 28, 29, 30 | Autor: crear obra, subir capítulo (borrador → revisión), editar o retirar | El rol autor lo activa el admin |
| 31 | Panel del autor: resumen, lecturas por obra y capítulo (total, 7 y 30 días) y comentarios recientes | Sin puntos recibidos (fase 2; el punto de abandono entra en el bloque 5); donaciones solo como «Próximamente» |
| 32, 33 | Admin: aprobar contenido y moderar comentarios (ocultar y eliminar) | Ilustraciones en el bloque 6 |
| 35, 36 | Admin: gestionar usuarios y parámetros de lectura | — |
| 40 | Consultar auditoría con filtros | Sin restauración ni apelaciones |
| 41 | Importar obras desde el directorio `content/` (consola) | Sin interfaz; solo script |
| — | Anuncios falsos | Fijos desde seed; su gestión (CU-38) en fase 2 |

### Fase 2 · bloque 5 (aprobada el 10-nov)

Tras cerrar el MVP, entra una selección cerrada de la fase 2. El resto de la fase 2 y toda la fase 3 siguen fuera de la entrega.

| CU / idea | Funcionalidad | Recorte |
| --- | --- | --- |
| 39 | Estadísticas globales del admin (RN-20) y su exportación | Solo lectura; sin gráficos; exportación = vista de impresión (`@media print`) para guardar como PDF, sin archivos generados en el servidor |
| 31 (resto) | Punto de abandono en el panel del autor (RN-21) | Solo lectores registrados; sin puntos recibidos |
| Idea 1 (CU-06) | Open Graph en `/`, `/obra/:slug` y `/leer/:slug/:numero` | Imagen propia de Koma (`/icons`), nunca la portada ni una viñeta |
| Idea 10 | Enlace «Únete a nuestro Discord» | Sin webhook; el servidor solo valida la URL y pinta el enlace (pie y «Comunidad»); sin `DISCORD_INVITE_URL`, no se muestra y «Comunidad» sigue en «Próximamente» |

### Bloque 6 · Comunidad y Tutoriales (aprobado el 16-nov)

Entra antes de la pasada de diseño, con el plazo nuevo (entrega el 30-nov y congelación el 25-nov). Contrato y decisiones (D1–D16) en «Contrato de la API del bloque 6»; propuesta completa en `.claude/encargos/bloque6-propuesta.md`.

| CU / idea | Funcionalidad | Recorte |
| --- | --- | --- |
| 18 (sin reto) | Comunidad: tablero público de ilustraciones de usuarios registrados, con etiquetas propias, aprobación del admin (RN-22) y el enlace de Discord dentro de la página | Sin retos semanales (CU-37), «me gusta», comentarios, perfiles públicos ni +18 (desde el 1-dic, fichas de autor y corazones: «Pulido») |
| 42 | Tutoriales: vídeos de YouTube incrustados, con respaldo local para la demo sin internet | Lista fija en el código; sin gestión desde `/admin` ni subida de vídeos |

### Fase 2 — si sobra tiempo antes de la entrega

| CU / idea | Funcionalidad |
| --- | --- |
| 09 | Recuperar contraseña (requiere mailer) |
| 08, 10 | 2FA por correo y dispositivos de confianza |
| 14 | Seguir serie + bandeja de entrada |
| 15 | Puntos y logros |
| 11 | Onboarding por gustos |
| 31 (resto) | Puntos recibidos del autor |
| 38 | Gestionar anuncios |
| 23 | Avatar |
| 40 | Restauración desde auditoría y apelaciones |
| Ideas 6, 10 | PWA instalable, webhook de Discord |
| Idea 6 | `/manifest.json` y `/sw.js` con rutas propias en la raíz: un service worker solo controla las URLs bajo su ruta, así que en `/js/` no serviría |

### Fase 3 — ampliación posterior

| CU / idea | Funcionalidad |
| --- | --- |
| 16, 17, 25 | Apoyo al autor y pase anticipado |
| 37 | Retos semanales de ilustración (publicar ilustraciones, CU-18, entra en el bloque 6) |
| 19, 20, 34 | Zona +18 y verificación de edad |
| 22 | Referidos |
| 26 | Descarga sin conexión |
| Ideas 13, 20, 21 | TOTP, recursos para creadores, eventos |

Descartada el 10-nov (no aplazada): idea 22, reportes.

**Regla para la IA:** no se crean carpetas, tablas, rutas ni dependencias de las fases 2 y 3, salvo las de "Fase 2 · bloque 5" y "Bloque 6 · Comunidad y Tutoriales".

## Qué haremos y qué no haremos

| Haremos | No haremos |
| --- | --- |
| Frontend multipágina con TypeScript compilado por `tsc` | Frameworks de frontend (React, Vue…) ni bundler |
| CSS propio con variables y mobile-first | Frameworks CSS (Bootstrap, Tailwind) |
| SQL escrito a mano en repositorios con `pg` | ORM (Prisma, Sequelize…) |
| Un solo servidor Express que sirve API y estáticos | Microservicios ni WebSockets |
| Doble despliegue: local (funciona sin internet) y online | Depender de internet el día de la presentación |
| Demo local en la LAN de confianza (`http://koma.local`, por mDNS) | Uso en redes públicas o desconocidas; HTTPS en local |
| Stripe en modo prueba con suscripción; la tarjeta solo la ve Stripe | Pagos reales o guardar datos de tarjeta |
| Pago simulado mínimo para la demo sin internet | Pago simulado en producción |
| Anuncios falsos de marcas inventadas | Redes publicitarias reales o marcas reales |
| Todas las imágenes con URLs firmadas que caducan | Imágenes con URL pública permanente; alojar vídeos (salvo el respaldo local de Tutoriales, solo en la demo local: bloque 6, D13) |
| Borrado lógico (`deleted_at`, `hidden_at`) | Borrado físico desde la interfaz (salvo viñetas de un capítulo en borrador) |
| Código y API en inglés; interfaz, URLs de páginas y mensajes en español | Internacionalización |
| Campo `is_adult` en obras (zona +18 en fase 3) | Verificación de identidad real ni contenido +18 real |
| Fuentes del sistema y recursos propios | Fuentes, scripts o estilos desde CDN o servicios externos |
| Contenido de terceros solo con licencia que permita uso comercial | Obras con licencia NC (la plataforma vende suscripción) |
| Web responsive instalable como PWA (fase 2) | APK o apps nativas antes de la entrega |

## Limitaciones tecnológicas

La mayor limitación es el tiempo: una persona, 26 días y primera vez con Node. El código lo genera la IA; cada decisión técnica prioriza lo que se pueda revisar y depurar leyendo ese código.

| Limitación | Consecuencia en el diseño |
| --- | --- |
| Sin bundler | El navegador carga módulos ES nativos; los imports del cliente llevan extensión `.js`. Las librerías de `node_modules` (zod incluido) no llegan al cliente. `tsc` no copia CSS ni HTML: viven ya en `client/public/`. |
| Validación no compartible | El servidor (zod) es la única fuente de verdad. El cliente valida con atributos HTML y funciones pequeñas en `client/src/utils/validate.ts`; las constantes se duplican de forma explícita. |
| Hosting gratuito (verificado 30-oct) | Render duerme el servicio tras 15 min sin tráfico y su disco es efímero: se abre la web unos minutos antes de la demo y las imágenes van a R2. La BD va en Neon porque el Postgres gratuito de Render caduca a los 30 días. El *pre-deploy command* de Render no está en el plan gratuito: las migraciones corren al arrancar. |
| Sin internet el día de la demo | Respaldo local completo: Postgres en Docker, imágenes en disco y pago simulado mínimo. Mismo código; cambian los *drivers* por variable de entorno. |
| LAN sin HTTPS | La demo local (`docker compose up`) se abre desde cualquier dispositivo de la LAN de confianza en `http://koma.local` (mDNS con Avahi, puerto 80). Se entra por ese nombre, no por IP (salvo el plan C del checklist de la demo): el control CSRF solo acepta los orígenes de `ALLOWED_ORIGINS`. El desarrollo diario sigue solo en `127.0.0.1`; Postgres, siempre en `127.0.0.1:5432`. Fuera de `localhost`, `http` no es contexto seguro: Web Share y portapapeles no funcionan, y el respaldo es mostrar el enlace en un `<input readonly>` ya seleccionado para copiarlo a mano (bloque 3, CU-06). Las cookies funcionan con `COOKIE_SECURE=false`. |
| Sin correo real en el MVP | Lo que dependa de correo (recuperar contraseña, 2FA) pasa a fase 2. |
| Stripe Test Clocks | Solo en modo prueba; el cliente debe crearse ya asociado al reloj; máximo 3 clientes por reloj; se avanza como mucho dos periodos cada vez; el tiempo solo avanza. Se usa solo si queda tiempo en el bloque 4 (contingencia nivel 1). |
| Invitado sin cuenta | Su progreso vive en una cookie firmada: puede saltarse el desbloqueo del cap. 3 borrándola, pero el cap. 4+ se bloquea siempre en el servidor. Riesgo aceptado. |

## Modelo de permisos

Los permisos se calculan en el servidor en cada petición a partir del usuario leído de la base de datos, nunca solo del JWT. Así una suspensión o un premium vencido surten efecto al instante.

**Representación en `users`:**

- `role`: `user` | `admin`.
- `is_author`: booleano que suma permisos de autor a una cuenta `user`. Un admin nunca es autor.
- `premium_until`: fin del periodo pagado; es premium si es posterior a ahora. Se deriva de `subscriptions` en la misma transacción (RN-04).
- `status`: `active` | `suspended`.
- `token_version`: entero que se incrementa al cambiar contraseña, rol o estado; invalida los JWT anteriores.
- Invitado = petición sin sesión válida.

**Aplicación en código:**

- Middleware `auth` adjunta `req.user` (o `null`) y comprueba `token_version` y `status`.
- Middlewares `requireAuth`, `requireAdmin`, `requireAuthor` protegen rutas.
- La propiedad ("la obra le pertenece") se comprueba en el servicio, no en la ruta.
- Un único archivo `server/src/modules/auth/permissions.ts` define las reglas; el frontend solo oculta botones, nunca decide.

| Acción | Invitado | Registrado | Premium | Autor | Admin |
| --- | --- | --- | --- | --- | --- |
| Explorar, ver ficha, leer comentarios, ver Comunidad y Tutoriales | ✓ | ✓ | ✓ | ✓ | ✓ |
| Leer caps. 1–2 | ✓ | ✓ | ✓ | ✓ | ✓ |
| Leer cap. 3 | Tras anuncio | Con límite | ✓ | Según su cuenta | ✓ |
| Leer cap. 4 en adelante | — | Con límite | ✓ | Según su cuenta | ✓ |
| Comentar viñeta, editar perfil, dar corazones (1-dic) | — | ✓ | ✓ | ✓ | ✓ |
| Hacerse premium | — | ✓ | Portal de Stripe | ✓ | — |
| Crear obra, subir capítulo | — | — | — | Propias | — |
| Ver obras y capítulos `draft`/`pending` | — | — | — | Propios | ✓ |
| Editar o retirar obra | — | — | — | Propias | Retirar cualquiera |
| Publicar ilustración, retirar las propias (RN-22) | — | ✓ | ✓ | ✓ | — |
| Aprobar contenido (también ilustraciones), moderar | — | — | — | — | ✓ |
| Gestionar usuarios | — | — | — | — | ✓ (no a sí mismo) |
| Gestionar parámetros | — | — | — | — | ✓ |
| Consultar auditoría | — | — | — | — | ✓ |
| Importar contenido (`content/`) | — | — | — | — | Solo por consola |

"Según su cuenta": un autor lee con las reglas de registrado o premium; sus propias obras las lee sin límite. El admin lee sin límites ni anuncios.

## Reglas de negocio

Cada regla lleva un código RN para citarla en CLAUDE.md, en commits y en tests. Los valores numéricos viven en constantes o en la tabla `settings`, nunca dispersos en el código.

### Lectura

- **RN-01 Invitado:** caps. 1 y 2 de cada obra libres. Cap. 3 tras completar un anuncio: el servidor emite un token firmado (HMAC con `comic_id` y hora de inicio) y solo lo acepta para esa obra y pasados `AD_MIN_SECONDS`. Cap. 4 en adelante → 401 `UNAUTHENTICATED`; el lector muestra la invitación a registrarse (no redirige).
- **RN-02 Registrado — saldo de capítulos:** saldo global por usuario, máximo `max_balance`. Cada primera lectura de un capítulo consume 1; releer uno ya leído (tabla `chapter_reads`) no consume; los caps. 1–2 nunca consumen. El periodo de espera corre mientras el saldo esté por debajo del máximo: empieza con el primer consumo desde el saldo lleno y, cada `wait_minutes`, recarga `refill` sin superar el máximo; si tras recargar sigue por debajo, el siguiente periodo empieza en ese instante. `retryAt` = próxima recarga. Se recalcula al consultar (cálculo perezoso), con los parámetros vigentes:

  ```
  n = floor((now - period_started_at) / wait)
  balance = min(max, balance + n * refill)
  period_started_at = balance == max ? null : period_started_at + n * wait
  ```

- **RN-03 Anuncios:** registrado ve uno al final de cada capítulo (caps. 1–2 incluidos) y uno intersticial cada 5 primeras lecturas (`reads_since_ad`; caps. 1–2 incluidos, relecturas no). Premium y admin no ven anuncios.
- **RN-04 Premium:** suscripción mensual en Stripe (modo prueba) con `apiVersion` fijada en código. Toda novedad pasa por una única función `syncSubscription(subscriptionId)`: recupera la suscripción desde Stripe y actualiza en una transacción `subscriptions` y `users.premium_until`. Es premium si `status = 'active'` y el fin de periodo es futuro. Cancelar desde el portal mantiene premium hasta ese fin (CU-27). Al vencer se aplican las reglas de registrado sin intervención. El driver `fake` llama al mismo servicio con datos simulados.

### Contenido

- **RN-05 Aprobación:** las obras nacen en `pending`; los capítulos en `draft` y pasan a `pending` con "Enviar a revisión" (requiere al menos 1 imagen). Solo `approved` es público. Rechazar exige motivo. Editar datos de una obra aprobada no requiere reaprobación y queda en auditoría. Mientras un capítulo está en `draft`, el autor puede eliminar viñetas (borrado físico, porque nunca fueron públicas) y las posiciones se recompactan, y puede cambiar su orden; desde `pending`, el capítulo no se edita: se retira y se sube otro. El contenido importado (RN-18) nace `approved`.
- **RN-06 Obra retirada:** deja de ser visible y su URL responde 410. Sus comentarios se conservan ocultos.
- **RN-07 Autoría y licencia:** crear obra exige declaración de autoría y licencia. La ficha muestra el autor (`author_credit`, el creador original; desde E4, «Por …» bajo el título), "Publicado por" (usuario autor o "la plataforma" si es importada) y la licencia con su enlace (`license_url`); desde E4 (18-nov, D23), estos dos últimos van en el desplegable «Publicación y licencia», cerrado al cargar.
- **RN-08 Advertencias:** una obra con advertencia muestra un aviso antes del primer capítulo; la aceptación se recuerda por obra en `localStorage` (una vez por dispositivo, sin tabla).
- **RN-09 URLs y viñetas:** slug de obra generado al crearla (minúsculas, sin acentos, sufijo `-2` si existe) e inmutable. Capítulo identificado por número; el que reemplaza a uno retirado o rechazado hereda número y URL. Viñeta = cada imagen, en orden. Enlace profundo: `/leer/:slug/:numero#v-:n`.
- **RN-10 Subidas:** JPEG, PNG o WebP comprobados por firma del archivo. Máximo 5 MB por imagen y 150 por capítulo (desde el 1-dic; el limitador de 100 imágenes / h de RN-13 no cambia), subidas de una en una (multer en disco temporal, nunca en memoria). Claves de almacenamiento generadas por el servidor: `UUID.ext`.
- **RN-17 Contenido adulto:** toda obra declara `is_adult`. En el MVP una obra con `is_adult = true` no se puede aprobar ni importar; el admin rechaza con motivo una obra +18 no marcada (CU-32). La zona +18 llega en fase 3.
- **RN-18 Importación de contenido:** el script `npm run content:import` lee `content/` (formato en "Contenido desde directorios"), valida con zod y con las reglas de RN-10, sube las imágenes con el driver de almacenamiento activo y registra obras, etiquetas, capítulos y viñetas en una transacción por obra. Es idempotente: una obra se identifica por el nombre de su carpeta (= slug) y se omite un capítulo cuyo número ya tiene un capítulo vivo (ni retirado ni rechazado, la condición del índice único); si solo hay retirados o rechazados con ese número, el importado es su reemplazo y hereda número y URL (RN-09). Con `--replace <slug>:<n>,<n>…`, en la misma transacción de la obra, se retiran esos capítulos vivos (`chapter.withdraw`, actor `NULL`) y se importan los de `content/` con el mismo número; si alguno de esos números no es un capítulo vivo de la obra o no tiene carpeta en `content/`, la obra se omite sin retirar nada. Las obras importadas tienen `author_id = NULL` y nacen `approved`. Cada obra importada genera una entrada `content.import` en la auditoría (actor `NULL` = sistema). Si `tags.json` crea o cambia etiquetas, otra entrada `content.import` con `entity_type` `tags` y sin `entity_id`: en `after`, las creadas y los campos cambiados de las actualizadas; en `before`, esos campos antes del cambio.

### Comunidad y cuentas

- **RN-11 Comentarios:** 1–500 caracteres, texto plano escapado al mostrarse. Su autor puede borrarlo; el admin puede ocultarlo o eliminarlo. Un comentario oculto no lo ve nadie, tampoco su autor. Borrado siempre lógico; actuar sobre uno ya eliminado → 409.
- **RN-12 Registro:** correo único sin distinguir mayúsculas; contraseña de 10 caracteres a 72 **bytes** (`Buffer.byteLength`, límite de bcrypt); nombre visible de 3 a 30 caracteres. `EMAIL_TAKEN` revela que el correo existe: riesgo aceptado (registro limitado a 3/h).
- **RN-13 Límites de peticiones:** login 5 fallos / 15 min por IP y correo (un login correcto pone el contador a cero); registro 3 / h por IP, contando todo intento válido, también los 409 y los que el cliente corta antes de la respuesta (la cuenta se crea igualmente); subidas 100 imágenes / h por usuario (portada e ilustraciones incluidas, RN-22); comentarios 5 / min por usuario; progreso de lectura 60 / min por usuario (RN-21); corazones 60 / min por usuario, dar y quitar juntos (1-dic); cambio de contraseña 5 contraseñas actuales incorrectas / 15 min por usuario (acertar pone el contador a cero). Cada limitador va después de la validación con zod: un 400 no cuenta ni crea una clave en memoria, y la clave del login usa el correo ya validado (sin espacios, en minúsculas, 254 caracteres como mucho). Las IPv6 se agrupan por /56. El cuerpo de `/api/auth/*` admite como mucho 4 kB. Online, `trust proxy` = 3, los saltos de Render: `X-Forwarded-For` llega con tres entradas (cliente, Cloudflare y proxy interno). Verificado el 1-nov en el primer despliegue: `req.ip` es la del cliente y una `X-Forwarded-For` falsa se ignora. Nunca `true`.
- **RN-14 Administración:** un admin no puede suspenderse ni quitarse el rol; siempre debe quedar al menos un admin activo.
- **RN-15 Sesión:** suspender, cambiar rol o cambiar contraseña incrementa `token_version`. Al cambiar la propia contraseña se emite un JWT nuevo en la misma respuesta; las demás sesiones se cierran. El contenido de un suspendido sigue visible.
- **RN-16 Parámetros:** periodo de espera 1–1440 min (demo: 1), saldo máximo 1–20 (por defecto 5), recarga 1–10 (por defecto 2); fuera de rango → 400.
- **RN-19 Estadísticas del autor:** lecturas = `guest_reads` + `user_reads` de `chapter_read_counts`; total, últimos 7 y últimos 30 días (hoy incluido, día de `Europe/Madrid`); sin obras ni capítulos retirados; solo las obras propias.
- **RN-20 Estadísticas globales:** solo el admin; solo agregados, sin correos ni nombres de usuario. Lecturas como RN-19, para toda la plataforma. «N días» son días naturales de `Europe/Madrid` con hoy incluido; «24 h» es una ventana móvil. Cuentas: las activas, por su rol (lector, autor, admin) y las suspendidas aparte, de modo que la suma es el total. Premium = cuenta activa, no admin, con `premium_until` futuro (RN-04). Usuarios activos = cuentas activas, no admin, con alguna lectura en los últimos 30 días. Comentarios moderados = comentarios distintos ocultados o eliminados por el admin. Obras más leídas: por lecturas de 30 días, después total y después slug. La exportación es la misma sección en vista de impresión: los mismos números.
- **RN-21 Punto de abandono:** por lector registrado y capítulo, la viñeta máxima alcanzada (`chapter_reads.last_panel`). Solo se actualiza una fila que ya existe (la crea la lectura, RN-02); el valor solo sube y se valida contra el número de viñetas del capítulo. No cuentan el admin ni el autor dueño. «Llega al final» = `last_panel` igual al número de viñetas; «viñeta donde más se abandona» = la moda de `last_panel` entre quienes no llegan al final (empate: la menor). Las filas con `last_panel` NULL no entran en el cálculo. Solo envía progreso un lector con sesión; un fallo del envío no afecta a la lectura.
- **RN-22 Ilustraciones (bloque 6):** imagen con las reglas de RN-10 (JPEG, PNG o WebP por firma, 5 MB, multer en disco, clave `UUID.ext`). Título de 1 a 100 caracteres, descripción de 0 a 500 (regla común de textos) y de 0 a 5 etiquetas libres, normalizadas con la regla del slug de RN-09 y de 2 a 30 caracteres cada una. Nace `pending` y solo `approved` es pública; rechazar exige motivo. La retiran su dueño o el admin (borrado lógico); una retirada no vuelve. Como mucho 5 pendientes por usuario. La publica una cuenta registrada activa que no sea admin. La ilustración de un suspendido sigue visible (RN-15). El contenido +18 no se admite: el admin lo rechaza con motivo (RN-17).

## Registro de auditoría y reversión

En el MVP la auditoría es un registro de solo inserción que el admin consulta con filtros (actor, acción, entidad, fechas). La restauración y las apelaciones pasan a fase 2; la columna `reverts_id` se crea ya para no migrar después.

```sql
CREATE TABLE audit_log (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    INTEGER REFERENCES users(id),   -- NULL = invitado o sistema
  action      TEXT NOT NULL,                  -- 'comic.approve', 'user.role_change'…
  entity_type TEXT NOT NULL,
  entity_id   TEXT,
  before      JSONB,                          -- solo campos cambiados
  after       JSONB,
  reverts_id  BIGINT REFERENCES audit_log(id),
  ip          INET,
  request_id  UUID NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Triggers rechazan UPDATE y DELETE (FOR EACH ROW) y TRUNCATE (FOR EACH STATEMENT).
```

**Reglas:**

- La escritura en `audit_log` va en la misma transacción que el cambio: si falla una, fallan ambas.
- Nunca se guardan contraseñas, hashes, tokens ni datos de pago en `before`/`after`.
- Los scripts (seed, importación) generan su propio `request_id` con `crypto.randomUUID()`.
- `system.seed`: una entrada por cada fila que el seed crea de verdad (no las omitidas por `ON CONFLICT`), con actor `NULL`, `entity_type` = la tabla y `after` = los ids o claves creados; nunca contraseñas ni hashes.
- `npm run demo:data` (solo local) audita las aprobaciones y el rechazo que simula y los lectores que crea (`system.seed`); sus lecturas y comentarios no se auditan, como los que se registran al leer y comentar.
- `npm run content:import -- --replace …` audita cada capítulo retirado con `chapter.withdraw` (actor `NULL`, `before { deletedAt: null }`, `after { deletedAt }`) en la misma transacción que el `content.import` de la obra, cuyo `after` añade `replaced` (los ids retirados).
- La actividad simulada (`npm run demo:activity`, idea 24) no escribe en `audit_log` por su cuenta: queda solo lo que audita la API al usarla (`user.register`, `auth.login_ok`, `auth.logout`).
- En fase 2, restaurar creará una entrada nueva con `reverts_id`; la original no se toca.
- `request_id` enlaza cada entrada con los logs del servidor para depurar.

| Entidad | Acciones auditadas (nombre exacto) |
| --- | --- |
| Sesión | `auth.login_ok`, `auth.login_fail`, `auth.logout` |
| Usuario | `user.register`, `user.update_profile`, `user.password_change`, `user.role_change`, `user.author_grant`, `user.author_revoke`, `user.suspend`, `user.reactivate` |
| Obra | `comic.create`, `comic.update`, `comic.approve`, `comic.reject`, `comic.withdraw` |
| Capítulo | `chapter.create`, `chapter.submit`, `chapter.approve`, `chapter.reject`, `chapter.withdraw` |
| Comentario | `comment.delete_own`, `comment.hide`, `comment.delete` |
| Ilustración | `illustration.create`, `illustration.approve`, `illustration.reject`, `illustration.withdraw` |
| Autor (fichas, 1-dic) | `author.update` (solo los campos cambiados; el alta al importar, aprobar o editar no tiene acción propia) |
| Solicitud de autor (2-dic) | `author_request.create`, `author_request.approve` (junto a `user.author_grant`), `author_request.reject` (con el motivo); entidad `author_requests` |
| Reporte (2-dic) | `report.resolve`, `report.dismiss` (`before`/`after`: estado); entidad `reports` |
| Suscripción | `subscription.start`, `subscription.renew`, `subscription.cancel`, `subscription.resume`, `subscription.expire` |
| Sistema | `settings.update`, `content.import`, `system.seed` |

Fase 2 — restauración solo de acciones de admin, solo si el estado actual coincide con `after` (si no, 409), pasando por el mismo servicio para respetar RN-14; y tabla `appeals` con botón "Apelar" en rechazos y moderaciones.

## Contenido desde directorios

El desarrollador añade obras copiando carpetas en `content/` (raíz del repo, ignorada por git) y ejecutando `npm run content:import`. Online se ejecuta desde local con `npm run content:import:online`, que lee `.env.online` (variables de Neon + R2; ignorado por git y Docker), igual que el seed con `npm run seed:online`. Requisito previo: `npm run migrate`.

```
content/
├── tags.json                     # catálogo de etiquetas
└── pepper-carrot/                # nombre de carpeta = slug (minúsculas, guiones, sin acentos)
    ├── comic.json
    ├── cover.webp                # portada: cover.jpg | cover.png | cover.webp
    ├── 001/                      # carpeta = número de capítulo
    │   ├── 001.webp              # viñetas en orden numérico
    │   └── 002.webp
    └── 002/
        └── ...
```

`tags.json`:

```json
[
  { "slug": "fantasia", "name": "Fantasía", "type": "genre" },
  { "slug": "magia", "name": "Magia", "type": "theme" }
]
```

`comic.json`:

```json
{
  "title": "Pimienta y Zanahoria",
  "synopsis": "Una joven bruja y su gato…",
  "authorCredit": "David Revoy",
  "license": "CC BY 4.0",
  "licenseUrl": "https://creativecommons.org/licenses/by/4.0/deed.es",
  "isAdult": false,
  "contentWarning": null,
  "tags": ["fantasia", "magia"],
  "chapters": {
    "1": { "title": "La poción de vuelo" }
  }
}
```

**Reglas de validación** (fallo → la obra se omite con un mensaje claro y el resto continúa):

- Slug válido: `^[a-z0-9]+(-[a-z0-9]+)*$`.
- `comic.json` validado con zod; `tags` deben existir en `tags.json`; `isAdult: true` se rechaza (RN-17).
- Carpetas de capítulo y archivos de viñeta solo con dígitos; se ordenan por valor numérico.
- Cada imagen cumple RN-10 (firma, 5 MB, 150 por capítulo). El título de capítulo es opcional; por defecto "Capítulo N".
- Con `--replace <slug>:<n>,…` (se puede repetir, una vez por obra): cada número tiene que ser un capítulo vivo de esa obra importada y tener su carpeta en `content/`. Online: `npm run content:import:online -- --replace …`.
- Al final se imprime un resumen: obras creadas, capítulos añadidos, reemplazados, omitidos y errores.

## Frontend: HTML, CSS y TypeScript

Cada página HTML funciona y se entiende sin JavaScript a nivel de estructura; TypeScript añade comportamiento, no marcado esencial.

### HTML semántico por caso de uso

| Página | CU | Estructura clave |
| --- | --- | --- |
| Catálogo (`catalog`) | 01 | `<search>` con `<form role="search">`; resultados en `<ul>` de `<article>` |
| Nuevos capítulos (`new-chapters`) | — | Migas; `<article>` por obra con `<h3>` y `<time datetime>`; estado con `role="status"` y «Ver más» |
| Géneros (`genres`) | — | Migas; un enlace por género (`genre-tile`) al catálogo filtrado; estado con `role="status"` |
| Ficha (`comic`) | 02 | `<article>` con `<h1>`, `<dl>` para autor, publicado por, licencia y etiquetas; capítulos en `<ol>` |
| Ficha de autor (`author-profile`) | — | Migas; `<h1>` con el nombre (servidor); secciones «Obras» (`<article>`) e «Ilustraciones» (`<ul>`, detalle en `<dialog>`), ocultas si están vacías; estado con `role="status"` y «Ver más» |
| Perfil, «Favoritos» (`profile`) | — | `tablist` con tres `<button role="tab">` y sus `tabpanel`; listas con estado `role="status"`, vacío con enlace y «Ver más» |
| Lector (`reader`) | 03, 05, 06, 12 | `<main>` con una `<figure id="v-n">` por viñeta e `<img alt>`; icono de comentarios con contador = `<button aria-label>`; panel = `<dialog>` |
| Registro / login (`auth`) | 07, 08 | `<form>` con `<label for>`, `autocomplete`, `required`, `minlength` |
| Premium | 21 | `<section>` con precio y `<form method="post">` hacia la API |
| Panel de autor y admin | 28–40 | `<nav>` lateral, `<table>` con `<caption>` y `<th scope>` |

Común: `<title>` "Koma" o "<página> · Koma" (también en las páginas de error) y el nombre Koma en la cabecera y el pie, que salen de una sola plantilla (`server/src/utils/layout.ts`, marcadores `<!-- @head -->`, `<!-- @header -->` y `<!-- @footer -->`, también en las páginas de error; `home.html` lleva además `<!-- @community -->`, el acceso rápido «Comunidad» (enlace de Discord o «Próximamente», bloque 5)); un solo `<h1>` por página, `<header>`/`<nav>`/`<main>`/`<footer>`, enlace "Saltar al contenido", `lang="es"`, imágenes con `loading="lazy"` salvo las de la primera pantalla, y `<link rel="icon" href="/icons/favicon.svg">` (sin él, el navegador pide `/favicon.ico` y cada página genera un 404 en los logs).

**Imagen que no carga (CU-03):** el lector muestra un mensaje en la viñeta y un botón "Recargar", que vuelve a pedir el capítulo (URLs firmadas nuevas).

### CSS responsivo sin framework

- Los CSS viven en `client/public/styles/` (no se compilan): `variables.css`, `layers.css` (capas de `z-index`), `base.css` y `components/`.
- Mobile-first: estilos base para móvil y `@media (min-width: 40rem)` y `(min-width: 64rem)`.
- `variables.css` concentra todo valor visual (colores, espacios, tipografía, bordes, desplazamientos) en custom properties semánticas: el diseño lo sustituye sin tocar HTML, TypeScript ni componentes; solo tema oscuro (`color-scheme: dark`, sin tema claro: es una plataforma de lectura); única excepción: el `<meta name="theme-color">` de `layout.ts`, que repite `--color-bg` y un test lo compara. Tipografía del sistema.
- Nombres de clase BEM (`comic-card__title--featured`); un archivo por componente.
- Layout con Grid y Flexbox; lector a una columna, `max-width: 50rem`, imágenes `width: 100%`.
- Foco visible siempre (`:focus-visible`) y áreas táctiles de 44 px mínimo.

### TypeScript en el cliente

- `client/tsconfig.json` en modo `strict`; salida en `client/dist`, servida por Express en `/js`.
- **Peticiones:** todo pasa por `services/api.ts`, que devuelve un resultado tipado y nunca lanza por errores HTTP:

```ts
type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: ApiError };

interface ApiError {
  code: string;                     // 'VALIDATION_ERROR', 'READING_LIMIT'…
  message: string;                  // texto para el usuario
  fields?: Record<string, string>;  // errores por campo (400)
  retryAt?: string;                 // ISO 8601, en READING_LIMIT y RATE_LIMITED
  requestId: string;
}
```

- **Sin respuesta del servidor** (red caída o servidor apagado): `api.ts` devuelve `{ ok: false, status: 0, error: { code: 'NETWORK_ERROR', message, requestId: '' } }`. `NETWORK_ERROR` es un código solo del cliente y no está en la tabla de errores del servidor. Una respuesta de error sin cuerpo JSON (p. ej. de un proxy) llega como `INTERNAL_ERROR`.

- **Formularios:** un helper `bindForm(form, rules, onSubmit)` valida en cliente con reglas por campo (objeto de funciones que devuelven el mensaje de error o `null`), desactiva el botón durante el envío y pinta `fields` del servidor junto a cada `<input>` con `aria-invalid` y `aria-describedby`.
- **Estado:** un `store` mínimo por página (objeto + `subscribe`/`set`); la sesión se obtiene de `GET /api/me`. Nada sensible en `localStorage`; solo preferencias (p. ej. ocultar iconos de comentarios).
- El JWT nunca es accesible desde JavaScript (cookie httpOnly).

## Backend y despliegue

El mismo código corre en dos entornos que solo cambian por variables de entorno: local (respaldo sin internet) y online (Render + Neon + R2 + Stripe). Ambos se despliegan en el bloque 1 aunque sea un "hola mundo".

### Proyecto y comandos

Un solo `package.json` en la raíz, con `"type": "module"` y `"engines": { "node": ">=24.2 <25" }` (24.2 es la primera con `import.meta.main`, que usan `migrate` y `seed`). Dos proyectos TypeScript (`server/tsconfig.json`, `client/tsconfig.json`) unidos por un `tsconfig.json` raíz con referencias (`tsc -b`). Salidas: `server/dist` y `client/dist`.

| Comando | Qué hace |
| --- | --- |
| `docker compose up -d db` | Levanta solo Postgres (desarrollo diario) |
| `npm run watch` | `tsc -b --watch` (terminal 1) |
| `npm run dev` | `node --watch --env-file=.env server/dist/server.js` (terminal 2) |
| `npm run build` | `tsc -b` |
| `npm run typecheck` | `tsc -b` sin errores (con referencias de proyecto, compilar es comprobar tipos) |
| `npm start` | `node server/dist/server.js` (online; migra al arrancar) |
| `npm run migrate` | Aplica las migraciones pendientes |
| `npm run seed` | Cuentas demo, etiquetas base, anuncios y `settings` |
| `npm run content:import` | Importa `content/` (RN-18); con `-- --replace <slug>:<n>,…`, retira esos capítulos y los reimporta con el mismo número |
| `npm run seed:online` | `seed` con `--env-file=.env.online` (Neon + R2); imprime al empezar el host de la BD y `STORAGE_DRIVER` |
| `npm run content:import:online` | `content:import` con `--env-file=.env.online`; imprime al empezar el host de la BD y `STORAGE_DRIVER` |
| `npm run demo:data` | Datos de demostración del panel del autor (obras, lectores, lecturas y comentarios); solo BD local de desarrollo: aborta si no lo es. Nunca online |
| `npm run demo:activity` | Actividad simulada (idea 24) contra la app local, solo por la API: registra las cuentas que falten, lee, envía progreso y comenta. Aborta si `APP_URL` no es `http` a `localhost`, `127.0.0.1` o `koma.local` |
| `npm run demo:activity:online` | Lo mismo con `--env-file=.env.online`, contra la web online (sin tocar la BD). Exige `--confirm <host>` igual al host de `APP_URL` (`https`). Lo lanza el desarrollador |
| `npm test` | Compila y ejecuta `node --test` sobre las funciones puras |
| `npm run test:api` | Reinicia `koma_test` (`DROP SCHEMA` + migraciones + seed) y ejecuta las pruebas de API |
| `docker compose up` | App + BD en contenedores (respaldo de la demo) |

### Recorrido de una petición

1. `routes` declara método, ruta y middlewares (`auth`, `requireAdmin`, `rateLimit`, `upload`).
2. `schema` valida `body`, `params` y `query` con zod → 400 si falla. Lo validado se guarda en `res.locals` (en Express 5 `req.query` es de solo lectura).
3. `controller` traduce HTTP ↔ servicio; no contiene lógica.
4. `service` aplica reglas RN y permisos de propiedad; abre la transacción si hay auditoría.
5. `repository` ejecuta SQL parametrizado (`$1, $2`), nunca concatenado.
6. Cualquier error llega a `error-handler`, que decide código y formato (sección de errores).

Archivos de módulo: `<módulo>.<capa>.ts` (`comics.routes.ts`, `comics.service.ts`…).

**Conexión y transacciones** (`db/pool.ts`):

- `type Queryable = Pool | PoolClient`. Cada función de repositorio recibe como primer parámetro un `Queryable`: `pool` fuera de una transacción o el `client` dentro de ella.
- `withTransaction(async (client) => …)`: `BEGIN`; si la función termina, `COMMIT`; si lanza, `ROLLBACK` y relanza el error; siempre `client.release()` en `finally`.
- La auditoría se escribe con el mismo `client` que el cambio auditado.

Módulos añadidos a la lista de `ideas_base.md`: `reading` (RN-01 a RN-03, anuncios, `chapter_reads`) y `audit` (escritura y consulta).

### Decisiones del servidor

- **Entorno base:** Node 24 LTS, 24.2 o posterior (misma versión en `engines`, imagen Docker `node:24-slim` y Render), módulos ESM (`module: NodeNext`) en cliente y servidor, Express 5. Versiones exactas fijadas en `package.json` y copiadas a `ideas_base.md`. Variables con `--env-file` nativo de Node (sin dotenv).
- **Estáticos:** `express.static` solo sirve `client/public/styles` (`/styles`), `client/public/icons` (`/icons`) y `client/dist` (`/js`). Las páginas (`client/public/pages/<página>.html`, con su script en `client/src/pages/<página>.ts`) y las de error se sirven por el mapa de rutas, nunca por `express.static`.
- **Dependencias:** las del stack + `pg`, `cookie-parser`, `jsonwebtoken`, `stripe`, `@aws-sdk/client-s3` y `@aws-sdk/s3-request-presigner`. Ninguna otra sin aprobación.
- **Drivers:** `STORAGE_DRIVER` (`local` | `r2`) y `PAYMENTS_DRIVER` (`fake` | `stripe`) con la misma interfaz en `integrations/`.
- **Almacenamiento:** todas las imágenes (viñetas, portadas, anuncios) con URL firmada de `SIGNED_URL_TTL_SECONDS` (2 h). El driver local firma con HMAC y sirve `GET /files/:key?exp=&sig=`; la clave se valida con `^[0-9a-f-]{36}\.(jpg|png|webp)$` antes de tocar el disco (evita *path traversal*).
- **Pago simulado (`fake`):** `/pago-simulado` con dos botones, "Pagar" y "Cancelar", que llaman al mismo servicio que el webhook (`premium_until = now + 30 días` o cancelación al fin de periodo). No simula portal ni renovación. `config/env.ts` rechaza `PAYMENTS_DRIVER=fake` con `NODE_ENV=production`.
- **Stripe online:** Checkout en modo suscripción, portal de cliente para cancelar y cambiar tarjeta, webhooks idempotentes (tabla `payment_events`) y `syncSubscription` (RN-04). Eventos: `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.paid`, `invoice.payment_failed`. La ruta del webhook usa `express.raw()` y se registra antes de `express.json()`. La prueba mínima (producto, precio, portal y un webhook verificado por firma en Render) se hace en el bloque 1.
- **Cuenta premium demo:** con `fake`, el seed fija `premium_until`. Con `stripe`, se le asigna con un pago de prueba (o con `npm run stripe:demo-reset` si se usan Test Clocks: crea reloj, cliente y suscripción nuevos).
- **Migraciones:** archivos SQL numerados en `server/src/db/migrations/`, registrados en `schema_migrations`. `npm start` las aplica al arrancar (idempotente); una migración rota impide arrancar y se ve en los logs.
- **Seeds:** `npm run seed` crea las cuentas demo (`admin@demo.test`, `author@demo.test`, `premium@demo.test`, `reader@demo.test`), etiquetas base, anuncios falsos y `settings`. Contraseñas desde `SEED_*_PASSWORD`, anotadas en `docs/credenciales.local.md` (ignorado por git). Las obras llegan por `content:import`. Online se ejecuta a mano desde local con `npm run seed:online`, que lee `.env.online` e imprime al empezar el host de la BD y el `STORAGE_DRIVER`.
- **Configuración:** `config/env.ts` valida las variables con zod al arrancar; si falta una, el proceso termina con un mensaje claro.
- **Cookie de sesión:** `httpOnly`, `Secure` según `COOKIE_SECURE`, `SameSite=Lax`, 7 días.
- **CSRF:** ningún GET modifica datos. Las peticiones que modifican datos deben traer un `Origin` incluido en `ALLOWED_ORIGINS` (lista separada por comas; sin la variable, el origen de `APP_URL`); si `Origin` falta o es ajeno → 403. Cada entrada es un origen exacto (`http` o `https`, sin ruta, barra final ni comodines); `env.ts` rechaza el resto. `APP_URL` solo se usa para URLs absolutas que salen de la app (retorno de Stripe); las redirecciones internas son relativas. El webhook de Stripe queda exento y se valida por firma.
- **Cabeceras:** CSP de helmet definida directiva a directiva: `img-src` con `'self'` y el dominio de R2; `form-action` con `'self'`, `https://checkout.stripe.com` y `https://billing.stripe.com` (el navegador aplica `form-action` también a las redirecciones); sin `upgrade-insecure-requests`, HSTS ni `Cross-Origin-Opener-Policy` cuando `APP_URL` es `http` (desarrollo y demo en la LAN). `Referrer-Policy: same-origin`: con `no-referrer`, el valor de serie de helmet, un formulario POST nativo envía `Origin: null` y el control CSRF lo rechaza; `fetch()` (modo CORS) no se ve afectado (comprobado en Brave el 1-nov: formulario → 403 `CSRF`, `fetch` → aceptado). Sin scripts en línea.
- **Redirecciones:** `next` (`safeNext` en `utils/redirect.ts`) solo acepta rutas que empiezan por `/`; rechaza las que empiezan por `//` o `/\` (el navegador trata `\` como `/`) y las que contienen caracteres de control (el navegador elimina tabuladores y saltos de línea, así que `/\t/evil.com` acabaría en `//evil.com`). Si no es válido, se vuelve a `/`.

### Variables de entorno (`.env.example`)

```bash
NODE_ENV=development
PORT=3000
HOST=127.0.0.1                # solo esta máquina; Compose usa 0.0.0.0
APP_URL=http://localhost:3000 # URLs absolutas que salen de la app (retorno de Stripe y Open Graph)
ALLOWED_ORIGINS=http://localhost:3000 # CSRF: orígenes aceptados, separados por comas (por defecto, el de APP_URL)
DISCORD_INVITE_URL=           # opcional: invitación de Discord (https://discord.gg/…); vacía = sin enlace
TUTORIAL_VIDEOS_DIR=          # opcional, solo local (bloque 6, D13): carpeta con los <id>.mp4 de Tutoriales; con APP_URL https, la app no arranca
DATABASE_URL=postgres://koma:koma@localhost:5432/koma  # en Compose: host "db"; Neon: conexión directa + ?sslmode=verify-full
JWT_SECRET=cambia-esto
COOKIE_SECRET=cambia-esto     # cookies firmadas (invitado, anuncio)
COOKIE_SECURE=false           # true online (HTTPS)
TRUST_PROXY=0                 # número de saltos; online, 3 (verificado en Render, "Primer despliegue")
AD_MIN_SECONDS=5
SIGNED_URL_TTL_SECONDS=7200
LOG_LEVEL=info
CONTENT_DIR=./content

STORAGE_DRIVER=local          # local | r2
STORAGE_LOCAL_DIR=./storage
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=

PAYMENTS_DRIVER=fake          # fake | stripe (fake prohibido en producción)
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PRICE_ID=price_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_TEST_CLOCK_ID=

SEED_ADMIN_PASSWORD=
SEED_AUTHOR_PASSWORD=
SEED_PREMIUM_PASSWORD=
SEED_READER_PASSWORD=
```

`.env.test` (versionado, sin secretos): `DATABASE_URL=postgres://koma:koma@localhost:5432/koma_test`.

## Entornos de despliegue

La presentación se hace con el entorno que esté disponible ese día: online si hay red, local si no. Los dos tienen los mismos datos de seed, el mismo contenido importado y las mismas cuentas demo. Los datos de `npm run demo:data` (obras, lectores, lecturas y comentarios del panel del autor) solo existen en local: nunca van a producción. Excepción aprobada (idea 24): la actividad simulada de `npm run demo:activity:online` crea seis cuentas `@demo.test` en la web online y actúa solo a través de su API (sección «Pulido»).

|  | Local | Online |
| --- | --- | --- |
| Uso | Desarrollo y respaldo sin internet | Demo pública y enlaces compartibles |
| Web | Desarrollo: app en el host. Respaldo: contenedor `app` (`docker compose up`) | Render (plan gratuito) |
| Base de datos | Contenedor `db` (Postgres) con volumen: `koma` y `koma_test` | Neon (plan gratuito, conexión directa con SSL) |
| Imágenes | Disco (volumen) + URLs firmadas con HMAC | Cloudflare R2 + URLs prefirmadas |
| Pagos | Pago simulado mínimo | Stripe modo prueba + webhooks |
| Acceso | Desarrollo: `http://localhost:3000` (solo `127.0.0.1`). Demo: `http://koma.local` desde la LAN de confianza (mDNS, puerto 80) | HTTPS; `ALLOWED_ORIGINS` = solo su URL |
| Arranque | `docker compose up -d db` + `npm run dev` | Push a la rama principal |
| Build | `npm run build` | `npm ci --include=dev && npm run build` |

**Render (online):** `HOST=0.0.0.0`, porque Render espera la app en `0.0.0.0:$PORT`. En cada despliegue, comprobar en el log de build la línea "Using Node.js version…": debe ser 24.2 o superior, porque con una anterior `migrate` y `seed` terminarían sin hacer nada (`import.meta.main`).

**Primer despliegue (Render + Neon, bloque 1):**

1. **Neon:** la misma versión mayor de Postgres que el contenedor `db` (`postgres:18`) y, si se puede, la misma región que Render. `DATABASE_URL` = conexión **directa** (sin `-pooler`; las migraciones corren al arrancar) terminada en `?sslmode=verify-full`, en lugar de los parámetros que trae Neon (`sslmode=require`, `channel_binding=…`). `pg` 8 ya trata `require` como `verify-full`, pero lo avisa en el log y la v9 lo cambiará a la semántica de libpq, que no comprueba el certificado; `channel_binding` no lo lee.
2. **Render:** Web Service del repositorio, rama principal. Build `npm ci --include=dev && npm run build`; start `npm start`; *Health Check Path* `/api/health`.
3. **Variables en Render:** todas las de `.env.example` salvo `PORT` (la pone Render) y `SEED_*` (solo las usa el seed, desde local), con los valores de la columna "Online" del README donde cambien. `env.ts` también exige las que no cambian (`AD_MIN_SECONDS`, `SIGNED_URL_TTL_SECONDS`, `LOG_LEVEL`, `CONTENT_DIR`, `STORAGE_LOCAL_DIR`): si falta una, la app no arranca. `APP_URL` = `https://<servicio>.onrender.com`; `ALLOWED_ORIGINS`, ese mismo origen exacto, sin ruta ni barra final (`env.ts` rechaza otra forma y la app no arranca), o sin definir (toma el de `APP_URL`). `COOKIE_SECURE=true`; `JWT_SECRET` y `COOKIE_SECRET`, nuevos y distintos de los locales. Con `NODE_ENV=production`, `env.ts` no arranca sin `PAYMENTS_DRIVER=stripe` y sus tres `STRIPE_*`, ni, con `STORAGE_DRIVER=r2`, sin las cuatro `R2_*`. Las opcionales que no se usan (`STRIPE_TEST_CLOCK_ID` y, con `STORAGE_DRIVER=local`, las cuatro `R2_*`) se pueden omitir: `env.ts` trata igual una variable vacía y una ausente. `TRUST_PROXY=3` (verificado en el paso 5).
4. **Seed online**, desde local y después del primer arranque correcto en Render (es el que crea las tablas; sin ellas el seed falla). `.env.online` lleva los valores de Render (mismo `DATABASE_URL`, `NODE_ENV=production` y `PAYMENTS_DRIVER=stripe`, con el que la cuenta premium nace sin `premium_until`), un `PORT` y un `HOST` cualesquiera (`env.ts` los exige aunque el seed no abra puerto) y los `SEED_*` online, anotados en `docs/credenciales.local.md`. `npm run build && npm run seed:online`; la primera línea debe mostrar el host de Neon sin `-pooler`. Es idempotente.
5. **Verificación de `trust proxy` (RN-13)**. Hecha el 1-nov: 3 saltos (cliente, Cloudflare y proxy interno). El endpoint temporal `GET /api/debug/ip` ya está retirado; si hubiera que repetirla (otro servicio o cambios en la red de Render), se recupera de la historia de git (`git log -S /api/debug/ip`). Procedimiento:
   - Con `TRUST_PROXY=0`, `curl -s https://<servicio>.onrender.com/api/debug/ip`. Sin cabecera propia, la primera entrada de `xForwardedFor` es tu IP pública y `ip` todavía es la del último proxy (`remoteAddress`).
   - `TRUST_PROXY` = número de entradas de `xForwardedFor` en esa respuesta (Express cuenta los saltos desde el socket hacia la izquierda). Repetirlo varias veces: el número debe ser estable.
   - Fijarlo en Render y repetir: `ip` debe ser tu IP pública.
   - Suplantación: `curl -s -H 'X-Forwarded-For: 203.0.113.7' …/api/debug/ip`. `ip` sigue siendo tu IP; `203.0.113.7` solo aparece a la izquierda de `xForwardedFor`. Si sale como `ip`, el valor es demasiado alto: el cliente elegiría su IP y se saltaría los límites. Demasiado bajo, todos los clientes comparten la IP de un proxy y los límites los bloquean a la vez.
   - Anotar el valor en la bitácora. Ya fijado (no antes: el endpoint hace falta para medirlo), borrar en un solo commit: el endpoint (`server/src/app.ts`), su test (`server/src/tests/api/debug-ip.test.ts`), su fila del contrato de la API del bloque 1, la nota bajo el contrato y la mención del endpoint en RN-13 (la regla se queda con el número de saltos verificado).
6. **Comprobación:** `GET /api/health` → 200 con `X-Request-Id`; entrar con una cuenta demo desde el navegador (un 403 `CSRF` indica que `APP_URL` o `ALLOWED_ORIGINS` no coinciden con la URL real); los logs de Render, sin errores.
7. **Webhook de Stripe (modo prueba)**. Hecho el 2-nov en el sandbox: `stripe trigger customer.subscription.created` entregó `customer.subscription.created` e `invoice.paid` con 200, y el log muestra "Webhook de Stripe verificado" y la línea `request` con el mismo `requestId`; sin firma, 400 `VALIDATION_ERROR`. Procedimiento, después de desplegar el código con `PAYMENTS_DRIVER=stripe`:
   - Producto "Koma Premium" con precio recurrente mensual en EUR (su `price_…` va a `STRIPE_PRICE_ID`) y portal de cliente con cancelación y cambio de método de pago.
   - Workbench → Webhooks: destino `https://<servicio>.onrender.com/api/stripe/webhook`, versión de API `2026-10-28.endive` (la del SDK), formato *snapshot* y los eventos `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid` e `invoice.payment_failed`. Su `whsec_…` va a `STRIPE_WEBHOOK_SECRET` en Render; volver a desplegar.
   - Prueba: `stripe trigger customer.subscription.created` (CLI o Stripe Shell) → *Event deliveries* con 200 y, en el log, "Webhook de Stripe verificado" con `apiVersion` `2026-10-28.endive` y la línea `request` con el mismo `requestId`. Un `curl -X POST` sin firma → 400 (no 403: está fuera de CSRF).

**Checklist del día de la demo:** abrir la web online 5 minutos antes (Render despierta en 30–60 s); tener el entorno local levantado en paralelo; comprobar `GET /api/health` en ambos; entrar desde el móvil en `http://koma.local`; tener preparada la zona wifi del portátil como plan B, por si la red aísla a los clientes; ensayar el local con la red apagada (sin recursos externos e imágenes Docker ya descargadas).

Demo en la LAN, paso a paso (los comandos con `sudo` los ejecuta el desarrollador):

```bash
# 1. Avahi (mDNS)
sudo apt install avahi-daemon                  # si no está instalado
sudo systemctl enable --now avahi-daemon
systemctl status avahi-daemon                  # active (running)

# 2. Publicar koma.local. Opción recomendada: renombrar el equipo (Avahi anuncia <nombre>.local)
hostname                                       # anotar el nombre actual para restaurarlo después
sudo hostnamectl set-hostname koma             # y cambiar el nombre en la línea 127.0.1.1 de /etc/hosts
sudo systemctl restart avahi-daemon
#    Alternativa: publicar solo el nombre mientras el comando siga abierto (avahi-utils, sin sudo)
ip -4 addr show                                # IP del portátil en la wifi, p. ej. 192.168.1.40
avahi-publish -a -R koma.local 192.168.1.40

# 3. Cortafuegos, si ufw está activo (el puerto 80 de Docker no pasa por ufw)
sudo ufw status
sudo ufw allow 5353/udp comment 'mDNS'

# 4. Levantar la demo
mkdir -p storage                               # con tu usuario; si la crea Docker, es de root y la app no puede escribir
docker compose up --build
curl -i http://koma.local/api/health           # 200

# 5. Si un dispositivo no carga
avahi-resolve -n koma.local                    # debe devolver la IP del portátil
```

- Desde el móvil, en la misma wifi: abrir `http://koma.local/api/health` (`{"status":"ok","db":"ok"}`) y después `http://koma.local`, escribiendo `http://`. iOS resuelve `.local` de serie; en Android depende de la versión: probarlo antes del día de la demo.
- Si la red aísla a los clientes (wifi de invitados o de centros): zona wifi del portátil (plan B) y el móvil conectado a ella.
- **Plan C**, un dispositivo no resuelve `koma.local`: añadir `http://<IP del portátil>` a `ALLOWED_ORIGINS` en `docker-compose.yml` (`ALLOWED_ORIGINS: http://koma.local,http://localhost,http://192.168.1.40`) y recrear el contenedor con `docker compose up -d app` (`docker compose restart` no relee el archivo). Se entra por `http://192.168.1.40`, sin puerto. `APP_URL` no cambia, porque las redirecciones internas son relativas. Si la IP cambia, cambiar la entrada; quitarla al terminar y no versionarla.
- Puerto 80 ocupado (`address already in use` o `port is already allocated`): `sudo ss -ltnp 'sport = :80'` y `docker ps` para ver quién lo usa; pararlo (`sudo systemctl stop apache2`, nginx…). Si no se puede, publicar `"8080:3000"` y añadir el puerto a `APP_URL` y a `ALLOWED_ORIGINS` (`http://koma.local:8080`), sin versionar el cambio.

## Modelo de datos del MVP

Dieciséis tablas en nueve migraciones. La definición exacta (columnas, restricciones, índices, triggers y seeds por bloque) está en `docs/modelo_datos.md`; si difieren, manda ese documento. Claves: `INTEGER GENERATED ALWAYS AS IDENTITY`, salvo `audit_log` (`BIGINT`). Las tablas de relación (`comic_tags`) y las de clave natural (`settings`, `reading_credits`, `payment_events`, `schema_migrations`) no tienen `id`. Todas tienen `created_at` salvo `schema_migrations`; las editables, `updated_at`. Nombres en inglés y snake\_case.

| Tabla | Columnas clave | Restricciones |
| --- | --- | --- |
| `users` | `email`, `password_hash`, `display_name`, `role`, `is_author`, `status`, `token_version`, `premium_until`, `stripe_customer_id` | Único `lower(email)`; `role` ∈ user, admin; `status` ∈ active, suspended; `NOT (role = 'admin' AND is_author)` |
| `settings` | `key`, `value` (jsonb) | PK `key` |
| `audit_log` | Ver sección de auditoría | Triggers que impiden UPDATE, DELETE y TRUNCATE |
| `comics` | `slug`, `title`, `synopsis`, `author_id`, `author_credit`, `license`, `license_url`, `authorship_declared`, `is_adult`, `content_warning`, `cover_key`, `status`, `rejection_reason`, `deleted_at` | Único `slug`; `author_id` NULL = importada; `status` ∈ pending, approved, rejected |
| `tags` | `slug`, `name`, `type` | Único `slug`; `type` ∈ genre, theme |
| `comic_tags` | `comic_id`, `tag_id` | PK compuesta |
| `chapters` | `comic_id`, `number`, `title`, `status`, `rejection_reason`, `published_at`, `deleted_at` | `status` ∈ draft, pending, approved, rejected; único `(comic_id, number)` donde `deleted_at IS NULL AND status <> 'rejected'` |
| `panels` | `chapter_id`, `position`, `image_key`, `width`, `height` | Único `(chapter_id, position)` |
| `comments` | `panel_id`, `user_id`, `body`, `hidden_at`, `deleted_at` | `body` 1–500 |
| `chapter_reads` | `user_id`, `chapter_id`, `first_read_at`, `last_read_at`, `last_panel` | PK `(user_id, chapter_id)`; `last_panel` NULL en el MVP (fase 2) |
| `reading_credits` | `user_id`, `balance`, `period_started_at`, `reads_since_ad` | PK `user_id` |
| `chapter_read_counts` | `chapter_id`, `day`, `guest_reads`, `user_reads` | PK `(chapter_id, day)`; lecturas de invitados y registrados por separado |
| `ads` | `brand`, `body`, `image_key` (opcional), `active` | — |
| `subscriptions` | `user_id`, `provider` (`stripe` \| `fake`), `provider_subscription_id`, `status`, `current_period_end`, `cancel_at_period_end` | Único `provider_subscription_id` |
| `payment_events` | `id` (del proveedor), `type`, `received_at` | PK `id`: un evento repetido se ignora |
| `schema_migrations` | `version`, `applied_at` | PK `version` |

**Orden de migraciones:** `001_users` · `002_settings` · `003_audit_log` · `004_comics_tags` · `005_chapters_panels` · `006_comments` · `007_reading` · `008_ads` · `009_billing`. Después del MVP: `010_illustrations` (bloque 6), `011_authors` (fichas de autor, 1-dic) y `012_favorites` (corazones, 1-dic).

El token de anuncio del invitado y su progreso no usan tablas: van en cookies firmadas (RN-01). Releer un capítulo que reemplazó a otro (nuevo `chapter_id`) vuelve a consumir saldo: riesgo aceptado.

## Mapa de rutas HTML

Cada ruta sirve un HTML estático de `client/public/`; Express comprueba antes lo indicado y, si falla, responde la página de error con su código. El permiso de lectura de un capítulo no se resuelve aquí: la página carga y la API decide si muestra el capítulo, el anuncio, la invitación a registrarse o el muro de límite.

| Ruta | Página | Comprobación en servidor | Códigos |
| --- | --- | --- | --- |
| `/` | `home` | Con `q`, `tags` o `page` en la query, 302 a `/catalogo` con la misma query (enlaces antiguos, 1-dic) | 200, 302 |
| `/catalogo` | `catalog` | — (1-dic) | 200 |
| `/novedades` | `new-chapters` | — (1-dic) | 200 |
| `/generos` | `genres` | — (1-dic) | 200 |
| `/obra/:slug` | `comic` | Obra existe, aprobada y no retirada (autor dueño y admin ven `pending`) | 200, 404, 410 |
| `/autores/:slug` | `author-profile` | La ficha existe y tiene algo público (fichas de autor, 1-dic) | 200, 404 |
| `/leer/:slug` | — | Obra existe | 301 a `/leer/:slug/1` |
| `/leer/:slug/:numero` | `reader` | Obra aprobada y no retirada; capítulo `approved` y no retirado (autor dueño y admin ven `draft`/`pending`) | 200, 404, 410 |
| `/entrar`, `/registro` | `auth` | Si ya hay sesión, 303 a `next` validado con `safeNext` (si no vale, a `/`) | 200, 303 |
| `/perfil` | `profile` | Sesión | 200, 302 a `/entrar?next=` |
| `/premium` | `premium` | — | 200 |
| `/premium/gracias` | `premium` | Sesión; la página consulta `/api/me` hasta ver premium | 200, 302 |
| `/pago-simulado` | `fake-checkout` | Solo con `PAYMENTS_DRIVER=fake` (si no, 404); sesión | 200, 302 a `/entrar?next=/pago-simulado`, 404 |
| `/autor` | `author` | Sesión y `is_author` | 200, 302, 403 |
| `/crear` | `become-author` | Sesión; si es autor, 302 a `/autor` | 200, 302 |
| `/admin` | `admin` | Sesión y `role = admin` | 200, 302, 403 |
| `/comunidad` | `community` | — (el botón principal y el formulario de publicación, según la sesión, en el cliente; bloque 6. «Mis ilustraciones», en `/perfil` desde el 1-dic, D7) | 200 |
| `/tutoriales` | `tutorials` | — (bloque 6) | 200 |
| `/videos/:file` | — (vídeo) | Solo con `TUTORIAL_VIDEOS_DIR`; nombre `^[A-Za-z0-9_-]{11}\.mp4$` y archivo existente (bloque 6, D13) | 200, 206, 404 |
| `/files/:key` | — (imagen) | Solo con `STORAGE_DRIVER=local`; firma y caducidad válidas | 200, 403, 404 |
| Cualquier ruta con `/` final | — | — | 301 a la ruta sin `/` |
| Ruta inexistente | `errors/404` | — | 404 |

Open Graph (bloque 5): `/`, `/obra/:slug` y `/leer/:slug/:numero` llevan meta `og:*` y `twitter:card`, rellenadas por el servidor y escapadas. Las páginas de error no llevan.

## Contrato de la API del bloque 1

Los contratos de los bloques 2–4 se escriben aquí antes de empezar cada bloque. Rutas de la API en inglés; cuerpos en JSON camelCase; la sesión viaja en la cookie.

| Método y ruta | Entrada | Éxito | Errores |
| --- | --- | --- | --- |
| `POST /api/auth/register` | `email`, `password`, `displayName` | 201 `{ user }` + cookie | 400, 409 `EMAIL_TAKEN`, 429 |
| `POST /api/auth/login` | `email`, `password` | 200 `{ user }` + cookie | 400, 401 `INVALID_CREDENTIALS`, 403 `ACCOUNT_SUSPENDED`, 429 |
| `POST /api/auth/logout` | — | 204, borra la cookie | — |
| `GET /api/me` | — | 200 `{ user }` o `{ user: null }` si es invitado | — |
| `GET /api/health` | — | 200 `{ status: "ok", db: "ok" }` | 503 |
| `POST /api/stripe/webhook` | Cuerpo crudo del evento, firmado en `Stripe-Signature` | 200 `{ received: true }` | 400 `VALIDATION_ERROR` (firma ausente o no válida), 413 |

```ts
interface UserDto {
  id: number;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  isAuthor: boolean;
  isPremium: boolean;
  premiumUntil: string | null; // ISO 8601
}
```

`INVALID_CREDENTIALS` usa el mismo mensaje exista o no el correo.

Webhook de Stripe (prueba mínima del bloque 1): solo existe con `PAYMENTS_DRIVER=stripe`. Va después de `request-id` (sus dos líneas de log comparten `requestId`) y antes de `csrf` (exento: se valida la firma con `STRIPE_WEBHOOK_SECRET` y 5 min de tolerancia), `auth` y los `express.json`: lee el cuerpo crudo con `express.raw()` y el límite general de 100 kB. No toca la BD: `payment_events` y `syncSubscription` (RN-04) llegan en el bloque 4. En el log van solo `eventId`, `type`, `livemode` y `apiVersion` del evento; nunca la cabecera `Stripe-Signature` ni el cuerpo, tampoco en el `warn` de firma no válida, que lleva solo el motivo que da Stripe.

## Contrato de la API del bloque 2

Aprobado el 2-nov.

Catálogo, ficha y lector (CU-01 a CU-04, CU-12 y CU-24; RN-01 a RN-03 y RN-06 a RN-09). Solo se ven obras y capítulos `approved` y no retirados; el autor dueño y el admin verán también los suyos en `pending` o `draft` cuando lleguen en el bloque 3. Toda imagen va con URL firmada de `SIGNED_URL_TTL_SECONDS`.

| Método y ruta | Entrada | Éxito | Errores |
| --- | --- | --- | --- |
| `GET /api/tags` | — | 200 `{ tags: TagDto[] }` | — |
| `GET /api/tags/popular` (1-dic) | — | 200 `{ tags: TagDto[] }`: como mucho 4 géneros con lecturas, por las de 30 días (RN-19: invitados y registrados, hoy incluido), después total y después nombre. Solo obras y capítulos `approved` sin retirar; una obra suma a cada uno de sus géneros. Sin cifras | — |
| `GET /api/featured-comics` (1-dic) | — | 200 `{ comics: ComicCardDto[] }`: 6 obras públicas por lecturas de 30 días (RN-19), después total y después la más nueva; las que no tienen lecturas completan la lista. Sin cifras | — |
| `GET /api/tags/with-comics` (1-dic) | — | 200 `{ tags: TagDto[] }`: géneros con al menos una obra pública (la condición del catálogo: ninguna baldosa de /generos lleva a una página vacía), por nombre y después slug. Sin cifras | — |
| `GET /api/new-chapters?page=n` (1-dic) | `page` ≥ 1 (por defecto 1) | 200 `{ chapters: NewChapterDto[], page, pageSize: 24, total }`. `NewChapterDto = { comic: { slug, title, authorCredit, authorSlug, coverUrl }, number, title, publishedAt, moreSameDay }`: una tarjeta por obra con su último capítulo público (`published_at`, después número e id); `moreSameDay`, otros capítulos públicos de la obra del mismo día de Madrid. Solo obras y capítulos `approved` sin retirar (RN-06); `total`, obras con algún capítulo público; orden por ese `published_at` DESC y el id del capítulo. Sin cifras ni permisos de lectura | 400 |
| `GET /api/comics` | Query: `q` (0–100 caracteres), `tags` (slugs separados por comas, hasta 10), `page` (≥ 1) | 200 `{ comics: ComicCardDto[], page, pageSize, total }`, de la más reciente a la más antigua | 400 |
| `GET /api/comics/:slug` | — | 200 `{ comic: ComicDto }` | 404 `NOT_FOUND`, 410 `GONE` |
| `GET /api/comics/:slug/ad` | — | 200 `{ ad: AdDto \| null, adToken, minSeconds }` | 404, 410 |
| `POST /api/comics/:slug/chapters/:number/read` | Cabecera `X-Ad-Token` (solo invitado en el cap. 3) | 200 `{ reading: ReadingDto }` | 401 `UNAUTHENTICATED`, 403 `AD_NOT_COMPLETED`, 403 `READING_LIMIT` (+ `retryAt`), 404, 410 |
| `GET /files/:key?exp=&sig=` | Solo con `STORAGE_DRIVER=local` | 200 imagen, en caché privada hasta `exp` | 403 (firma o caducidad), 404 (clave no válida o inexistente) |

```ts
interface TagDto {
  slug: string;
  name: string;
  type: 'genre' | 'theme';
}

interface ComicCardDto {
  slug: string;
  title: string;
  authorCredit: string;
  authorSlug: string | null; // ficha de autor (1-dic); null sin ficha
  coverUrl: string | null; // firmada; null si no tiene portada
  tags: TagDto[];
}

interface ComicDto extends ComicCardDto {
  synopsis: string;
  publishedBy: string | null; // nombre visible del autor; null = "la plataforma" (obra importada, RN-07)
  license: string;
  licenseUrl: string | null;
  contentWarning: string | null; // RN-08
  chapters: ChapterSummaryDto[]; // por número
}

interface ChapterSummaryDto {
  number: number;
  title: string;
  publishedAt: string; // ISO 8601
  access: 'free' | 'ad' | 'account' | 'balance'; // qué exige leerlo a quien consulta (RN-01, RN-02)
  read: boolean; // ya leído por este usuario (chapter_reads); false para el invitado
}

interface AdDto {
  brand: string;
  body: string;
  imageUrl: string | null; // firmada; null = tarjeta de texto
}

interface ReadingDto {
  comic: { slug: string; title: string; contentWarning: string | null };
  chapter: { number: number; title: string; prev: number | null; next: number | null };
  panels: { position: number; url: string; width: number; height: number }[]; // la viñeta n es #v-n (RN-09); px, para reservar su hueco
  ads: { interstitial: AdDto | null; end: AdDto | null }; // RN-03; los dos null para invitado, premium y admin
  balance: { balance: number; max: number; retryAt: string | null } | null; // solo registrado sin premium
}
```

- **Catálogo (CU-01):** `q` busca en el título y en el autor (`author_credit`) con `ILIKE`, escapando `%` y `_`. `tags` combina con Y (consulta de `modelo_datos.md`); un slug que no existe deja la lista vacía. Página de 24 obras (constante). Sin orden por tendencias: el de la maqueta queda sin función.
- **Ficha (CU-02):** 404 si la obra no existe o no está aprobada; 410 si está retirada (RN-06). `access` vale `free` (caps. 1–2, ya leído, premium o admin), `ad` (invitado, cap. 3), `account` (invitado, cap. 4 en adelante) o `balance` (registrado, gasta 1 de saldo).
- **Lectura (CU-03, CU-04, CU-12, CU-24):** es `POST` porque registra la lectura (ningún GET modifica datos; pasa el control CSRF). Se decide en este orden:
  1. Obra y capítulo existen y están aprobados (404) y no retirados (410).
  2. Admin y premium leen siempre, sin anuncios ni saldo.
  3. Caps. 1–2: libres para todos y sin consumo.
  4. Invitado: el cap. 3 exige un `X-Ad-Token` válido (misma obra, emitido hace al menos `AD_MIN_SECONDS` y como mucho 30 min); si no, 403 `AD_NOT_COMPLETED`. Del cap. 4 en adelante, 401 `UNAUTHENTICATED`: el lector muestra la invitación a registrarse y no redirige.
  5. Registrado: si ya lo leyó, no consume; si no, gasta 1 del saldo recalculado (RN-02, fila con `SELECT … FOR UPDATE`). Sin saldo, 403 `READING_LIMIT` con `retryAt`.
- **Efectos de la lectura,** en una transacción: `chapter_reads` (primera lectura o `last_read_at`), `reading_credits` (saldo y `reads_since_ad`) y `chapter_read_counts` (`user_reads` en la primera lectura; `guest_reads` si el capítulo no está en la cookie firmada del invitado, con sus últimos 50 ids). No cuentan el autor dueño ni el admin. "Recargar" (CU-03) repite la petición: URLs firmadas nuevas, sin volver a consumir.
- **Anuncios (RN-03):** el registrado recibe `ads.end` en cada capítulo y `ads.interstitial` cuando `reads_since_ad` llega a 5 primeras lecturas, que lo pone a 0. Se eligen al azar entre los activos. El intersticial va al final del bloque (recortable).
- **Token de anuncio (RN-01):** lo da `GET /api/comics/:slug/ad`, que no guarda nada. Sin anuncios activos (solo si no se ejecutó el seed), `ad` es `null` y el token se emite igual: el lector muestra la cuenta atrás sin tarjeta y el cap. 3 no queda bloqueado (aprobado el 2-nov). Es `comicId.startedAt` en base64url más su HMAC-SHA256, con una clave derivada de `COOKIE_SECRET` (etiqueta `ad-token`), sin variable nueva. Viaja en la cabecera `X-Ad-Token`, nunca en la URL, para que no quede en los logs: `api.ts` acepta cabeceras opcionales por petición, y las llamadas que no las pasan no cambian.
- **`/files/:key` (driver local):** la firma es un HMAC-SHA256 de `key` y `exp` (segundos Unix) con una clave derivada de `COOKIE_SECRET` (etiqueta `files`). La clave se valida con la regex del plan antes de tocar el disco. Con `r2`, las URLs son prefirmadas de R2.
- **Páginas:** `/obra/:slug` y `/leer/:slug/:numero` hacen las comprobaciones del mapa de rutas (404, 410) y piden los datos a la API; `/leer/:slug` → 301 a `/leer/:slug/1`.
- **Importación (RN-18):** en `comic.json`, `licenseUrl` y `contentWarning` admiten `null` y el título de capítulo es opcional. El ancho y el alto de cada viñeta se leen de la cabecera del archivo (JPEG, PNG o WebP, sin dependencias) y se guardan en `panels`; el lector los pone en `<img width height>` para que la página no salte mientras cargan.

## Contrato de la API del bloque 3

Aprobado el 4-nov. (Dn) remite a la decisión aprobada del informe de arranque del bloque (bitácora).

Comunidad y autor (CU-05, CU-06, CU-13, CU-23, CU-28 a CU-31; RN-05 a RN-07, RN-09 a RN-13, RN-15, RN-17 y RN-19). Migración 006. Sin variables de entorno nuevas ni cambios en el seed. La aprobación y la moderación (ocultar y eliminar comentarios ajenos) son del bloque 4: en este bloque una obra o un capítulo enviados se quedan en `pending` (los tests los aprueban con SQL).

**Comunes a todo el bloque:**

- Textos: sin espacios al principio ni al final y con la longitud contada en puntos de código (como RN-12 y el `char_length` de la BD), no en unidades UTF-16. Sin caracteres de control, salvo el salto de línea en la sinopsis y en los comentarios (`\r\n` se guarda como `\n`). Límites en `config/limits.ts`, duplicados en el cliente (D5).
- Propiedad: se comprueba en el servicio con `permissions.ts`. Una obra que no existe da 404; una ajena, 403 `FORBIDDEN` (CU-29: "la obra no le pertenece"); una retirada, 410.
- Capítulo vivo: el de ese número con `deleted_at IS NULL` y `status <> 'rejected'` (único por `chapters_comic_number_uq`). Las rutas del autor con `:number` actúan siempre sobre él.
- Toda acción auditada escribe en `audit_log` con el mismo `client` de su `withTransaction`. `before` y `after`, solo con los campos cambiados.

### Comentarios por viñeta (CU-05, CU-13; RN-11, RN-13)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/comics/:slug/chapters/:number/panels/:position/comments` | Público (D1) | Query: `page` (≥ 1) | 200 `{ comments: CommentDto[], page, pageSize, total }` | 400, 404, 410 | — |
| `POST /api/comics/:slug/chapters/:number/panels/:position/comments` | `requireAuth` y poder leer el capítulo sin gastar saldo (D2) | `body` | 201 `{ comment: CommentDto }` | 400, 401, 403 `FORBIDDEN`, 404, 410, 429 | — (la tabla no tiene `comment.create`) |
| `DELETE /api/comments/:id` | `requireAuth`; solo quien lo escribió (servicio) | — | 204 | 401, 403 `FORBIDDEN`, 404, 409 `CONFLICT`, 410 `GONE` | `comment.delete_own` |

```ts
interface CommentDto {
  id: number;
  body: string;       // texto plano; el cliente lo pinta con textContent
  authorName: string; // nombre visible de quien lo escribió (también si está suspendido: RN-15)
  createdAt: string;  // ISO 8601
  mine: boolean;      // lo escribió quien consulta (puede borrarlo); false para el invitado
}

// Ampliación del ReadingDto del bloque 2 (D3): cada viñeta lleva su contador.
interface ReadingPanelDto {
  position: number;
  url: string;
  width: number;
  height: number;
  comments: number; // sin ocultos ni eliminados (consulta de modelo_datos.md); 0 en la vista previa
}
```

- **Viñeta:** la obra y el capítulo deben ser públicos (404 y 410, como la lectura) y `:position`, una viñeta existente (404). Los comentarios cuelgan de la viñeta: un capítulo de reemplazo empieza sin comentarios (riesgo aceptado).
- **Lista (CU-05):** sin ocultos ni eliminados (un oculto no lo ve nadie, tampoco su autor), del más antiguo al más reciente (`created_at, id`), 50 por página (D4).
- **Publicar (CU-13):** `body` de 1 a 500 caracteres (RN-11). Quien comenta debe poder leer el capítulo sin gastar nada: `chapterAccess(...)` = `free` (caps. 1–2, ya leído, premium, admin o su obra); si no, 403 `FORBIDDEN` (D2). Limitador de 5 / min por usuario después de `validate` y `requireAuth` (RN-13); cuenta cada intento validado.
- **Borrar el propio:** el orden de comprobación es 404 (no existe u oculto, D15), 403 (ajeno: no revela si se retiró), 410 (su obra o su capítulo se retiraron, RN-06, como el resto de lo retirado; sin cambios ni auditoría) y 409 (ya eliminado, RN-11). Pone `deleted_at = now()`; la auditoría lleva `before { deletedAt: null }` y `after { deletedAt }`, sin el texto.
- **Moderación** (`comment.hide`, `comment.delete`): bloque 4.

### Compartir viñeta e iconos (CU-06; sin API)

- Enlace absoluto `location.origin` + `/leer/:slug/:numero#v-:n` (RN-09).
- Orden: Web Share (`navigator.share`, que solo existe en contexto seguro) → si no existe o falla, un `<input readonly>` con el enlace ya seleccionado y "Copiar enlace" (solo si existe `navigator.clipboard`). Si el usuario cancela el menú nativo (`AbortError`), no se muestra nada. En `http://koma.local` solo queda el `<input>`.
- "Ocultar iconos de comentarios": preferencia en `localStorage` con `try/catch` (idea 4).

### Perfil (CU-23; RN-12, RN-13, RN-15)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `PATCH /api/me` | `requireAuth` | `displayName` | 200 `{ user: UserDto }` | 400, 401 | `user.update_profile` (`displayName` antes y después; sin cambio, sin entrada) |
| `POST /api/auth/password` (D12) | `requireAuth` | `currentPassword`, `newPassword` | 200 `{ user: UserDto }` + cookie nueva | 400 (también la contraseña actual incorrecta, en `fields.currentPassword`), 401, 429 (D11) | `user.password_change` (sin `before` ni `after`) |

- `displayName`: la regla del registro (RN-12). El correo no se edita en el MVP.
- `newPassword`: RN-12 (`passwordProblem`); `currentPassword`: como en el login (obligatoria, ≤ 72 bytes).
- **Cambio de contraseña (RN-15):** el hash se calcula fuera de la transacción; dentro van el hash nuevo, `token_version + 1` y la auditoría. La respuesta trae un JWT nuevo en la cookie y las demás sesiones dejan de valer.
- **Límite (D11):** 5 contraseñas actuales incorrectas / 15 min por usuario; acertar pone el contador a cero. Va después de `validate`.

### Obras del autor (CU-28, CU-30; RN-05 a RN-07, RN-09, RN-17)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/author/comics` | `requireAuthor` | — | 200 `{ comics: AuthorComicDto[] }`, de la más reciente a la más antigua, sin las retiradas | 401, 403 | — |
| `POST /api/author/comics` | `requireAuthor` | `CreateComicInput` | 201 `{ comic: AuthorComicDto }` | 400, 401, 403 | `comic.create` |
| `PUT /api/author/comics/:slug/cover` | `requireAuthor` + dueño; limitador de subidas | `multipart/form-data`, campo `image` | 200 `{ comic: AuthorComicDto }` | 400, 401, 403, 404, 409 (rechazada, D8), 410, 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE`, 429 | `comic.update` (`coverKey`) |
| `PATCH /api/author/comics/:slug` (recortable) | `requireAuthor` + dueño | Los campos de `CreateComicInput`, todos opcionales, salvo `authorshipDeclared` | 200 `{ comic: AuthorComicDto }` | 400, 401, 403, 404, 409 (rechazada, D8), 410 | `comic.update` |
| `POST /api/comics/:slug/withdraw` (D13) | `requireAuth`; autor dueño o admin (servicio) | — | 204 | 401, 403, 404, 409 `CONFLICT` (ya retirada) | `comic.withdraw` |

```ts
// D6: lista cerrada y sin licencias NC; la URL la pone el servidor.
type LicenseCode = 'all-rights-reserved' | 'cc-by-4.0' | 'cc-by-sa-4.0' | 'cc0-1.0';

interface CreateComicInput {
  title: string;                 // 1–100 (D5)
  synopsis: string;              // 1–1000, admite saltos de línea
  authorCredit: string;          // 1–100: el creador original (RN-07); el formulario propone el nombre visible
  license: LicenseCode;
  tags: string[];                // 1–10 slugs existentes, al menos uno de tipo genre (D5)
  contentWarning: string | null; // 1–200 o null (RN-08)
  isAdult: boolean;              // RN-17
  authorshipDeclared: true;      // obligatoria (RN-07, CU-28); false o ausente → 400
}

interface AuthorComicDto {
  slug: string;
  title: string;
  synopsis: string;
  authorCredit: string;
  license: LicenseCode;
  licenseUrl: string | null;
  tags: TagDto[];
  contentWarning: string | null;
  isAdult: boolean;
  coverUrl: string | null; // firmada
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null; // CU-28: se muestra el motivo
  createdAt: string; // ISO 8601
  chapters: AuthorChapterSummaryDto[]; // por número, sin los retirados; los rechazados, con su motivo
}

interface AuthorChapterSummaryDto {
  number: number;
  title: string;
  status: 'draft' | 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  panelCount: number;
  publishedAt: string | null; // ISO 8601; null si nunca se aprobó
}
```

- **Licencias (D6):** `all-rights-reserved` → "Todos los derechos reservados" (sin URL); `cc-by-4.0` → "CC BY 4.0"; `cc-by-sa-4.0` → "CC BY-SA 4.0"; `cc0-1.0` → "CC0 1.0". Las tres CC, con su URL `…/deed.es` de creativecommons.org. En `comics.license` se guarda el texto visible, el mismo formato que las obras importadas.
- **Alta (CU-28):** nace `pending`, con `author_id` = el usuario y `authorship_declared = true` (RN-05, RN-07). Un slug de etiqueta inexistente o ninguna de tipo `genre` → 400 en `fields.tags`. `isAdult: true` se guarda, pero la obra no se podrá aprobar (RN-17): el formulario lo avisa. La auditoría guarda en `after` el slug, el título, el estado, `isAdult`, la licencia y las etiquetas.
- **Slug (RN-09):** sale del título: minúsculas, sin acentos (NFD sin marcas diacríticas), cada tramo que no sea `[a-z0-9]` se convierte en un guion, sin guiones en los extremos y con 80 caracteres como mucho; si queda vacío, `obra`. Si ya existe (también una retirada), se añade `-2`, `-3`… Si dos altas chocan a la vez (23505), se reintenta. No cambia nunca, aunque cambie el título. Es una función pura (`comics.rules.ts`).
- **Portada (D7):** opcional. Pasa las mismas comprobaciones que una viñeta (RN-10). La clave es nueva y la anterior se borra del almacenamiento después del `COMMIT`; si ese borrado falla, queda un aviso en el log.
- **Editar (CU-30, recortable; nivel 2 de la contingencia):** sin reaprobación. El slug no cambia. `isAdult` solo cambia mientras la obra no está aprobada (si lo está, 400, D14).
- **Retirar (CU-30, RN-06):** `deleted_at = now()`. La ficha, el lector y la API pública responden 410, y los comentarios quedan ocultos con la obra. El admin puede retirar cualquiera (su botón llega en el bloque 4).

### Capítulos y viñetas (CU-29, CU-30; RN-05, RN-09, RN-10, RN-13)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `POST /api/author/comics/:slug/chapters` | `requireAuthor` + dueño | `number`, `title?` | 201 `{ chapter: AuthorChapterDto }` | 400, 401, 403, 404, 409 `CONFLICT` (número en uso u obra rechazada), 410 | `chapter.create` |
| `GET /api/author/comics/:slug/chapters/:number` | `requireAuthor` + dueño | — | 200 `{ chapter: AuthorChapterDto }` | 401, 403, 404, 410 | — |
| `POST /api/author/comics/:slug/chapters/:number/panels` | `requireAuthor` + dueño; limitador de subidas | `multipart/form-data`, campo `image` | 201 `{ panel: AuthorPanelDto }` | 400 (sin archivo; la imagen 151), 401, 403, 404, 409 (no es borrador), 410, 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE`, 429 | — |
| `DELETE /api/author/comics/:slug/chapters/:number/panels/:position` | `requireAuthor` + dueño | — | 204 | 401, 403, 404, 409 (no es borrador), 410 | — |
| `PATCH /api/author/comics/:slug/chapters/:number/panels/:position` | `requireAuthor` + dueño | `position` (nueva) | 200 `{ chapter: AuthorChapterDto }` | 400 (posición fuera de 1…n), 401, 403, 404, 409 (no es borrador), 410 | — |
| `POST /api/author/comics/:slug/chapters/:number/submit` | `requireAuthor` + dueño | — | 200 `{ chapter: AuthorChapterDto }` | 400 `VALIDATION_ERROR` sin `fields` (sin viñetas), 401, 403, 404, 409 (no es borrador), 410 | `chapter.submit` |
| `POST /api/author/comics/:slug/chapters/:number/withdraw` | `requireAuthor` + dueño | — | 204 | 401, 403, 404, 410 | `chapter.withdraw` |

```ts
interface AuthorChapterDto extends AuthorChapterSummaryDto {
  panels: AuthorPanelDto[]; // por posición
}

interface AuthorPanelDto {
  position: number;
  url: string; // firmada
  width: number; // px, leídos de la cabecera del archivo
  height: number;
}
```

- **Crear (CU-29):** `number`, entero de 1 a 2³¹ − 1 (el formulario propone el siguiente libre, D22); `title`, de 1 a 100 o, si falta, "Capítulo N" (solo al crearlo, D21). Nace `draft`. Se admite en una obra `pending` o `approved`; en una `rejected`, 409 (D8). Un número ocupado por un capítulo vivo da 409 "El número de capítulo ya está en uso" (23505 en `chapters_comic_number_uq`). El de un retirado o rechazado se reutiliza y hereda su URL (RN-09).
- **Subir una viñeta (RN-10, RN-13):**
  - Middlewares en orden: `validate` (params) → `requireAuthor` → limitador de subidas (100 / h por usuario; cuenta cada intento validado, portada incluida, D19) → `upload` → servicio. Excepción a RN-13 (aprobada el 17-nov): el archivo solo se comprueba después de multer, así que un 400 sin archivo cuenta como intento; igual en las ilustraciones («Contrato de la API del bloque 6», «Publicar»).
  - `upload`: multer en disco (`os.tmpdir()`), un solo archivo en el campo `image`, sin campos de texto y 5 MB como mucho (si no, 413 `FILE_TOO_LARGE`).
  - Servicio: la firma de la cabecera debe ser JPEG, PNG o WebP (`utils/image.ts`; si no, 415 `UNSUPPORTED_FILE`), y de ella salen el ancho y el alto. Clave `UUID.ext` del servidor y `storage.put` desde el temporal, que se borra siempre (`finally`).
  - Con el capítulo bloqueado (`FOR UPDATE`): con 150 viñetas ya, 400; la posición nueva es `max + 1`. Si la transacción falla después de `put`, la imagen queda huérfana (riesgo aceptado de los borradores).
- **Eliminar una viñeta (RN-05):** solo en `draft`. Borrado físico y recompactación con la restricción diferida (`modelo_datos.md`). La imagen se borra del almacenamiento después del `COMMIT`, con un método nuevo del driver, `remove(key)` (local: `unlink`; R2: `DeleteObject`). No hay acción de auditoría para las viñetas: el borrador nunca fue público.
- **Enviar a revisión (RN-05):** de `draft`, con al menos una viñeta, a `pending`. Sin viñetas, 400 `VALIDATION_ERROR` sin `fields`: el error es del capítulo, no de un campo del cuerpo (no lleva cuerpo). Desde `pending` ya no se edita: se retira y se sube otro.
- **Retirar (CU-30):** desde `draft`, `pending` o `approved`, `deleted_at = now()`. Si estaba aprobado, el lector responde 410 y deja de salir en la ficha. El número queda libre.
- **Reordenar viñetas (RN-05, D9):** solo en `draft`. Mueve la viñeta de `position` a la posición nueva y desplaza las intermedias, en una transacción con el capítulo bloqueado (`FOR UPDATE`) y la restricción diferida (`modelo_datos.md`). La misma posición responde 200 sin cambios. Sin auditoría, como el resto de operaciones del borrador. En `/autor`, los botones ↑↓ de la maqueta mueven una posición; el primero no sube y el último no baja (`disabled`), y el cambio se anuncia en una región `aria-live`.

### Vista previa del dueño y del admin (mapa de rutas; D10, recortable)

- `GET /api/comics/:slug` y `/obra/:slug`: el autor dueño y el admin también ven la obra en `pending`. `ComicDto` gana `status`, y cada `ChapterSummaryDto` gana `status` y pasa a `publishedAt: string | null`. Para ellos, `chapters` incluye los capítulos vivos en `draft` y `pending` (con `access: 'free'`). Para los demás, nada cambia: todo es `approved`.
- `POST /api/comics/:slug/chapters/:number/read` y `/leer/:slug/:numero`: el autor dueño y el admin leen también un capítulo `draft` o `pending` de una obra no retirada. No se escribe en `chapter_reads`, `reading_credits` ni en las estadísticas; `ads` y `balance` van a `null`, cada `comments` vale 0 y no se abre el panel de comentarios (solo se comenta en un capítulo `approved`). `prev` y `next` recorren los capítulos que esa persona puede ver.
- `ReadingDto` gana `preview: boolean`: `true` solo en esa vista previa (capítulo `draft` o `pending`, u obra `pending`), y `false` en cualquier lectura normal, también la del admin o la del dueño en un capítulo aprobado. Con él, el cliente decide si avisa de la vista previa y si oculta los iconos de comentarios: `ads` y `balance` a `null` y los comentarios a 0 también salen para el admin en una lectura normal.

### Panel del autor (CU-31 recortado; RN-19)

Ampliación aprobada el 6-nov. El panel de `/autor` (resumen, lecturas y comentarios recientes) se carga con una sola petición. Sin tablas nuevas: lee `chapter_read_counts`, `comments` y `users.created_at`. Sin punto de abandono ni puntos recibidos (fase 2). Las donaciones son una tarjeta estática "Próximamente" en el HTML, sin datos ni API (fase 3).

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/author/dashboard` | `requireAuthor`; el SQL filtra por el `author_id` del usuario (sin `:slug`: no se puede pedir nada ajeno) | — | 200 `{ dashboard: AuthorDashboardDto }` | 401, 403 | — (solo lectura, sin limitador) |

```ts
interface ReadsDto {
  total: number;
  last7: number;  // de hoy − 6 a hoy
  last30: number; // de hoy − 29 a hoy
}

interface AuthorDashboardDto {
  displayName: string;
  authorSince: string; // users.created_at (ISO 8601): "En Koma desde"
  today: string;       // 'YYYY-MM-DD' en Europe/Madrid: el día de referencia de last7 y last30
  comics: { pending: number; approved: number; rejected: number };
  chapters: { draft: number; pending: number; approved: number; rejected: number };
  reads: ReadsDto;     // todas sus obras
  works: AuthorWorkReadsDto[];
  recentComments: AuthorRecentCommentDto[];
}

interface AuthorWorkReadsDto {
  slug: string;
  title: string;
  status: 'pending' | 'approved' | 'rejected';
  reads: ReadsDto; // = suma de sus capítulos
  chapters: { number: number; title: string; reads: ReadsDto }[]; // los approved vivos, por número
}

interface AuthorRecentCommentDto {
  id: number;
  body: string;       // texto plano; el cliente lo pinta con textContent
  authorName: string;
  createdAt: string;  // ISO 8601
  comic: { slug: string; title: string };
  chapterNumber: number;
  panelPosition: number; // el cliente enlaza a /leer/:slug/:numero#v-:posición
}
```

- **Lecturas (RN-19):** `guest_reads + user_reads` de `chapter_read_counts`. `user_reads` cuenta lectores registrados únicos por capítulo y `guest_reads` las lecturas de invitados (por su cookie): no son visitas. Las ventanas se cuentan con el día de `Europe/Madrid`, el mismo con el que se escriben las filas. Una obra o un capítulo sin lecturas dan ceros.
- **Qué entra:** solo las obras del usuario y sin retiradas, como `GET /api/author/comics`. En `works[].chapters` y en las sumas, solo capítulos `approved` sin retirar: así la suma de los capítulos coincide siempre con la de la obra. `works` va de la obra más reciente a la más antigua.
- **Recuentos:** obras por estado, sin retiradas. Capítulos por estado, sin retirados, de obras no retiradas; un capítulo rechazado sigue contando como rechazado aunque tenga sustituto vivo.
- **Comentarios recientes:** los 10 más nuevos (`created_at DESC, id DESC`) en sus obras, sin ocultos ni eliminados, solo de capítulos `approved` sin retirar de obras sin retirar. Incluye los del propio autor.
- **Motivos de rechazo:** ya los trae `GET /api/author/comics`; el panel no los repite.

### Páginas

Ya figuran en el mapa de rutas; se implementan en este bloque.

| Ruta | Página | Comprobación en servidor | Códigos |
| --- | --- | --- | --- |
| `/perfil` | `profile` | Sesión | 200, 302 a `/entrar?next=/perfil` |
| `/autor` | `author` | Sesión e `isAuthor` (un admin nunca lo es) | 200, 302 a `/entrar?next=/autor`, 403 |
| `/crear` | `become-author` | Sesión; si es autor, 302 a `/autor` | 200, 302 |
| `/obra/:slug`, `/leer/:slug/:numero` | `comic`, `reader` | Se añade la vista previa del dueño y del admin (D10) | Los de siempre |

- `/autor` es una sola página: la obra y el capítulo abiertos van en `?obra=<slug>&capitulo=<n>`, y la vista de nueva obra en `?vista=nueva-obra`; los lee el cliente (D18). La única ruta nueva del servidor es `/crear`.

### Errores de las subidas

- Sin códigos nuevos. `error-handler` traduce los de multer: `LIMIT_FILE_SIZE` → 413 `FILE_TOO_LARGE`; `LIMIT_FILE_COUNT`, `LIMIT_UNEXPECTED_FILE`, `LIMIT_FIELD_COUNT` y `LIMIT_PART_COUNT` → 400 `VALIDATION_ERROR`. En las ilustraciones (bloque 6), `LIMIT_FIELD_VALUE` (un texto de más de 4 KB) → 400 en el campo que se pasa (`title`, `description` o `tags`); con otro nombre de campo, el mensaje general en `fields.image`. Sin archivo (incluida una petición que no es `multipart/form-data`) → 400 en `fields.image`.
- Permiso y limitador van antes de multer: un 401, 403 o 429 no escribe nada en disco. Si multer corta la subida (413 o 400), no queda el archivo parcial en el temporal (lo comprueba un test).

## Contrato de la API del bloque 4

Aprobado el 8-nov. (Dn) remite a la decisión aprobada del informe de arranque del bloque (bitácora).

Admin y Stripe (CU-21, CU-27, CU-32, CU-33, CU-35, CU-36 y CU-40; RN-04, RN-05, RN-09, RN-11 y RN-14 a RN-17). Migración 009 y seed del bloque 4 (`modelo_datos.md`). Sin variables de entorno nuevas (`STRIPE_TEST_CLOCK_ID` ya existe), sin dependencias nuevas y sin códigos de error nuevos. Online, Stripe en modo prueba con el producto, el precio, el portal y el destino del webhook creados en el bloque 1; en local, el pago simulado (`env.ts` lo rechaza en producción).

**Comunes a todo el bloque:**

- Rutas del admin bajo `/api/admin/*`, con `requireAdmin` en su router (D1): sin sesión, 401; sin rol admin, 403 `FORBIDDEN`.
- Las reglas, en `permissions.ts` y en funciones puras (`*.rules.ts`). El estado se comprueba en el servicio con la fila bloqueada (`SELECT … FOR UPDATE`) dentro de su `withTransaction`: de dos admins que actúan a la vez sobre lo mismo, uno recibe 409.
- Toda acción auditada escribe en `audit_log` con el mismo `client`. `before` y `after`, solo con los campos cambiados y en camelCase. `entityId` = el id de nuestra tabla; nunca ids de Stripe (cliente, suscripción, evento), `token_version` ni datos de pago.
- Una acción ya hecha (aprobar lo que no está `pending`, ocultar un oculto, suspender a un suspendido…) → 409 `CONFLICT`, como en el bloque 3.
- Textos (motivo de rechazo, búsquedas): la regla común del bloque 3 (`utils/text.ts`); límites en `limits.ts`, duplicados en el cliente.
- Listas del admin: `page` (≥ 1), 50 por página (`ADMIN_PAGE_SIZE`) y respuesta `{ …, page, pageSize, total }`. `q` de 0 a 100 caracteres con `ILIKE`, escapando `%` y `_`.

### Aprobación de contenido (CU-32; RN-05, RN-09, RN-17)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/admin/review` | `requireAdmin` | — | 200 `{ items: ReviewItemDto[], counts: { comics, chapters } }`, del envío más antiguo al más reciente | 401, 403 | — |
| `POST /api/admin/comics/:slug/approve` | `requireAdmin` | — | 204 | 401, 403, 404, 409 `CONFLICT` (no está `pending`, o está marcada +18), 410 | `comic.approve` |
| `POST /api/admin/comics/:slug/reject` | `requireAdmin` | `reason` | 204 | 400, 401, 403, 404, 409 (no está `pending`), 410 | `comic.reject` |
| `POST /api/admin/comics/:slug/chapters/:number/approve` | `requireAdmin` | — | 204 | 401, 403, 404, 409 (no está `pending`, u obra rechazada), 410 (obra retirada) | `chapter.approve` |
| `POST /api/admin/comics/:slug/chapters/:number/reject` | `requireAdmin` | `reason` | 204 | 400, 401, 403, 404, 409 (no está `pending`, u obra rechazada), 410 | `chapter.reject` |

```ts
interface ReviewItemDto {
  kind: 'comic' | 'chapter';
  comic: {
    slug: string;
    title: string;
    status: 'pending' | 'approved';  // un capítulo puede llegar con su obra aún en revisión (D2)
    publishedBy: string;             // nombre visible del autor (las importadas nunca están pending)
    isAdult: boolean;                // RN-17
    contentWarning: string | null;   // RN-08
  };
  chapter: { number: number; title: string; panelCount: number } | null; // null si kind = 'comic'
  submittedAt: string; // ISO 8601. Obra: created_at; capítulo: updated_at (el envío es su último cambio, RN-05)
}
```

- **Cola:** obras `pending` y capítulos vivos `pending` (los `draft` no llegan: CU-32), sin obras ni capítulos retirados ni capítulos de obras rechazadas (D2). Hasta 100 de cada tipo (`REVIEW_QUEUE_MAX`); `counts` da el total real. El admin revisa con la vista previa del bloque 3 (`/obra/:slug` y `/leer/:slug/:numero`).
- **Aprobar una obra:** de `pending` a `approved`. Con `is_adult = true`, 409 "Las obras +18 no se pueden aprobar en el MVP" (RN-17); el admin la rechaza con motivo, igual que una +18 sin marcar. Auditoría: `before { status: 'pending' }`, `after { status: 'approved' }`.
- **Rechazar:** `reason` de 1 a 500 caracteres (`REJECTION_REASON_MAX`, D3). Se guarda en `rejection_reason` y el autor lo ve en `GET /api/author/comics`. Auditoría: `before { status: 'pending', rejectionReason: null }`, `after { status: 'rejected', rejectionReason }`. Un capítulo rechazado libera su número (RN-09).
- **Aprobar un capítulo:** de `pending` a `approved`, con `published_at = now()`. Auditoría: `before { status: 'pending', publishedAt: null }`, `after { status: 'approved', publishedAt }`, el mismo formato que `demo:data`. Se admite con la obra en `pending` (D2): el capítulo se hace público al aprobarse la obra. Con la obra `rejected`, 409.
- **Retirar cualquier obra:** el `POST /api/comics/:slug/withdraw` del bloque 3, sin cambios. El botón, en `/obra/:slug` y solo para el admin (D4, recortable).

### Moderación de comentarios (CU-33; RN-11)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/admin/comments` | `requireAdmin` | Query: `q`, `status` (`visible` \| `hidden`; sin él, los dos), `page` | 200 `{ comments: AdminCommentDto[], page, pageSize, total }`, del más reciente al más antiguo | 400, 401, 403 | — |
| `POST /api/admin/comments/:id/hide` | `requireAdmin` | — | 204 | 401, 403, 404, 409 (ya oculto o eliminado), 410 | `comment.hide` |
| `DELETE /api/admin/comments/:id` | `requireAdmin` | — | 204 | 401, 403, 404, 409 (ya eliminado), 410 | `comment.delete` |

```ts
interface AdminCommentDto {
  id: number;
  body: string;                                // texto plano; el cliente lo pinta con textContent
  author: { id: number; displayName: string }; // para buscarlo en Usuarios
  createdAt: string;                           // ISO 8601
  hiddenAt: string | null;
  comic: { slug: string; title: string };
  chapterNumber: number;
  panelPosition: number;                       // enlace a /leer/:slug/:numero#v-:posición
}
```

- **Lista (D5):** sin eliminados ni comentarios de obras o capítulos retirados. `q` busca en el texto y en el nombre del autor. Sin reportes ni prioridad: los reportes son de fase 2 (idea 22).
- **Ocultar:** `hidden_at = now()`. Deja de verse en la lista pública, en el contador de la viñeta y en el panel del autor, también para quien lo escribió (RN-11). En el MVP no se deshace (la restauración es de fase 2). Auditoría: `before { hiddenAt: null }`, `after { hiddenAt }`, sin el texto, como `comment.delete_own`.
- **Eliminar:** `deleted_at = now()`, también de uno oculto. Auditoría: `before { deletedAt: null }`, `after { deletedAt }`.
- **Orden de comprobación:** 404 (no existe), 410 (su obra o su capítulo se retiraron, RN-06) y 409.
- Solo desde `/admin`: el panel de comentarios del lector no gana botones de moderación (D5).

### Usuarios (CU-35; RN-14, RN-15)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/admin/users` | `requireAdmin` | Query: `q`, `role` (`user` \| `author` \| `admin`), `status` (`active` \| `suspended`), `page` | 200 `{ users: AdminUserDto[], page, pageSize, total }`, del más reciente al más antiguo | 400, 401, 403 | — |
| `PATCH /api/admin/users/:id` | `requireAdmin` | Exactamente uno de `role` (`user` \| `admin`), `isAuthor` o `status` (`active` \| `suspended`) (D6) | 200 `{ user: AdminUserDto }` | 400, 401, 403 (sobre sí mismo), 404, 409 | `user.role_change`, `user.author_grant`, `user.author_revoke`, `user.suspend` o `user.reactivate` |

```ts
interface AdminUserDto {
  id: number;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  isAuthor: boolean;
  status: 'active' | 'suspended';
  isPremium: boolean;
  premiumUntil: string | null; // ISO 8601
  createdAt: string;
  isSelf: boolean;             // el cliente desactiva sus botones de rol y estado
}
```

- **Búsqueda:** `q` en el correo y en el nombre visible; `role=author` filtra por `is_author`.
- **Reglas** (función pura en `permissions.ts`, con tests de RN-14):
  - Sobre sí mismo, el admin no cambia su rol ni su estado → 403 "No puedes cambiar tu propio rol ni suspenderte" (RN-14).
  - El mismo valor que ya tiene → 409.
  - `isAuthor: true` a un admin, o `role: 'admin'` a un autor → 409 "Un admin no puede ser autor; quita antes el rol de autor" (`users_admin_not_author`, D7).
  - Quitar el rol a un admin activo o suspenderlo cuando es el único admin activo → 409 (RN-14). Con la primera regla solo puede pasar con dos admins a la vez: se comprueba con las filas de los admins activos bloqueadas.
- **Sesiones (RN-15, D8):** cambiar `role` o `status` incrementa `token_version` y cierra las sesiones de esa cuenta; `isAuthor`, no, porque los permisos se leen de la BD en cada petición. Un suspendido no entra (403 `ACCOUNT_SUSPENDED`) y su contenido sigue visible.
- **Quitar el rol de autor:** sus obras siguen publicadas, pero ya no las gestiona (`canManageComic`).
- **Auditoría:** el campo cambiado en `before` y en `after` (`{ role }`, `{ isAuthor }` o `{ status }`).

### Parámetros de lectura (CU-36; RN-16)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/admin/settings` | `requireAdmin` | — | 200 `{ settings: ReadingSettingsDto }` | 401, 403 | — |
| `PUT /api/admin/settings` | `requireAdmin` | `ReadingSettingsDto` (los tres) | 200 `{ settings: ReadingSettingsDto }` | 400, 401, 403 | `settings.update` (sin cambios, sin entrada) |

```ts
interface ReadingSettingsDto {
  waitMinutes: number; // reading.wait_minutes: 1–1440
  maxBalance: number;  // reading.max_balance: 1–20
  refill: number;      // reading.refill: 1–10
}
```

- Enteros en el rango de RN-16; fuera → 400 con `fields`. Los rangos, en `limits.ts` y duplicados en el cliente.
- Una entrada `settings.update` por petición (`entityType 'settings'`, `entityId` null) con solo las claves que cambian; si no cambia nada, 200 sin entrada, como `PATCH /api/me`.
- Efecto inmediato: la lectura lee los parámetros en cada petición (RN-02, cálculo perezoso). Al bajar el máximo, el saldo guardado se queda en el nuevo máximo al recalcularse, y un saldo lleno (`period_started_at` NULL) sigue al máximo vigente (`modelo_datos.md`).
- Los capítulos libres (`FREE_CHAPTERS`, RN-01) y la espera del anuncio (`AD_MIN_SECONDS`) no se configuran desde el panel.

### Auditoría (CU-40)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/admin/audit` | `requireAdmin` | Query: `actor`, `action`, `entityType`, `entityId`, `from`, `to`, `page` | 200 `{ entries: AuditEntryDto[], page, pageSize, total }`, de la más reciente a la más antigua (`created_at DESC, id DESC`) | 400, 401, 403 | — |

```ts
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

interface AuditEntryDto {
  id: string;            // BIGINT, como texto
  createdAt: string;     // ISO 8601
  actor: { id: number; displayName: string; email: string } | null; // null = invitado o sistema
  action: string;        // uno de la tabla de auditoría
  entityType: string;
  entityId: string | null;
  before: JsonValue | null;
  after: JsonValue | null;
  ip: string | null;
  requestId: string;     // une la entrada con los logs
}
```

- **Filtros (D9),** combinables con Y:
  - `actor`: correo exacto, sin distinguir mayúsculas; un correo sin cuenta da la lista vacía.
  - `action`: uno de la tabla de auditoría; si no, 400.
  - `entityType`: una tabla auditada (`users`, `comics`, `chapters`, `comments`, `subscriptions`, `settings`, `tags`, `ads`, `illustrations`, `authors`); `entityId`, de 1 a 40 caracteres y solo junto a `entityType`.
  - `from` y `to`: `YYYY-MM-DD`, días de `Europe/Madrid` con los dos extremos incluidos; `from` posterior a `to` → 400.
- `before` y `after` se pintan con `textContent` (JSON con sangría). Solo lectura: la restauración es de fase 2.

### Premium: Checkout, portal y pago simulado (CU-21, CU-27; RN-04)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/payments/subscription` | `requireAuth` | — | 200 `{ subscription: SubscriptionDto \| null }` | 401 | — |
| `POST /api/payments/checkout` | `requireAuth`; no admin | — | 200 `{ url }` | 401, 403 (admin), 409 `CONFLICT` (ya es premium), 503 `SERVICE_UNAVAILABLE` | — (el alta llega por el webhook) |
| `POST /api/payments/portal` | `requireAuth` | — | 200 `{ url }` | 401, 409 (sin cliente de Stripe), 503 | — |
| `POST /api/payments/fake/pay` | Solo con `PAYMENTS_DRIVER=fake`; `requireAuth`; no admin | — | 200 `{ user: UserDto }` | 401, 403 (admin), 409 (ya es premium) | `subscription.start` |
| `POST /api/payments/fake/cancel` | Solo con `PAYMENTS_DRIVER=fake`; `requireAuth` | — | 200 `{ subscription: SubscriptionDto }` | 401, 409 (sin suscripción activa o ya cancelada) | `subscription.cancel` |

```ts
type SubscriptionStatus =
  | 'incomplete' | 'incomplete_expired' | 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | 'paused';

interface SubscriptionDto {
  provider: 'stripe' | 'fake';
  status: SubscriptionStatus;
  currentPeriodEnd: string;   // ISO 8601
  cancelAtPeriodEnd: boolean; // CU-27: sigue premium hasta currentPeriodEnd
}
```

- **Cuál devuelve `GET /api/payments/subscription`:** la `active` con el fin de periodo mayor; si no hay, la más reciente; si no tiene ninguna, `null`.
- **Driver (D10):** `integrations/payments/` con la misma interfaz para `stripe` y `fake`: `createCustomer({ userId, email })` (solo `stripe`; el servicio guarda el cliente antes del checkout, aprobado el 8-nov), `createCheckout({ userId, customerId })`, `createPortal(customerId)` y `retrieveSubscription(id)`. Es un objeto, para que los tests sustituyan sus métodos con `mock.method` sin red. Con `fake`, checkout y portal devuelven `{ url: '/pago-simulado' }`.
- **Checkout con Stripe:**
  - Cliente de Stripe con `apiVersion: '2026-10-28.endive'` en el constructor.
  - Si el usuario no tiene `stripe_customer_id`, se crea el cliente (correo y `metadata.userId`; con `STRIPE_TEST_CLOCK_ID`, asociado a ese reloj) y se guarda con `UPDATE … WHERE stripe_customer_id IS NULL`. Sin auditoría: no es una acción de la tabla.
  - Sesión con `mode: 'subscription'`, `STRIPE_PRICE_ID`, `client_reference_id` y `subscription_data.metadata.userId`, `locale: 'es'`, `success_url = APP_URL + '/premium/gracias'` y `cancel_url = APP_URL + '/premium'` (CU-21: cancelar el pago vuelve sin cambios). La tarjeta solo la ve Stripe.
  - Ya premium → 409 "Ya eres premium; gestiona tu suscripción desde tu perfil". Dos checkouts abiertos a la vez pueden crear dos suscripciones: riesgo aceptado (modo prueba; `premium_until` toma la mayor).
- **Envío desde el cliente (D11):** el botón va dentro de un `<form method="post">`, pero `premium.ts` lo envía por `api.ts` y navega a `url`; sin JavaScript no hay pago. La CSP `form-action` no cambia.
- **Portal:** `billingPortal.sessions.create` con el cliente guardado y `return_url = APP_URL + '/perfil'`. Cancelar y cambiar de tarjeta se hacen allí (CU-27). Sin cliente guardado, 409.
- **Stripe no responde:** 503 `SERVICE_UNAVAILABLE` "El proveedor de pagos no responde"; en el log, el tipo y el código del error de Stripe, nunca el cuerpo.
- **Sin limitador:** RN-13 no prevé uno para los pagos. Cada usuario tiene como mucho un cliente de Stripe.
- **Pago simulado:** `pay` crea una suscripción `provider 'fake'`, con `provider_subscription_id 'fake_<uuid>'`, `active` y `current_period_end = now + 30 días` (`FAKE_PREMIUM_DAYS`, que pasa a `limits.ts`), y la aplica con el mismo `applySubscription` que el webhook (RN-04). `cancel` pone `cancel_at_period_end = true`: sigue premium hasta el fin del periodo. No simula portal ni renovación; al vencer, reglas de registrado sin intervención y sin `subscription.expire` (no llega ningún evento).
- **Admin:** no se hace premium ("Modelo de permisos") → 403; lee sin límites igualmente.

### Webhook de Stripe y `syncSubscription` (RN-04)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `POST /api/stripe/webhook` (bloque 1) | Firma `Stripe-Signature`; sin CSRF ni sesión | Cuerpo crudo del evento | 200 `{ received: true }` | 400 (firma), 413, 503 (Stripe o la BD no responden: Stripe reintenta) | `subscription.start`, `subscription.renew`, `subscription.cancel`, `subscription.resume` o `subscription.expire` (actor `NULL`, D12) |

```ts
// Lo que se guarda de una suscripción, de Stripe o simulada. De Stripe.Subscription sale con una función pura.
interface SubscriptionSnapshot {
  providerSubscriptionId: string;
  customerId: string | null;   // Stripe; null en fake
  status: SubscriptionStatus;
  currentPeriodEnd: Date;      // items.data[0].current_period_end, no la suscripción
  cancelAtPeriodEnd: boolean;  // cancel_at_period_end, o cancel_at no nulo
}
```

Recorrido, después de la verificación de firma del bloque 1:

1. `livemode: true` → aviso en el log y 200, sin tocar nada (D20).
2. Solo se procesan los seis eventos del plan; el resto, 200 sin tocar nada.
3. Id de la suscripción: en `checkout.session.completed`, `session.subscription` (solo con `mode = 'subscription'`); en `customer.subscription.*`, el propio objeto; en `invoice.paid` e `invoice.payment_failed`, `invoice.parent.subscription_details.subscription` (versión fijada). Sin suscripción, 200 sin tocar nada.
4. Si el id del evento ya está en `payment_events`, 200 sin hacer nada (evento repetido).
5. `syncSubscription(subscriptionId)`: `retrieveSubscription` fuera de la transacción (estado actual, así el orden de llegada no importa; si falla, 503). El usuario sale de `users.stripe_customer_id`. Si no hay ninguno (p. ej. `stripe trigger`), aviso en el log, se registra el evento y 200 (D20).
6. En una transacción: usuario bloqueado (`FOR UPDATE`, que serializa sus eventos); `INSERT INTO payment_events … ON CONFLICT DO NOTHING` (si no inserta, otro proceso ya lo procesó: `COMMIT` y 200); `applySubscription`, que inserta o actualiza `subscriptions`, recalcula `users.premium_until` y audita las transiciones.
7. En el log, el `eventId`, el tipo, las acciones aplicadas y el `requestId`; nunca el cuerpo ni la cabecera.

**Transiciones** (función pura `subscriptionTransitions(antes, después)`, con tests de RN-04; una entrada por cada fila que aplique):

| Antes → después | Acción |
| --- | --- |
| Sin fila, o no `active` → `active` | `subscription.start` |
| `active` → `active` con `currentPeriodEnd` mayor | `subscription.renew` |
| `cancelAtPeriodEnd` de `false` a `true` | `subscription.cancel` |
| `active` → otro estado (`past_due`, `canceled`, `unpaid`…) | `subscription.expire` (D13) |
| `cancelAtPeriodEnd` de `true` a `false` (renovar en el portal), con la suscripción `active` | `subscription.resume` (D14) |
| Sin cambios en `status`, `currentPeriodEnd` ni `cancelAtPeriodEnd` | Sin entrada |

- `before` y `after`: `status`, `currentPeriodEnd` y `cancelAtPeriodEnd`, solo los que cambian; `after` de `subscription.start` lleva además `provider` y `userId`.
- `premium_until` = el `current_period_end` mayor entre las suscripciones `active` del usuario, o `NULL` (`modelo_datos.md`). Premium solo con `active` y fin de periodo futuro (RN-04): `past_due` ya no lo es.

### Seed del bloque 4

- `modelo_datos.md`, "Bloque 4": con `PAYMENTS_DRIVER=fake`, si `premium@demo.test` no tiene una suscripción `fake` activa con fin de periodo futuro (D15), se le crea una (`system.seed`, `entityType 'subscriptions'`, `after { id, userId }`) y `premium_until` se recalcula con `applySubscription`. El `INSERT` de las cuentas deja de escribir `premium_until`. Con `stripe`, nada: la cuenta premium paga con una tarjeta de prueba.
- No toca los datos de `demo:data`.

### Páginas

Ya figuran en el mapa de rutas; se implementan en este bloque.

| Ruta | Página | Comprobación en servidor | Códigos |
| --- | --- | --- | --- |
| `/premium` | `premium` | — | 200 |
| `/premium/gracias` | `premium` | Sesión | 200, 302 a `/entrar?next=/premium/gracias` |
| `/pago-simulado` | `fake-checkout` | Solo con `PAYMENTS_DRIVER=fake` (si no, 404); sesión | 200, 302, 404 |
| `/admin` | `admin` | Sesión y `role = admin` | 200, 302 a `/entrar?next=/admin`, 403 |

- **`/premium`:** según `GET /api/me` y la suscripción. Invitado: "Regístrate" y "Entrar" con `next=/premium`. Registrado: "Hacerse premium". Premium: fecha de fin (y "Se cancela el …") y "Gestionar suscripción". Admin: sin botón. El precio va fijo en el HTML: 5 € al mes, el del precio de Stripe (D16).
- **`/premium/gracias`** (misma página, otro estado): consulta `/api/me` cada 2 s hasta ver `isPremium`, como mucho 30 s (constantes). Al confirmarse, muestra la bienvenida de la maqueta (D17); si no, "El pago tarda más de lo normal", con enlace a `/perfil`. El estado se anuncia con `aria-live`.
- **`/pago-simulado`:** "Pagar" sin premium o "Cancelar suscripción" con una suscripción `fake` activa sin cancelar, y "Volver a Premium". Sin campos de tarjeta.
- **`/perfil`:** la tarjeta de premium gana "Hacerse premium" o "Gestionar suscripción" (portal o pago simulado) y "Se cancela el …" (D18).
- **`/admin`:** una sola página con las cinco secciones y anclas de la maqueta (Aprobaciones, Comentarios, Usuarios, Parámetros, Auditoría). Cada sección pide su lista al cargar; los filtros van a la API, no filtran en el cliente. Tablas con `<caption>` y `<th scope>`. Rechazar pide el motivo en un `<dialog>`; eliminar, suspender y quitar un rol piden confirmación. Los cambios se anuncian en una región `aria-live`. Respecto a la maqueta: la única métrica es «Revisión pendiente» (`counts`); la cola muestra solo lo `pending` (el historial está en la auditoría); «Comentarios recientes» con Ocultar y Eliminar, sin reportes; Usuarios con botones de rol, autor y estado en cada fila; Parámetros, solo los tres de RN-16; Auditoría con la columna «Actor» («Sistema» si es `NULL`) y los filtros de CU-40, con «Desde» y «Hasta»; sin «Ir al estudio del autor».
- **Cabecera:** enlace "Premium" (maqueta) para todos menos el admin, y "Admin" para el admin (D19).
- **Test Clocks** (D21): recortado el 9-nov (contingencia nivel 1). La demo muestra alta, portal, cancelación y renovación; `STRIPE_TEST_CLOCK_ID` sigue siendo opcional.

## Contrato de la API del bloque 5

Aprobado el 10-nov. (Dn) remite a la decisión aprobada de la propuesta del bloque 5 (bitácora del 10-nov).

Fase 2 seleccionada (CU-39 con su exportación, CU-31 resto, CU-06 Open Graph e idea 10; RN-20 y RN-21). Sin migraciones, sin dependencias, sin códigos de error nuevos y sin archivos generados en el servidor. Variable nueva: `DISCORD_INVITE_URL` (opcional). Orden: CU-39 con su vista de impresión → punto de abandono → Open Graph; el enlace de Discord, solo con los tres anteriores desplegados y auditados (la vista de impresión pasó a CU-39 el 10-nov).

**Comunes a todo el bloque:**

- Solo lectura salvo el progreso (RN-21). Ningún GET modifica datos.
- **Ventanas (RN-20):** «N días» son días naturales de `Europe/Madrid` con hoy incluido, como RN-19: lecturas por `chapter_read_counts.day`, y fechas (`created_at`, `last_read_at`) convertidas con `AT TIME ZONE 'Europe/Madrid'` a su día. La única ventana móvil es «24 h» (`created_at > now() - interval '24 hours'`), y se llama así para distinguirla.
- Lecturas: la definición de RN-19, sin obras ni capítulos retirados. `ReadsDto` es el del bloque 3 (`total`, `last7`, `last30`).
- Sin datos personales en las estadísticas ni en la vista de impresión.

### Estadísticas globales (CU-39; RN-20)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/admin/stats` | `requireAdmin` (router del admin, D1 del bloque 4) | — | 200 `{ stats: AdminStatsDto }`, `Cache-Control: no-store` | 401, 403 | — (solo lectura, sin limitador) |

```ts
interface AdminStatsDto {
  today: string; // 'YYYY-MM-DD' en Europe/Madrid: el día de referencia de las ventanas
  users: {
    total: number;        // todas las cuentas = readers + authors + admins + suspended
    readers: number;      // activas, role 'user' sin is_author
    authors: number;      // activas, role 'user' con is_author
    admins: number;       // activas, role 'admin'
    suspended: number;    // suspendidas, de cualquier rol
    premium: number;      // activas, no admin, premium_until > now() (RN-04)
    activeLast30: number; // activas, no admin, con alguna lectura (chapter_reads.last_read_at) en los últimos 30 días (D2)
  };
  reads: ReadsDto & { guests: ReadsDto; users: ReadsDto }; // reads = guests + users, campo a campo
  catalog: { comics: number; chapters: number };           // obras approved sin retirar; capítulos approved sin retirar de esas obras
  topComics: { slug: string; title: string; reads: ReadsDto }[]; // hasta 5 (D4)
  comments: { last7: number; moderatedLast7: number };     // D1
  auditLast24h: number;                                    // entradas de audit_log en las últimas 24 h (D3)
}
```

- **Usuarios:** cada cuenta cuenta una sola vez: las activas, por su rol; las suspendidas, aparte. Por eso `readers + authors + admins + suspended = total`.
- **Lecturas:** suma de `guest_reads` y `user_reads` de `chapter_read_counts`, sin obras ni capítulos retirados (RN-19, para toda la plataforma). Ya excluyen al admin y al autor dueño, que no se cuentan al escribir.
- **`topComics`:** obras approved sin retirar con alguna lectura, ordenadas por `reads.last30` descendente, después `reads.total` descendente y por último `slug` ascendente (desempate determinista). Como mucho 5 (`ADMIN_TOP_COMICS`).
- **`comments.last7`:** comentarios creados en los últimos 7 días, en cualquier estado: mide actividad, también la que después se moderó.
- **`comments.moderatedLast7`:** comentarios distintos (`count(DISTINCT entity_id)`) con alguna entrada `comment.hide` o `comment.delete` en la auditoría en los últimos 7 días. Uno ocultado y después eliminado cuenta una vez. No cuenta `comment.delete_own`.
- **«Revisión pendiente»** sigue saliendo de `GET /api/admin/review` (`counts`): no se repite.
- **Página `/admin`:** la fila de métricas pasa a cuatro tarjetas, como la maqueta: «Revisión pendiente» (`counts`), «Comentarios · 7 días» con la nota «N moderados» (D1), «Usuarios activos · 30 días» (D2) y «Eventos recientes» con la nota «En las últimas 24 h» (D3). Debajo, la sección nueva «Estadísticas» (`#estadisticas`, primera ancla de la navegación de secciones, D5) con cuatro tablas con `<caption>` y `<th scope>`: cuentas, actividad y catálogo (indicador, periodo y valor: premium, usuarios activos, comentarios, moderados, eventos de 24 h, obras y capítulos publicados), lecturas (total, 7 días y 30 días; invitados, registrados y total) y obras más leídas. El botón «Imprimir o guardar como PDF» se activa al llegar los datos y se describe con el mensaje de la sección. Se pide al cargar la página, como las demás secciones; un error se muestra en la sección y no bloquea el resto.

### Exportación: vista de impresión (CU-39; RN-20)

Sin API ni archivos generados en el servidor. Solo el admin (D11: no en el panel del autor).

- Botón «Imprimir o guardar como PDF» en la sección «Estadísticas», que llama a `window.print()`. Sin auditoría: no llega ninguna petición al servidor.
- `@media print` (solo la sección «Estadísticas» y las cuatro tarjetas de métricas, D10):
  - cabecera de informe «Koma · Informe de la plataforma» y la fecha (`today`); el logo, solo si se lee bien sobre blanco;
  - el periodo, visible junto a cada cifra («Total», «7 días», «30 días», «24 h»);
  - se ocultan la cabecera y el pie del sitio, la navegación móvil y la de secciones, el aviso flotante, los botones y el resto de secciones;
  - texto oscuro sobre blanco, con colores de impresión como tokens en `variables.css` (sin `prefers-color-scheme`: el test de tema oscuro sigue igual);
  - tablas y tarjetas con `break-inside: avoid`: no se parten entre páginas.

### Punto de abandono (CU-31 resto; RN-21)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `POST /api/comics/:slug/chapters/:number/progress` | `requireAuth`; limitador de progreso (D7) | `{ panel }`: entero ≥ 1 | 204 | 400 (`panel` mayor que el número de viñetas, en `fields.panel`), 401, 404, 410, 429 | — (como las lecturas) |

- Capítulo por `requirePublicChapter` (aprobado y sin retirar, RN-06).
- Repositorio: solo `UPDATE chapter_reads SET last_panel = GREATEST(COALESCE(last_panel, 0), $3) WHERE user_id = $1 AND chapter_id = $2`; nunca `INSERT`. Sin fila (nunca lo leyó), 204 sin escribir nada (D6): el endpoint no marca nada como leído.
- Limitador: 60 / min por usuario, después de `validate` (D7, RN-13).
- `GET /api/author/dashboard`: cada capítulo de `works[].chapters` gana `abandonment: AbandonmentDto`:

```ts
interface AbandonmentDto {
  panels: number;            // viñetas del capítulo
  readersWithData: number;   // lectores con last_panel, sin el admin ni el autor dueño
  reachedEnd: number;        // last_panel = panels
  reachedEndPct: number;     // 0–100, entero redondeado; 0 si readersWithData = 0
  dropPanel: number | null;  // moda de last_panel entre quienes no llegan al final (empate: la menor); null si nadie abandona
  dropReaders: number;       // lectores que se quedaron en dropPanel (0 si dropPanel es null)
}
```

- El panel muestra lectores en número y en porcentaje («12 de 20 llegan al final · 60 %»); sin datos, «Sin datos de abandono».
- **Cliente (`reader.ts`):** el observador solo se activa con sesión iniciada (`GET /api/me`); un invitado no envía nada. Tampoco en la vista previa. Un `IntersectionObserver` sobre las viñetas tras `renderReading` guarda en el `store` la máxima vista; si `renderReading` se repite, se desconecta y se crea otro. Envía con `keepalive` al ocultarse la página (`visibilitychange` → `hidden` y `pagehide`) y al ver la última viñeta, solo si ha subido desde el último envío. Cualquier fallo (red, 401, 429, 5xx) se ignora en silencio: nunca muestra errores ni bloquea la lectura. `api.ts` gana la opción `keepalive`.
- **Riesgo aceptado:** un enlace `#v-n` lleva a la viñeta n y cuenta como alcanzada.
- **`demo:data`:** rellena `last_panel` solo donde es NULL, con un valor determinista (función del usuario y del capítulo), para que repetirlo no cambie nada.

### Open Graph (CU-06; idea 1) (D8, D9)

Sin API. `home.html`, `comic.html` y `reader.html` llevan en `<head>`:

```html
<meta property="og:site_name" content="Koma">
<meta property="og:locale" content="es_ES">
<meta property="og:type" content="website">
<meta property="og:title" content="{{ogTitle}}">
<meta property="og:description" content="{{ogDescription}}">
<meta property="og:url" content="{{ogUrl}}">
<meta property="og:image" content="{{ogImage}}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Koma, plataforma de cómics">
<meta name="twitter:card" content="summary_large_image">
```

| Página | `ogTitle` | `ogDescription` | `ogUrl` |
| --- | --- | --- | --- |
| `/` | `Koma` | Texto fijo de la portada | `APP_URL` + `/` |
| `/obra/:slug` | Título de la obra | Sinopsis con los saltos de línea convertidos en espacios, cortada a 200 puntos de código (regla común de textos) con «…» | `APP_URL` + `/obra/:slug` |
| `/leer/:slug/:numero` | `<obra> · Capítulo N` | `Lee el capítulo N de <obra> en Koma.` | `APP_URL` + `/leer/:slug/:numero` |

- `ogImage` = `APP_URL` + `/icons/koma-og.png`, PNG propio de 1200 × 630 (D8; si mide otra cosa, cambian `og:image:width` y `og:image:height`). URLs con `new URL(ruta, APP_URL)`, sin `?` ni `#`.
- Todo pasa por `fillTemplate` (escapado). Sin consultas nuevas: las páginas ya leen la obra y el capítulo para su comprobación.
- Test: un título y una sinopsis con `"`, `'`, `<`, `>` y `&` salen escapados en los atributos `og:*`.

### Enlace de Discord (idea 10) (D12, D13)

Sin API. `env.ts` valida `DISCORD_INVITE_URL` opcional: `https:` y host `discord.gg` o `discord.com` (D12); vacía = ausente; otro valor, la app no arranca.

- `layout.ts` no importa `env` (los tests unitarios no cargan `.env` y `env.ts` termina el proceso si falta una variable): la URL le llega como parámetro de `renderTemplate`, desde `page.ts` y `error-handler.ts`, que ya cargan `env`.
- Con URL, el pie de todas las páginas muestra `<a href="…" target="_blank" rel="noopener noreferrer">Únete a nuestro Discord<span class="visually-hidden"> (se abre en otra pestaña)</span></a>`, y el acceso rápido «Comunidad» de la portada enlaza a la invitación con los mismos atributos. Sin URL, el pie no muestra el enlace y «Comunidad» sigue en «Próximamente» (D13).
- La URL se escapa al inyectarse. Sin internet, el enlace no abre nada y la plataforma funciona igual.

### Decisiones aprobadas (10-nov)

| # | Decisión |
| --- | --- |
| D1 | «Comentarios · 7 días» con la nota «N moderados» en lugar de «Comentarios reportados» (los reportes están descartados) |
| D2 | «Usuarios activos · 30 días»: cuentas activas, no admin, con alguna lectura en los últimos 30 días |
| D3 | «Eventos recientes»: entradas de la auditoría de las últimas 24 h |
| D4 | Sección «Estadísticas» con las métricas que la maqueta no trae; obras más leídas: 5 |
| D5 | «Estadísticas», primera ancla de la navegación de secciones de `/admin` |
| D6 | Progreso sin fila en `chapter_reads`: 204 sin escribir nada |
| D7 | Limitador del progreso: 60 / min por usuario |
| D8 | Imagen OG: PNG propio en `/icons/koma-og.png` |
| D9 | Open Graph también en `/` |
| D10 | La vista de impresión solo saca la sección «Estadísticas» y las métricas |
| D11 | La vista de impresión es solo del admin |
| D12 | `DISCORD_INVITE_URL`: solo `https:` y host `discord.gg` o `discord.com` |
| D13 | Enlace de Discord en el pie y en «Comunidad» de la portada; sin URL, nada de eso cambia |

## Contrato de la API del bloque 6

Aprobado el 16-nov, con la propuesta `.claude/encargos/bloque6-propuesta.md`. (Dn) remite a «Decisiones aprobadas» de esta sección.

Comunidad y Tutoriales (CU-18 sin reto, CU-32 para las ilustraciones y CU-42; RN-22 y RN-13). Migración `010_illustrations` (`modelo_datos.md`). Variable nueva: `TUTORIAL_VIDEOS_DIR` (opcional, solo local). Sin dependencias nuevas ni códigos de error nuevos.

**Comunes a todo el bloque:**

- Textos con la regla común (`utils/text.ts`); límites en `limits.ts`, duplicados en el cliente.
- Imágenes siempre con URL firmada; subidas con las reglas de RN-10 y el limitador de subidas (RN-13).
- Auditoría en la misma transacción, con `before`/`after` solo de los campos cambiados y en camelCase. Una acción ya hecha → 409 `CONFLICT`.

### Comunidad (CU-18; RN-22)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/illustrations` | — | Query: `q?` (2-dic; 0–100 puntos de código, regla común de textos; `''` = sin búsqueda), `tag?`, `page`, combinables. `q` busca sin mayúsculas en el título, la descripción, el nombre visible del autor y las etiquetas (estas, con la regla del slug: sin acentos); solo públicas (RN-06); `total` respeta el filtro y `tags` no cambia | 200 `{ illustrations: IllustrationDto[], tags: TagCountDto[], page, pageSize, total }`, de la más reciente a la más antigua | 400 | — |
| `POST /api/illustrations` | `requireAuth`, no admin; limitador de subidas | `multipart/form-data`: `image`, `title`, `description?`, `tags` (texto, separadas por comas) | 201 `{ illustration: OwnIllustrationDto }` | 400, 401, 403, 409 (5 pendientes), 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE`, 429 | `illustration.create` |
| `GET /api/me/illustrations` | `requireAuth` | Query: `page` | 200 `{ illustrations: OwnIllustrationDto[], page, pageSize, total }` (sin las retiradas) | 401 | — |
| `POST /api/illustrations/:id/withdraw` | `requireAuth` + dueño, o admin | — | 204 | 401, 403, 404, 409 (ya retirada) | `illustration.withdraw` |

```ts
interface IllustrationDto {
  id: number;
  title: string;
  description: string | null;
  url: string;              // firmada
  width: number;            // px, para reservar el hueco en el tablero
  height: number;
  tags: string[];           // slugs; el cliente pinta «#slug»
  author: { displayName: string; slug: string | null }; // slug: ficha de autor (1-dic); null sin ficha
  publishedAt: string;      // ISO 8601
  favorites: number;        // corazones de todas las cuentas (1-dic)
  favorited: boolean;       // el de quien consulta; false sin sesión
}

interface OwnIllustrationDto extends Omit<IllustrationDto, 'author' | 'publishedAt' | 'favorites' | 'favorited'> {
  author: { displayName: string };
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  publishedAt: string | null;
  createdAt: string;
}

interface TagCountDto { tag: string; count: number } // de las públicas; las 30 más usadas
```

- **Lista:** solo `approved` y no retiradas; 24 por página (`ILLUSTRATIONS_PAGE_SIZE`). `tag` filtra por una sola etiqueta.
- **Publicar (D2–D6):** a diferencia de las viñetas, multer admite aquí los tres campos de texto (`fields` acotado). Middlewares en orden: `validate` → `requireAuth` → permiso (no admin) y tope de 5 pendientes → limitador de subidas → `upload` → servicio. El texto se valida con zod después de multer, y el temporal se borra siempre (`finally`). Nace `pending`.
  - **Excepción a RN-13 (aprobada el 17-nov):** el texto llega en el mismo multipart que la imagen y solo se puede validar después de multer, así que el limitador va antes: un 400 del título, la descripción o las etiquetas cuenta como intento de subida. Lo cubre `api/illustrations-rate-limit.test.ts`. Pasa lo mismo con las viñetas (un 400 sin archivo cuenta).
- **Etiquetas (D3):** se normalizan con la regla del slug de RN-09 (minúsculas, sin acentos, guiones); vacías y repetidas fuera; de 0 a 5, de 2 a 30 caracteres cada una.
- **Retirar:** `deleted_at = now()`, desde cualquier estado. El dueño, o el admin con el mismo endpoint. Auditoría: `before { deletedAt: null }`, `after { deletedAt }`.
- **Auditoría de `create`:** en `after`, el título y las etiquetas; nunca la clave de la imagen.

### Admin: ilustraciones (CU-32; RN-22) (D9)

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/admin/illustrations` | `requireAdmin` | Query: `status` (`pending` \| `approved`), `page` | 200 `{ illustrations: AdminIllustrationDto[], page, pageSize, total }` (pendientes: de la más antigua a la más reciente) | 400, 401, 403 | — |
| `POST /api/admin/illustrations/:id/approve` | `requireAdmin` | — | 204 | 401, 403, 404, 409 (no está `pending`, o retirada) | `illustration.approve` |
| `POST /api/admin/illustrations/:id/reject` | `requireAdmin` | `reason` (1–500) | 204 | 400, 401, 403, 404, 409 | `illustration.reject` |

- `AdminIllustrationDto` = `OwnIllustrationDto` + `author: { id: number; displayName: string }`. Listas del admin con `ADMIN_PAGE_SIZE`, como el bloque 4.
- **Aprobar:** de `pending` a `approved`, con `published_at = now()`. Auditoría: `before { status: 'pending', publishedAt: null }`, `after { status: 'approved', publishedAt }`.
- **Rechazar:** `reason` de 1 a 500 (`REJECTION_REASON_MAX`). Auditoría: `before { status: 'pending', rejectionReason: null }`, `after { status: 'rejected', rejectionReason }`.
- `GET /api/admin/review` y la cola de obras no cambian.

### Tutoriales (CU-42) (D11–D13)

| Método y ruta | Permiso | Entrada | Éxito | Errores |
| --- | --- | --- | --- | --- |
| `GET /api/tutorials` | — | — | 200 `{ tutorials: TutorialDto[] }` | — |

```ts
interface TutorialDto {
  id: string;          // id de YouTube, 11 caracteres (^[A-Za-z0-9_-]{11}$)
  title: string;
  description: string;
  local: boolean;      // true si hay archivo local (D13): la página usa <video> en lugar de YouTube
}
```

- **Lista (D11):** constante versionada en `server/src/config/tutorials.ts`; un test valida cada id. `/constructor` pide al desarrollador el título y el enlace de cada vídeo al llegar a este paso.
- **Reproductor (D12):** `<iframe src="https://www.youtube-nocookie.com/embed/<id>" loading="lazy" title="…">`, creado con la API del DOM. La CSP gana `frame-src https://www.youtube-nocookie.com`. La página manda `Referrer-Policy: same-origin` y YouTube rechaza los incrustados sin `Referer`: el `iframe` lleva su propio `referrerpolicy="strict-origin-when-cross-origin"` (se comprueba en la documentación de YouTube al construirlo). Desde el 19-nov (E4, `712e119`, aceptado por D23): cada tarjeta muestra su portada (`client/public/icons/tutorials/<id>.webp`, 640 × 360, versionada; la genera `/anadir-video` y un test exige una por vídeo) y el reproductor se crea al pulsarla, dentro de un visor `<dialog>` modal, con `?autoplay=1&playsinline=1` (`autoplayEmbedUrl`) y `allow="autoplay"`; como no existe hasta el clic, ya no lleva `loading="lazy"`. Al cerrar el visor se quita.
- **Respaldo local (D13):** con `TUTORIAL_VIDEOS_DIR` y el archivo `<id>.mp4` en ella, `local: true`. `env.ts` rechaza la variable con `APP_URL` en `https`. `GET /videos/:file` existe solo con la variable, valida el nombre antes de tocar el disco y sirve con `res.sendFile` (admite `Range`). Sin firma: son vídeos públicos de la plataforma, no contenido de usuarios. Excepción aprobada a «alojar vídeos», solo para la demo local sin internet.

### Páginas

| Ruta | Página | Qué cambia |
| --- | --- | --- |
| `/comunidad` | `community` (nueva) | Tablero en columnas CSS, a todo el ancho, con `width` y `height` en cada `<img>`; búsqueda desde la cabecera (`q`) y etiquetas populares a la vista (2-dic: fila desplazable en móvil, varias líneas en escritorio; la elegida lleva `aria-current` y su enlace la quita), con el estado en la URL: una etiqueta o una página conservan `q`, una búsqueda nueva empieza sin etiqueta; detalle en un `<dialog>` (D8); tarjeta «Únete a nuestro Discord» solo con `DISCORD_INVITE_URL`. Desde el 1-dic, el panel de arriba lleva un solo botón principal según la sesión: sin ella (y sin JS), «Entra para compartir» con `next=/comunidad`; con ella, «Compartir ilustración», que abre el formulario de publicación en un `<dialog>` modal (al publicar, aviso `role="status"` con enlace a «Mis ilustraciones»); el admin, «Ir al panel de administración» (D4). Los enlaces antiguos `#compartir` abren el diálogo con sesión y `#mis-ilustraciones` lleva a `/perfil#mis-ilustraciones` |
| `/perfil` | `profile` | Desde el 1-dic, tarjeta «Mis ilustraciones» a lo ancho (`id="mis-ilustraciones"`, D7): estado, motivo del rechazo, paginación y «Retirar» con el diálogo común; oculta sin JS y para el admin (`components/own-illustrations.ts`) |
| `/tutoriales` | `tutorials` (nueva) | Lista de vídeos (D12, D13). Desde el 2-dic, el buscador de la cabecera filtra en el cliente por título y descripción (`q` en la URL), sin cambios en la API |
| `/admin` | `admin` | Sección «Ilustraciones» (pendientes y publicadas), con el aviso flotante y el `<dialog>` que ya existen |
| Cabecera, navegación móvil y portada | `layout.ts`, `home` | «Comunidad» y «Tutoriales» en la cabecera y en la navegación móvil; los accesos rápidos de la portada llevan a `/comunidad` y `/tutoriales`; el enlace de Discord sigue en el pie (D10) |

### Tests existentes que cambian (excepción aprobada el 16-nov)

D10 cambia lo que hoy fijan cuatro tests: que «Comunidad» de la portada lleva a Discord (o dice «Próximamente») y que «Tutoriales» dice «Próximamente».

| Archivo | Test | Qué cambia |
| --- | --- | --- |
| `server/src/tests/unit/discord.test.ts` | Sin URL, «Comunidad» sigue en «Próximamente» | «Comunidad» pasa a ser un enlace a `/comunidad`: `quick-link--soon` y «Próximamente», de 1 a 0 |
| `server/src/tests/unit/discord.test.ts` | Con URL, el pie y «Comunidad» enlazan a la invitación | El acceso rápido ya no enlaza a Discord: solo el pie (la nota oculta, de 2 a 1) |
| `server/src/tests/api/discord.test.ts` | Con URL, la portada enlaza «Comunidad» y el pie | Enlaces a la invitación, de 2 a 1 (el pie); «Próximamente», de 1 a 0 |
| `server/src/tests/api/pages.test.ts` | Sin URL, «Comunidad» en «Próximamente» | «Próximamente», de 2 a 0 |

Al construir, cada aserción se entrega con su antes y su después, el desarrollador lista los archivos en `.claude/permiso-tests.txt` y queda en la bitácora. Lo que protegen (el pie sin enlace sin URL, el escape y `noopener noreferrer`) se mantiene.

### Decisiones aprobadas (16-nov)

| # | Decisión |
| --- | --- |
| D1 | «Bloque 6 · Comunidad y Tutoriales»; «Pruebas y demo» pasa a ser el bloque 7 |
| D2 | Ilustraciones con aprobación previa del admin |
| D3 | Etiquetas libres, de 0 a 5, normalizadas a slug; se revisan al aprobar |
| D4 | Publica un registrado activo, autores y premium incluidos; el admin no |
| D5 | Como mucho 5 pendientes por usuario |
| D6 | Título obligatorio y descripción opcional |
| D7 | «Mis ilustraciones», en `/perfil` (hasta el 1-dic, dentro de `/comunidad`) |
| D8 | Detalle en un `<dialog>`, sin ruta ni Open Graph |
| D9 | Sección «Ilustraciones» propia en `/admin`; la cola de obras no cambia |
| D10 | «Comunidad» y «Tutoriales» en la navegación y en los accesos rápidos; Discord dentro de `/comunidad` y en el pie |
| D11 | Tutoriales en una constante versionada |
| D12 | `youtube-nocookie.com`, `loading="lazy"`, CSP `frame-src` solo para ese host |
| D13 | Respaldo local con `TUTORIAL_VIDEOS_DIR`, solo local |
| D14 | Las ilustraciones de la demo las sube el desarrollador por la interfaz |
| D15 | Las estadísticas globales (RN-20) no cambian |
| D16 | Calendario y contingencia del 20-nov (sección «Calendario») |

## Pulido (11 – 24 nov)

Aprobado el 10-nov. Desde el 16-nov, con el plazo nuevo, la pasada de diseño sigue hasta el 24-nov y E2 y E4 van después del bloque 6, porque incluyen sus páginas. (Dn) remite a las decisiones de la tabla del final de esta sección. Sin migraciones, sin dependencias, sin variables nuevas y sin funciones nuevas, salvo la actividad simulada (idea 24) y el respondedor mDNS para la demo en Windows sin Docker (`npm run demo:mdns`, solo local; decidido el 17-nov, `docs/comandos.md`, apartado 10.12).

### Pasada de diseño

El diseño lo escribe Codex en un worktree aparte, un encargo cada vez (`.claude/encargos/`). La IA de este repositorio revisa el diff, lo trae al árbol principal, pasa el agente `frontend` y después el `auditor`, y entrega los comandos git. Nada se integra si rompe el typecheck o los tests. Un encargo de Codex entregado tiene prioridad sobre el resto del trabajo.

| Encargo | Alcance |
| --- | --- |
| E1 | `/premium`, `/premium/gracias` (con la bienvenida) y `/pago-simulado`: los valores exactos de la maqueta, la bienvenida como `welcome-card` centrada con halo, destellos y la mascota girada, los iconos de escudo y tarjeta en el sprite, la mascota en WebP (D9) y el ancho máximo del pago simulado desde 64rem |
| E2 | `/admin`: la sección «Estadísticas» con sus cuatro tablas, las cuatro métricas y la vista de impresión (sin logo, D7), más los bajos visuales anotados: «Admin» activo distinguido solo por el color, `button--danger` sin `button--outline`, el diálogo en su propio CSS y el contador del motivo; la sección «Ilustraciones» del bloque 6. **Hecho el 20-nov** por la IA de este repositorio (diálogo en `admin-dialog.css`, Confirmar en contorno de peligro, contador del motivo y barra de «Admin» activo); la maquetación de la página la adelantó Codex en `dac64b3` (D23): las cuatro métricas quedan en 1 de la cola + 3 de actividad |
| E3 | Estudio del autor: se pule el diseño actual, más intuitivo y más cuidado; no se vuelve a la maqueta (D2). El punto de abandono, con texto y barra `<meter>`, como las lecturas (D3) |
| E4 | Conjunto: cabecera (con «Comunidad» y «Tutoriales»), pie, `/comunidad` y `/tutoriales` (bloque 6), portada (banner del hero, D6), ficha («Descubrir Premium», D4), lector, perfil, auth y errores, con el repaso de los valores de la maqueta frente a los tokens |

- **Orden:** E1 → E2 → E3 → E4. E1 y E3 pueden ir mientras se construye el bloque 6; E2 y E4, después de él (16-nov). E4 va el último porque es el único que puede cambiar tokens compartidos, con una lista cerrada; E1–E3 solo añaden tokens con el prefijo de su página.
- **Fuera de todos los encargos:** `server/` (salvo `server/src/tests/api/pages.test.ts`, justificado), `client/src/services/`, `client/src/utils/`, `docs/`, los tres `CLAUDE.md` (raíz, `client/` y `server/`) y `package.json`. `layout.ts`, solo en E4. En el TS, solo clases y presentación, nunca el flujo; el HTML semántico que comprueban los tests (ids, `data-*`, `role="status"`, un solo `h1`) se mantiene.
- **Antes de E2**, la IA de este repositorio corrige los seis bajos funcionales de `/admin` anotados en el bloque 4 (D8): el paginador («Página 3 de 2» al vaciarse la última página), los límites escritos a mano en el HTML, `type="email"` sin `noValidate`, «Filtrar» sin `data-needs-js`, «Aprobar» en obras +18 y la entidad en crudo en la auditoría.
- **Antes de E3**, la IA de este repositorio pasa el estudio del autor al aviso flotante y al `<dialog>` de confirmación de `/admin`, en lugar de los mensajes por sección y de `confirm()` (D2), con el agente `frontend`.
- **Mascota (D9):** la versión con fondo transparente pasa a WebP (`client/public/icons/koma-mascota-premium.webp`) para premium, y con ella se rehace `koma-og.png` con las mismas medidas, 1200 × 630 (el test de medidas sigue igual).
- **Banner del hero (D6, cambiado por D22 el 18-nov):** imagen temporal en `client/public/icons/koma-hero.webp` (la mascota con fondo transparente, 640 px de alto), pintada como fondo decorativo de `.hero__art--banner` desde el token `--image-home-hero` de `variables.css`, con `contain` (es vertical: `cover` la recortaría). La definitiva sustituye el archivo con el mismo nombre, sin tocar código.
- **Carrusel del hero (D22):** el hero rota entre las 2 obras más nuevas del catálogo (las 2 primeras de `GET /api/comics`, solo en la primera página sin filtros) y el banner de D6, en ese orden, cada 7 s. Sin cambios en el servidor ni en la API (las «más leídas» serían una función nueva). Sin JS, o sin obras, solo se ve el banner. Patrón de carrusel de la APG, sin botón de pausa (1-dic): un botón por diapositiva, `aria-live="off"` mientras rota; se para con el ratón o el foco dentro, con la pestaña oculta y con `prefers-reduced-motion`. El h1 de la portada queda oculto visualmente fuera de las diapositivas. Las obras siguientes ya no se usan («Más para leer» se quitó el 1-dic). Lo construye la IA de este repositorio (cambia el flujo del TS).
- **Cambios de la portada (1-dic, decisión del desarrollador):** carrusel sin botón de pausa (afecta a WCAG 2.2.2); «Géneros populares» (`GET /api/tags/popular`) en lugar de «Explorar por género»; accesos rápidos solo desde 64rem; portadas del hero sin caja. El catálogo pasa a `/catalogo`: buscador y géneros siempre visibles (estado en la URL, `q` y `tags`), contador, y «Ver más» de 24 en 24 en lugar de la paginación (`page` de la URL se ignora; sin repetir obras, por slug). La portada queda con el hero (`GET /api/comics`, siempre), «Nuevos capítulos» (las 6 primeras tarjetas de `GET /api/new-chapters`, una por obra, al lector; «Ver todos» a `/novedades`, de 24 en 24 con «Ver más»), los géneros («Ver todos» a `/generos`: una baldosa por género de `GET /api/tags/with-comics`) y «Los más leídos» (`GET /api/featured-comics`, 6), con «Ver catálogo completo»; si una petición falla, las otras secciones se ven igual. «Explorar», el buscador de la cabecera, las etiquetas de la ficha y los demás enlaces al catálogo llevan a `/catalogo`. El género elegido (borde, brillo y marca) y la tarjeta señalada con ratón, teclado o dedo (borde y halo) se iluminan. Una temática que llega en la URL sale como casilla marcada, para poder quitarla.
- **Perfil ampliado (2-dic, excepción a la congelación aprobada por el desarrollador):** foto (`PUT`/`DELETE /api/me/avatar`), «Sobre mí» y redes (website, Instagram, X, YouTube, TikTok) en `PATCH /api/me`, leídos con `GET /api/me/profile` (sin el correo); migración `013_user_profile`, auditado como `user.update_profile`.
- **Solicitud para ser autor (2-dic, excepción a la congelación aprobada por el desarrollador):** en `/perfil` (`#quiero-ser-autor`), quien no es autor ni admin envía nombre artístico, motivación (10–1000), portafolio opcional y una obra de muestra (título, sinopsis, un género, de 1 a 3 páginas con RN-10, campo `images`). Una pendiente por cuenta (409); tras un rechazo puede reenviarla. `/crear` sigue informativa y enlaza al formulario. Migración `015_author_requests`; las muestras no se publican (URL firmada al solicitante y al admin). API: `GET`/`POST /api/me/author-request` (`requireAuth`, `canRequestAuthorRole`, `uploadRateLimit`, multer; 201 `{ request }`; 400, 401, 403, 409, 413, 415; `author_request.create`); `GET /api/admin/author-requests` (pendientes); `POST /api/admin/author-requests/:id/approve` (204; pone `is_author` con el cambio de usuario del admin: `user.author_grant` más `author_request.approve`, misma transacción; 404, 409) y `/:id/reject` (`{ reason }` obligatorio; `author_request.reject`). Al aprobar, la obra se crea en `/autor` (la muestra no se convierte). Sección «Solicitudes de autor» en `/admin`.
- **Buscador de la cabecera según la página (2-dic, decisión del desarrollador):** en `/` y `/catalogo` busca obras; en `/comunidad`, ilustraciones; en `/tutoriales`, tutoriales; las demás páginas, errores incluidos, no llevan buscador (en móvil, la cabecera se queda en una fila). Lo buscado lo pone el cliente desde la URL, nunca el servidor.

**Desvíos de la maqueta anotados (D4, D5):**

| Página | Maqueta | Koma | Motivo |
| --- | --- | --- | --- |
| Ficha | «En publicación» junto al número de capítulos | No se muestra | El modelo de datos no tiene ese dato |
| Cabecera y navegación móvil | «Comunidad» y «Tutoriales» | Están desde el bloque 6 (D10, 16-nov) | Desvío revocado: las dos tienen página |
| Pie | «Ayuda» | No está | No tiene página |
| Portada | Hero fijo con eslogan, «Unirme a Koma» y la ilustración | Carrusel de 2 obras y el banner (D22) | Decisión del desarrollador (18-nov) |
| Portada | Accesos rápidos tras el hero; «Tendencias» en carril; géneros en baldosas de 112 px con icono | Accesos rápidos al final; «Más para leer» en lista con miniatura; géneros en píldoras; inicial de reserva en las portadas | Diseño de E4 (Codex), aprobado por el desarrollador (D23) |
| Perfil | Datos, Seguridad y Premium, en ese orden; correo como campo de solo lectura | Premium primero; cabecera en tarjeta; nombre y contraseña en desplegables; correo en la cabecera | Diseño de E4 (Codex), aprobado por el desarrollador (D23) |
| Admin | Subtítulo bajo el h1, navegación de secciones visible y cuatro métricas iguales | Sin subtítulo; «Estadísticas» como enlace junto al h1 y las demás secciones en «Más secciones del panel»; «Revisión pendiente» destacada con «Ir a la cola» y tres métricas de actividad; filtros en desplegables; el aviso de demostración al final | Diseño de E4 (Codex, `dac64b3`), aprobado por el desarrollador (D23) |
| Lector | Barra superior con «Volver a la obra» | Además, «Capítulo N» junto a «Volver a la obra» | Diseño de E4 (Codex, `e0b4a2d`), aprobado por el desarrollador (D23) |
| Ficha | Créditos visibles bajo la sinopsis | Autor como «Por …» bajo el título; «Publicado por» y licencia en el desplegable «Publicación y licencia» | Diseño de E4 (Codex), aprobado por el desarrollador (D23) |

Se recuperan de la maqueta: «Descubrir Premium» en «¿Cómo funciona la lectura?» de la ficha, enlazado a `/premium` (D4), y «Premium» en el pie (D5).

### Fichas de autor (1-dic)

Aprobadas por el desarrollador el 1-dic, con su tabla (`011_authors`, `docs/modelo_datos.md`), pese a las funciones congeladas. Página pública `/autores/:slug`.

- **Dos clases de ficha.** De **cuenta**: las obras con su `author_id` y sus ilustraciones; el nombre es siempre `display_name`, en vivo. De **crédito**: las obras importadas (`author_id` NULL) por `author_credit` normalizado (`author_credit_key`). Una obra de una cuenta enlaza siempre a la ficha de la cuenta, aunque `author_credit` diga otra cosa, y nunca se unen por el nombre (suplantación).
- **Alta:** la migración rellena las existentes; después, en la misma transacción, al importar una obra, al aprobar una obra o una ilustración y al editar la propia ficha. Ningún GET crea filas. Idempotente y a prueba de concurrencia. El slug (regla de RN-09; `autor` si queda vacío; `-2`, `-3`…) no cambia aunque cambie el nombre. `kind` es `publisher` en los créditos de `PUBLISHER_CREDITS` («KOMA Original» y «KOMA Originals»). Sin borrado.

| Método y ruta | Permiso | Entrada | Éxito | Errores | Auditoría |
| --- | --- | --- | --- | --- | --- |
| `GET /api/authors/:slug` | — | — | 200 `{ author: { slug, name, kind, bio, links }, comics: ComicCardDto[], comicsTotal, illustrations: IllustrationDto[], illustrationsTotal }` (primera página, 24 de cada; solo lo `approved` sin retirar) | 404 (no existe o nada público) | — |
| `GET /api/authors/:slug/comics` · `/illustrations` | — | `page` | 200 `{ comics \| illustrations, page, pageSize: 24, total }` | 400, 404 | — |
| `GET /api/me/author` | `requireAuth`, no admin | — | 200 `{ author: { slug: string \| null, published, bio, links } }` | 401, 403 | — |
| `PATCH /api/me/author` | `requireAuth`, no admin | `bio` (0–500), `website`, `instagram`, `x`, `youtube`, opcionales; `''` → null | 200, lo mismo; crea la ficha si falta | 400, 401, 403 | `author.update` |
| `GET /api/admin/authors` | `requireAdmin` | `page` | 200 `{ authors: [{ id, slug, name, kind, isAccount, bio, links }], page, pageSize, total }`, todas, por nombre | 400, 401, 403 | — |
| `PATCH /api/admin/authors/:id` | `requireAdmin` | Lo de `PATCH /api/me/author` y `kind` (`person` \| `publisher`) | 200 `{ author }` | 400, 401, 403, 404, 409 (`kind` en una ficha de cuenta) | `author.update` |

- `links = { website, instagram, x, youtube }`, cada uno `string | null`. URL absoluta `https:` de 200 caracteres como mucho, sin usuario, contraseña ni puerto; las redes, solo con su dominio exacto (también `www.` y `m.`): instagram.com; x.com o twitter.com; youtube.com o youtu.be. Se guarda normalizada.
- Cuenta suspendida (RN-15): la ficha se ve con sus obras, con `bio` y `links` en null.
- Sin cambios, ni se escribe ni se audita.
- **Cliente:** el nombre del autor enlaza a `/autores/<slug>` en las tarjetas de obra, la ficha, el hero y las ilustraciones (mosaico y detalle); sin ficha, texto. Nunca va dentro de otro enlace o botón: el enlace de la obra (o el botón de la ilustración) cubre la pieza por CSS y el del autor queda encima. En la propia ficha, obras e ilustraciones no repiten el autor. Los enlaces de la ficha, solo `https:`, en otra pestaña y con `rel="noopener noreferrer nofollow ugc"`. `/perfil` (no admin) lleva «Mi ficha de autor»; `/admin`, «Autores», como lista para editar en línea.

### Corazones y favoritos (1-dic)

Aprobados por el desarrollador el 1-dic, con sus tablas (`012_favorites`, `docs/modelo_datos.md`), pese a las funciones congeladas. Un corazón a una obra, una ilustración o un autor, con su número a la vista.

| Método y ruta | Permiso | Éxito | Errores |
| --- | --- | --- | --- |
| `PUT` · `DELETE /api/comics/:slug/favorite`, `/api/illustrations/:id/favorite`, `/api/authors/:slug/favorite` | `requireAuth`; limitador de corazones (RN-13) | 200 `{ favorites, favorited }` | 401, 403 `CSRF`, 404, 410 (obra o ilustración retirada), 429 |
| `GET /api/comics/:slug/favorite`, `/api/authors/:slug/favorite` | — | 200 `{ favorites, favorited }` (`favorited` false sin sesión) | 404, 410 |
| `GET /api/me/favorites/comics` · `/illustrations` · `/authors` (`page`) | `requireAuth` | 200 `{ comics: ComicCardDto[] \| illustrations: IllustrationDto[] \| authors: { slug, name, kind, comicsTotal, illustrationsTotal }[], page, pageSize: 24, total }` | 400, 401 |

- Da corazón cualquier cuenta activa, también el admin y también a lo propio. Dar y quitar son idempotentes; repetirlo conserva la fecha. Solo a lo público (404, o 410 si se retiró), pero un corazón ya puesto se puede quitar aunque el objetivo haya dejado de ser público.
- El número cuenta todas las cuentas (también las suspendidas, RN-15). Nunca se expone quién lo ha dado. Sin auditoría ni notificaciones.
- Listas propias: del corazón más reciente al más antiguo; lo retirado, lo pendiente y las fichas sin nada público no salen ni cuentan en `total` (RN-06).
- Las ilustraciones llevan `favorites` y `favorited` en `IllustrationDto` (tablero y ficha de autor), sin consultas por elemento; «Mis ilustraciones» y el admin no cambian. `ComicCardDto`, `ComicDto` y el objeto de la ficha de autor tampoco: usan su `GET …/favorite`.
- `Cache-Control: no-store` en todo lo anterior, en `/api/illustrations`, en `/api/authors/:slug` y en su `/illustrations`.
- Límite: 60 / min por usuario entre las seis rutas (`FAVORITES_PER_MINUTE`), después de validar; cuenta también un 404 o un 410 del servicio.
- **Cliente:** corazón (`favorite-button`) en el mosaico y el detalle de ilustraciones (`/comunidad`, `/autores/:slug` y `/perfil`, sincronizados), en la ficha de obra (no en la vista previa de una pendiente) y en la cabecera de `/autores/:slug`; en las tarjetas de obra, no. Nombre fijo («Me gusta: …») con `aria-pressed` y el número como descripción; responde al instante y, si falla, vuelve atrás y lo dice con `role="status"`; una petición a la vez; con 401, a `/entrar?next=` la página actual. `/perfil` lleva «Favoritos» (`#favoritos`, todas las cuentas; sin JS, oculto) con tres pestañas, «Autores», «Ilustraciones» y «Obras», que cargan al abrirse, de 24 en 24 con «Ver más»; al quitar un corazón, su elemento sale de la lista (con el detalle abierto, al cerrarlo). Los corazones de las listas de autores y obras van sin número: no lo traen.

### Reportes de contenido (2-dic)

Aprobados por el desarrollador el 2-dic, con su tabla (`014_reports`, `docs/modelo_datos.md`), pese a las funciones congeladas. Cualquier cuenta con sesión reporta un comentario, una obra o una ilustración; el admin lo resuelve o lo descarta.

| Método y ruta | Permiso | Éxito | Errores |
| --- | --- | --- | --- |
| `POST /api/reports` `{ targetType: 'comic', slug \| targetType: 'comment' \| 'illustration', targetId, reason, details? }` | `requireAuth`; limitador de reportes (RN-13) | 201 `{ report: { id, status } }` | 400, 401, 403 (admin o contenido propio; `CSRF`), 404 (no existe o no es público), 409 (ya reportado), 429 |
| `GET /api/admin/reports?type=comment\|comic\|illustration&status=pending\|resolved\|dismissed&page=` | `requireAdmin` | 200 `{ reports: AdminReportDto[], page, pageSize: 50, total, pending: { comment, comic, illustration } }` | 400, 401, 403 |
| `POST /api/admin/reports/:id/resolve` · `/dismiss` | `requireAdmin` | 200 `{ report: { id, status } }` | 401, 403, 404, 409 (ya revisado) |

- Motivos (`reason`): `spam`, `offensive`, `inappropriate`, `copyright`, `other`. `details` opcional, hasta `REPORT_DETAILS_MAX` (300), regla común de textos; vacío = `null`.
- Un reporte por cuenta y objetivo (índice único). El admin no reporta (modera). Solo lo público: comentario visible, obra o ilustración aprobada y no retirada. Crear no se audita (como un comentario); resolver y descartar, sí (`report.resolve`, `report.dismiss`; entidad `reports`), en la misma transacción.
- Límite: 20 / h por usuario (`REPORTS_PER_HOUR`), después de validar.
- `AdminReportDto`: `id, targetType, targetId, reason, details, status, createdAt, resolvedAt, reporter { id, displayName }, target { label, href, excerpt (200 caracteres), hidden, comicSlug }`.
- **Cliente:** botón discreto «Reportar» (`report-dialog`, `<dialog>` con motivo y detalles) en cada comentario ajeno del lector, en la ficha de obra pública y en el detalle de ilustración. `/admin#reportes`: pestañas Imágenes, Cómics y Comentarios con contador de pendientes, filtro de estado y tabla paginada; ocultar o retirar el contenido sigue en las secciones que ya existían (Comentarios, Ilustraciones, ficha de la obra), que se enlazan.

### Reemplazo de capítulos importados (D12, D13)

Para sustituir capítulos de una obra importada (por ejemplo, los caps. 2–4 de `el-senor-de-los-anillos-de-cebolla`, provisionales hasta que lleguen las páginas reales). Usa `--replace` (RN-18): en una sola transacción se retiran los capítulos vivos y se importan los nuevos con el mismo número.

1. **Local:** poner las páginas en `content/<slug>/00N/` con los comandos de la guía del README (WebP, medidas exactas) y sus títulos en `comic.json`; `npm run build && npm run content:import -- --replace <slug>:2,3,4`; comprobar la ficha, el lector y la auditoría.
2. **Online (lo ejecuta el desarrollador),** con el código desplegado:
   - antes, solo lectura, lo que dejará de verse: `psql "<DATABASE_URL de .env.online>" -c "SELECT ch.number, (SELECT count(*) FROM chapter_reads r WHERE r.chapter_id = ch.id) AS lectores, (SELECT count(*) FROM comments m JOIN panels p ON p.id = m.panel_id WHERE p.chapter_id = ch.id) AS comentarios FROM chapters ch JOIN comics c ON c.id = ch.comic_id WHERE c.slug = '<slug>' AND ch.deleted_at IS NULL ORDER BY 1;"`;
   - `npm run build && npm run content:import:online -- --replace <slug>:2,3,4`. La primera línea tiene que mostrar Neon sin `-pooler` y `r2`.

Qué pasa con los capítulos reemplazados:

- **Lecturas:** las filas de `chapter_reads` y `chapter_read_counts` se quedan en los capítulos retirados. RN-19 y RN-20 no cuentan lo retirado, así que las lecturas de la obra bajan en las estadísticas. Releer el capítulo nuevo vuelve a consumir saldo y un invitado vuelve a contar (su cookie va por id de capítulo): riesgos aceptados.
- **Comentarios:** se quedan ocultos en las viñetas del capítulo retirado (RN-06) y no pasan al nuevo.
- **Punto de abandono:** el capítulo nuevo empieza sin datos. En una obra importada no se ve en ninguna parte: no tiene autor.
- **Auditoría:** un `chapter.withdraw` por capítulo (actor `NULL`) y el `content.import` de la obra con `replaced`. Las entradas anteriores no se tocan.
- **Almacenamiento:** las imágenes antiguas se quedan en el disco o en R2, todavía referenciadas por las viñetas de los capítulos retirados: no son huérfanas. Solo quedan huérfanas, como siempre, si la transacción falla después de subir las nuevas (riesgo aceptado de RN-18).
- **URLs:** `/leer/:slug/:numero` sigue funcionando; `#v-n` lleva a la viñeta n del capítulo nuevo.

### Actividad simulada para la demo (idea 24; D14–D21)

Excepción aprobada a "los datos de demostración solo viven en local": seis cuentas que actúan como lectores reales para que la demo muestre actividad en las estadísticas y en los comentarios. Todo pasa por la API real, nunca por la BD.

- **Cuentas (D14–D17):**
  - Seis, `actividad1@demo.test` … `actividad6@demo.test`, con nombres visibles naturales: «Lucía_lee», «MarcoV», «Nerea Sol», «DaniTinta», «Sara R.» y «Leo Campos».
  - Contraseña: la de `SEED_READER_PASSWORD`, sin variable nueva, anotada en `docs/credenciales.local.md`.
  - Alta por `POST /api/auth/register`. Para respetar RN-13 (3 / h por IP), cada pasada registra como mucho 3 de las que falten; con un 429 deja de registrar y sigue con las que ya existen. El resto se registran en una pasada posterior, al menos 1 h después. Una cuenta que ya existe entra con login (también tras un 409).
- **Acciones de cada cuenta**, con `Origin` = `APP_URL`:
  - entra, lee capítulos aprobados del catálogo (`POST …/read`) y respeta el saldo (RN-02): con `READING_LIMIT` espera a `retryAt` o deja la cuenta para la siguiente pasada;
  - envía el progreso (`POST …/progress`) con una viñeta máxima determinista, función de la cuenta y del capítulo (unos 6 de cada 10 llegan al final);
  - en algunos capítulos (determinista) publica un comentario de una lista fija de textos, después de comprobar que esa cuenta no tiene ya uno en esa viñeta, y con al menos 15 s entre comentarios de la misma cuenta (RN-13: 5 / min);
  - con un 429, espera a `retryAt`; al terminar, cierra la sesión.
- **Invitados (D18):** 3 por pasada, cada uno con su propia cookie. Cada invitado lee los caps. 1 y 2 de una obra (en rotación) y, si tiene cap. 3, completa el anuncio esperando `AD_MIN_SECONDS` (RN-01) y lo lee. Como mucho, 9 lecturas de invitado por pasada. Nunca intentan el cap. 4.
- **Ritmo (D20):** pausas de unos segundos entre acciones; una pasada dura unos 15–20 minutos. Una pasada al día los días previos a la demo, lanzada por el desarrollador.
- **Obras (D19):** las aprobadas que devuelve el catálogo: en local, también las de `demo:data`; online, las importadas. El script no crea obras. El punto de abandono solo se ve en local, en el panel del autor.
- **Guarda** (`demo-activity-guard.ts`, pura, con tests `Seguridad:`): con `demo:activity`, `APP_URL` en `http` y host `localhost`, `127.0.0.1` o `koma.local`; con `demo:activity:online`, `https` y `--confirm <host>` igual al host de `APP_URL`. Solo correos `@demo.test`. Aborta si `/api/health` no responde 200. El script no importa `env.ts`, el pool ni `app`: solo habla HTTP. Nunca va en el Dockerfile, `server.ts` ni `npm start`.
- **Rastro:**
  - En `/admin` → Usuarios se reconocen por el correo `actividad*@demo.test`.
  - Auditoría: `user.register`, `auth.login_ok` y `auth.logout`. Las lecturas, el progreso y los comentarios no se auditan, como los de cualquier lector.
  - Estadísticas: suman cuentas de lector, usuarios activos de 30 días, lecturas de registrados y de invitados, comentarios de 7 días, obras más leídas y eventos de 24 h.
- **Retirada después de la demo (D21):** desde `/admin`, suspender las seis cuentas (`user.suspend`) y eliminar sus comentarios (`comment.delete`). Sus lecturas se quedan en los totales (no hay borrado físico): riesgo aceptado.

### Decisiones aprobadas del pulido (10-nov)

| # | Decisión |
| --- | --- |
| D1 | Reparto E1–E4 para Codex, en ese orden, con premium primero |
| D2 | Estudio del autor: se pule el diseño actual, no se vuelve a la maqueta; aviso flotante y `<dialog>` como en `/admin`, hechos por la IA de este repositorio antes de E3 |
| D3 | Punto de abandono con texto y barra `<meter>` |
| D4 | Vuelve «Descubrir Premium» a la ficha; «En publicación», desvío anotado |
| D5 | «Premium» vuelve al pie; «Comunidad» y «Tutoriales» en la navegación y «Ayuda» en el pie, desvíos anotados |
| D6 | Banner del hero con una imagen temporal, sustituible sin tocar código |
| D7 | Vista de impresión sin logo |
| D8 | Los seis bajos funcionales de `/admin`, antes de E2, fuera de los encargos de Codex |
| D9 | Mascota con fondo transparente: WebP para premium y nueva imagen de Open Graph |
| D12 | Reemplazo de capítulos importados: retirar y reimportar (`--replace`) |
| D13 | La importación considera solo los capítulos vivos; `--replace` se construye ya, sin ejecutarlo sobre la obra |
| D14 | Seis cuentas de actividad, registradas por la API en varias pasadas (RN-13) |
| D15 | Alta por la API, no por el seed |
| D16 | Nombres visibles naturales y correos `@demo.test` |
| D17 | Contraseña de `SEED_READER_PASSWORD` |
| D18 | Pocas lecturas de invitado: caps. libres y el del anuncio, con `AD_MIN_SECONDS` |
| D19 | Punto de abandono solo en local; el script no crea obras |
| D20 | Una pasada al día antes de la demo, lanzada por el desarrollador |
| D21 | Retirada: suspensión y eliminación de comentarios desde `/admin` |
| D22 | Hero en carrusel: las 2 obras más nuevas y el banner de D6, con `contain` (18-nov) |
| D23 | Los cambios visuales de los encargos de Codex los aprueba el desarrollador; la IA de este repositorio corrige solo lo funcional y de reglas y anota el desvío (18-nov) |

D10 y D11 no se usaron.


## Convenciones, tests y definición de terminado

### Convenciones

- Código, tablas, nombres de archivo y rutas de la API en inglés; textos de interfaz, URLs de páginas y mensajes de error en español.
- BD en snake\_case y JSON en camelCase; la conversión se hace en el repositorio.
- Acciones de auditoría con el formato `entidad.verbo` de la tabla de auditoría.
- Commits en español con prefijo y regla: `feat(reading): saldo global (RN-02)`.
- Ningún GET modifica datos. Todo dato de usuario se escapa al inyectarse en HTML (servidor) y se pinta con `textContent` (cliente).
- En búsquedas `ILIKE` se escapan `%` y `_`; el orden dinámico usa una lista blanca de columnas.
- Antes de redirigir al login, el cliente guarda el fragmento `#v-n` para volver a la viñeta.
- Las redirecciones internas son relativas (`Location: /ruta`); `APP_URL` solo se usa para URLs absolutas que salen de la app: retorno de Stripe y meta Open Graph (`og:url`, `og:image`).

### Tests

- `npm test` compila y ejecuta `node --test` sobre el JS de `dist/`.
- Ubicación: `server/src/tests/unit/` (funciones puras) y `server/src/tests/api/`, archivos `<tema>.test.ts`; el nombre de cada test empieza por su RN (`'RN-02: …'`) o, si no tiene, por `'Seguridad: …'`, para filtrar con `--test-name-pattern`.
- Funciones puras: saldo y recarga (RN-02), contador de anuncios (RN-03), token de anuncio (RN-01), permisos, vencimiento premium, generación de slug, validación de `next` y de claves de almacenamiento.
- `npm run test:api` (`node:test` + `fetch`): login, 403 sin permiso, límite de lectura y, en el bloque 4, webhook repetido.
  - BD propia: `koma_test`, en el mismo contenedor (la crea `docker/initdb/01-test-db.sql` al iniciar el volumen por primera vez; con un volumen ya existente, `docker compose down -v`). `.env.test` (versionado) solo sobrescribe `DATABASE_URL`; se carga después de `.env` (`--env-file=.env --env-file=.env.test`).
  - Antes de las pruebas, `scripts/reset-test-db.ts` ejecuta `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`, migraciones y seed. Se niega a actuar si el nombre de la BD no termina en `_test`.
  - Cada archivo usa `startTestServer()` de `tests/api/helpers.ts`: importa `app` de `app.ts` (sin `listen` ni migraciones), lo levanta con `listen(0)` en `before()` y cierra el servidor y el pool de la BD en `after()` (si no, las conexiones inactivas mantienen vivo el proceso unos 10 s). Datos únicos por ejecución (correos con `randomUUID()`).
- Cada regla RN con cálculo tiene sus ejemplos en el test antes de cerrar su bloque.

### Revisión del código generado

Antes de cada commit se revisa el diff con la lista «Antes de cada commit» de `CLAUDE.md`, «Definición de terminado». Es la única copia: no se repite aquí.

### Definición de terminado (por bloque)

La lista «Un bloque está cerrado solo cuando» de `CLAUDE.md`, «Definición de terminado». Es la única copia: no se repite aquí.

## Errores: códigos, páginas y depuración

Todo error tiene un código HTTP correcto, un `code` estable para el cliente y un `requestId` que lo une a los logs. Las rutas `/api/*` responden JSON; el resto responde una página HTML conservando el código (nunca un 200 con mensaje de error).

### Códigos de estado

| HTTP | `code` | Cuándo en esta app |
| --- | --- | --- |
| 200 / 201 / 204 | — | Lectura correcta / recurso creado / borrado o acción sin cuerpo |
| 301 | — | Ruta con `/` final; `/leer/:slug` sin número → capítulo 1 |
| 302 / 303 | — | Página privada sin sesión → login; tras enviar un formulario o volver de Stripe |
| 400 | `VALIDATION_ERROR` | zod rechaza los datos (incluye contraseña actual incorrecta y más de 150 imágenes); incluye `fields`. También cuerpo JSON mal formado o incompleto y firma del webhook de Stripe ausente o no válida (sin `fields`) |
| 401 | `UNAUTHENTICATED` | Sin sesión en la API. Páginas privadas: redirige a `/entrar?next=…`. Lector: muestra la invitación de RN-01 |
| 401 | `INVALID_CREDENTIALS` | Correo o contraseña incorrectos |
| 403 | `FORBIDDEN` | Sin permiso para la acción |
| 403 | `ACCOUNT_SUSPENDED` | Cuenta suspendida al iniciar sesión |
| 403 | `READING_LIMIT` | Saldo agotado; incluye `retryAt` |
| 403 | `AD_NOT_COMPLETED` | Token de anuncio ausente, de otra obra o con menos de `AD_MIN_SECONDS` |
| 403 | `CSRF` | `Origin` ausente o fuera de `ALLOWED_ORIGINS` |
| 404 | `NOT_FOUND` | Obra, capítulo o usuario inexistente |
| 409 | `EMAIL_TAKEN` | Correo ya registrado |
| 409 | `CONFLICT` | Acción ya realizada (p. ej. comentario ya eliminado) |
| 410 | `GONE` | Obra o capítulo retirado (RN-06) |
| 413 | `FILE_TOO_LARGE` | Imagen de más de 5 MB |
| 413 | `PAYLOAD_TOO_LARGE` | Cuerpo de la petición de más de 100 kB (4 kB en `/api/auth/*`) |
| 415 | `UNSUPPORTED_FILE` | Firma de archivo no permitida |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Charset o codificación (`Content-Encoding`) del cuerpo no admitidos |
| 429 | `RATE_LIMITED` | Límite de peticiones; cabecera `Retry-After` y `retryAt` |
| 500 | `INTERNAL_ERROR` | Error no previsto; mensaje genérico, detalle solo en logs |
| 503 | `SERVICE_UNAVAILABLE` | Base de datos o proveedor de pagos inaccesible |

### Páginas de error

- `client/public/errors/`: `403.html`, `404.html`, `410.html`, `500.html`, `503.html` (+ `offline.html` en fase 2 con la PWA).
- Cada una: mensaje claro, enlace a inicio y al catálogo (en el contenido o en la navegación común: cabecera y navegación móvil), y "Código de referencia: `{{requestId}}`", que Express inyecta.
- 401 no tiene página: redirige al login y vuelve a la página original tras entrar.
- Comparten layout y CSS con el resto del sitio.

### Depuración

- **`AppError`:** clase única `new AppError(404, 'NOT_FOUND', 'La obra no existe')`; los servicios lanzan solo esto. Lo demás se trata como 500.
- **Express 5:** propaga al `error-handler` los errores de funciones `async` sin envoltorios.
- **`requestId`:** `crypto.randomUUID()` por petición, en la cabecera `X-Request-Id`, en cada log, en la auditoría y en la respuesta de error.
- **Logger propio** (`server/src/utils/logger.ts`): una línea JSON por evento con nivel, hora, `requestId`, método, ruta, estado, ms y `userId`. La traza de pila solo va al log.
- **`GET /api/health`:** ejecuta `SELECT 1`; responde 200 o 503.
- **Fallos del proceso:** `unhandledRejection` y `uncaughtException` se registran y el proceso termina; el hosting lo reinicia.
- **Cliente:** `api.ts` muestra `message` y el `requestId`; en desarrollo registra en consola los errores globales (`error`, `unhandledrejection`).

## Trampas conocidas (versiones actuales)

La IA tiende a escribir patrones antiguos. Estas reglas se copian a `server/CLAUDE.md`, «Trampas conocidas»; la de ESM, que vale también para el cliente, a la del `CLAUDE.md` de la raíz:

- **Express 5:** comodines con nombre (`/*splat`, no `*`); `req.query` es de solo lectura (lo validado va a `res.locals`); los errores `async` se propagan solos.
- **zod 4:** usar la API de la v4 (`z.email()`, `error` en lugar de `message`, `z.flattenError()`); no copiar ejemplos de zod 3.
- **ESM:** sin `__dirname` ni `require`; usar `import.meta.dirname` e imports con extensión `.js`.
- **Stripe:** `apiVersion` fijada en el constructor; en versiones recientes `current_period_end` está en `subscription.items.data[0]`, no en la suscripción; el webhook necesita `express.raw()` antes de `express.json()`.
- **R2 con AWS SDK v3:** `region: 'auto'`, endpoint `https://<account>.r2.cloudflarestorage.com` y `requestChecksumCalculation: 'WHEN_REQUIRED'` + `responseChecksumValidation: 'WHEN_REQUIRED'`.
- **`trust proxy`:** número de saltos, nunca `true` (RN-13).
- **bcrypt:** límite de 72 bytes, no caracteres (RN-12).
- **Neon:** SSL obligatorio con `sslmode=verify-full` (con `require`, `pg` 8 avisa de que cambiará en la v9); migrar por la conexión directa, no la agrupada (`-pooler`).
- **Render:** el build debe instalar `devDependencies` (`npm ci --include=dev`) o falta `typescript`.

## Calendario hasta el 30 de noviembre

**Actualización del 1-dic:** la entrega pasa al jueves 3 de diciembre. El 1 y el 2 se pule lo visual y se carga el contenido; todo en local, sin desplegar nada online hasta que el desarrollador lo dé por bueno. Lo que quedaba de E4 (cabecera, pie, auth y errores) no se hace por falta de tiempo. Las funciones siguen congeladas.

Las funciones se congelan el 25 de noviembre para dejar 5 días a pruebas, documentación y ensayo, y la entrega es el 30 (DL9 de `plan_limpieza.md`, decidida el 16-nov: el plazo oficial se amplió). Hasta el 16-nov valían la congelación el 20 y la entrega el 25. Dentro de cada bloque, lo recortable por la contingencia va al final.

| Bloque | Fechas | Contenido |
| --- | --- | --- |
| 1 · Base y despliegue | 30 oct – 3 nov | Monorepo, Docker (BD), Render + Neon, migraciones 001–003, `AppError`, logger, páginas de error, API del bloque 1, roles, auditoría, prueba mínima de Stripe, verificación de `trust proxy` |
| 2 · Catálogo y lector | 4 – 9 nov | Migraciones 004–005 y 007–008, seed, importación de `content/` (RN-18), R2 y URLs firmadas, catálogo con etiquetas, ficha, lector, RN-01 a RN-03, RN-08, anuncios (al final: intersticial) |
| Control | 12 nov | Si el bloque 2 no estaba cerrado el 11, se activa la contingencia |
| 3 · Comunidad y autor | 10 – 14 nov | Migración 006, comentarios por viñeta, compartir viñeta, perfil (CU-23), crear obra, subir capítulo (borrador → revisión), retirar, panel del autor (CU-31 recortado, RN-19) (al final: editar obra) |
| 4 · Admin y Stripe | 15 – 19 nov | Aprobación con `is_adult`, moderación, usuarios, parámetros, vista de auditoría, migración 009, suscripción con webhooks, portal, pago simulado mínimo (al final: Test Clocks) |
| 5 · Fase 2 seleccionada | 10 – 15 nov | Hecho el 10-nov: cierre del bloque 4, demo en contenedores, CU-39 con su vista de impresión, punto de abandono, Open Graph y enlace de Discord |
| Pulido | 11 – 24 nov | Pasada de diseño (estudio del autor, `/admin` con estadísticas, conjunto), contenido real y pruebas (demo en Docker con la red apagada, prueba completa de roles); sin funciones nuevas, salvo la actividad simulada para la demo (idea 24), definida el 10-nov (sección «Pulido»). Desde el 16-nov: E1 y E3 mientras se construye el bloque 6; E2, E4 y la actividad simulada, del 21 al 24 |
| 6 · Comunidad y Tutoriales | 17 – 20 nov | Migración 010, ilustraciones (API, `/comunidad` y sección de `/admin`), `/tutoriales` con su respaldo local, navegación; tests, `frontend`, `auditor` y despliegue online (al final: respaldo local de vídeos, filtro y lista de etiquetas) |
| 7 · Pruebas y demo | 26 – 30 nov | Congelación el 25. Revisión móvil y accesibilidad, README, guion de la demo, ensayo en ambos entornos (local con la red apagada) |

Calendario original hasta el bloque 5; el bloque 6 y las fechas nuevas, del 16-nov. Fechas reales en `bitacora.md`: el bloque 3 cerró el 8-nov, el 4 el 10-nov y el 5 el 10-nov (las cuatro funciones en el día). El pulido empieza el 11-nov.

Cada bloque se da por cerrado solo cuando funciona desplegado, no solo en local.

### Contingencia del 12 de noviembre

Se activa por niveles, en orden, hasta recuperar el retraso:

1. Sin Test Clocks: la demo muestra alta, portal y cancelación.
2. Sin edición de obra (CU-30 queda en retirar) y sin anuncio intersticial.
3. App sin contenedor, en el host y en el puerto 3000: `HOST=0.0.0.0 APP_URL=http://koma.local:3000 ALLOWED_ORIGINS=http://koma.local:3000 node --env-file=.env server/dist/server.js` (`npm start` no carga `.env`; las variables de la línea de comandos tienen prioridad sobre `.env`). La demo en la LAN pasa a `http://koma.local:3000`. Cortafuegos, solo la red local: `sudo ufw allow from 192.168.1.0/24 to any port 3000 proto tcp`.

### Contingencia del 14 de noviembre

Si la noche del 14 lo empezado no está desplegado y auditado, se recorta en este orden: enlace de Discord, Open Graph. CU-39 y el punto de abandono no se dejan a medias: si el 13 no están cerrados, el bloque 5 se queda ahí. (No se activó: el bloque 5 cerró el 10-nov.)

### Contingencia del 20 de noviembre

Si la noche del 20 el bloque 6 no está desplegado y auditado, se recorta en este orden: el respaldo local de vídeos (en la demo, los vídeos se ponen con un reproductor fuera de Koma), el filtro por etiqueta y la lista de etiquetas. Publicar, aprobar y retirar ilustraciones no se recortan.

## Decisiones

Aprobadas el 30 de octubre tras las dos auditorías (la demo en la LAN de confianza, el 1 de noviembre); pasan a `ideas_base.md` y a CLAUDE.md.

| Tema | Decisión |
| --- | --- |
| Método | Vibecoding con Claude Code; bitácora en `docs/bitacora.md` |
| Dedicación | 6 h o más al día, fines de semana incluidos |
| Alcance | Recorte B + demo local en la LAN de confianza + pago simulado mínimo; contingencia por niveles el 12-nov |
| CLAUDE.md | Corto (≤ 150 líneas) con enlaces a `docs/`; generado con `/init` y revisado |
| Trabajo local | BD en Docker y app en el host; app en contenedor solo como respaldo |
| Calidad del código generado | `typecheck` + revisión del diff + pruebas de API mínimas |
| Páginas | HTML estático + API; Express comprueba la ruta e inyecta `requestId` |
| Premium | Suscripción mensual; `syncSubscription` único; portal de Stripe para cancelar; Test Clocks solo si hay tiempo |
| Stripe | Prueba mínima en el bloque 1 |
| Migraciones online | Al arrancar; seed e importación a mano desde local |
| URLs | Slug fijo + número de capítulo; el reemplazo hereda número y URL |
| Lectura | Saldo global por usuario; caps. 1–2 sin consumo; tabla `chapter_reads` desde el MVP |
| Imágenes | Todas firmadas, TTL 2 h; fallo de carga → mensaje y "Recargar" |
| Subida de capítulos | Estado `draft` → "Enviar a revisión" → `pending`; rechazo libera el número |
| Autoría | `author_credit` + `license_url`; "Autor" y "Publicado por" en la ficha |
| Contenido inicial | Importado desde `content/` por el desarrollador; sin obras con licencia NC |
| Moderación | El admin oculta y elimina comentarios (borrado lógico); un oculto no lo ve nadie |
| Rol autor | Lo activa el admin; un admin no es autor |
| Admin | Lee sin límites ni anuncios; puede retirar cualquier obra |
| Edición de obra | Sin reaprobación; queda en auditoría |
| Referidos | Fase 3, solo con enlace |
| +18 | Campo `is_adult` desde el MVP; obras +18 no aprobables ni importables en el MVP |
| Etiquetas | Combinación Y; el género es una etiqueta |
| Despliegue | Doble: local (sin internet; desarrollo en `localhost`, demo en la LAN de confianza en `http://koma.local`, sin HTTPS) y online Render + Neon + R2 |
| CSRF | `Origin` incluido en `ALLOWED_ORIGINS` (por defecto, el origen de `APP_URL`) |
| Entorno técnico | ESM, Node 24 LTS, Express 5, jsonwebtoken, `node:test` sobre JS compilado, un solo `package.json` |
| Cuentas demo | Contraseñas por variables de entorno, anotadas en `docs/credenciales.local.md` (ignorado por git) |
| Idioma | Código y API en inglés; interfaz, URLs de páginas y mensajes en español |
| Riesgos aceptados | `EMAIL_TAKEN` revela cuentas; releer un capítulo reemplazado consume saldo; sin caché de imágenes entre tramos de firma; los comentarios no pasan al capítulo de reemplazo; imágenes huérfanas de borradores, rechazos y obras cuya importación falla dentro de la transacción (RN-18); un invitado que borra cookies vuelve a contar; logout sin revocación del JWT (vale hasta caducar o hasta que cambie `token_version`); el login no tiene tope global por IP: cada correo válido distinto crea una entrada en memoria (de 0,4 a 0,5 kB con la clave y su contador) durante su ventana de 15 min (RN-13); los 5xx gastan intentos: con la BD caída, un 503 cuenta en el registro como uno de los 3 por hora y en el login como uno de los 5 fallos (el contador solo se pone a cero al acertar); un evento de Stripe de más de 100 kB recibe 413 y Stripe lo reintenta: se revisa en el bloque 4 si Workbench muestra entregas fallidas; en el punto de abandono (RN-21), un enlace `#v-n` cuenta como viñeta alcanzada; las lecturas de la actividad simulada (idea 24) no se pueden retirar y se quedan en los totales; sin internet, los vídeos de YouTube de Tutoriales no cargan (el respaldo local solo cubre los archivos que estén en el portátil); las etiquetas libres de las ilustraciones solo se revisan al aprobarlas; las imágenes de ilustraciones rechazadas o retiradas se quedan en el almacenamiento (bloque 6); una cuenta puede reservar el slug de un nombre ajeno al guardar su ficha sin nada publicado (las obras nunca se mezclan): aceptado por el desarrollador el 2-dic (demo local), lo mismo que «Ver ficha» de `/admin`, que puede dar 404 |
| Estado en el navegador | Lo que es preferencia o comodidad (advertencias aceptadas, ocultar iconos) vive en `localStorage`; permisos, saldo y límites, siempre en el servidor |
| Estadísticas | Lecturas de invitados y de registrados por separado (`chapter_read_counts`) desde el MVP; las vistas, en fase 2 |
| Valores | Los de RN-10, RN-13 y RN-16 y `AD_MIN_SECONDS=5` |
| Fase 2 | Bloque 5 (10-nov): CU-39 con vista de impresión, punto de abandono, Open Graph con imagen propia y enlace de Discord. Siguen en fase 2, fuera de la entrega: avatar, PWA y webhook de Discord. Descartados: los reportes (idea 22) |
| Bloque 6 | 16-nov: Comunidad (CU-18, sin reto, adelantado de la fase 3) y Tutoriales (CU-42), antes de la pasada de diseño; excepción a «alojar vídeos» solo para el respaldo local. Entrega el 30-nov y congelación el 25-nov (DL9) |
| Harness | Plan de limpieza (`plan_limpieza.md`, 13-nov): se aprueban las carpetas `.claude/skills/`, `.claude/hooks/` y `.github/` (CI); `.claude/` pasa a git salvo `settings.local.json`, `permiso-tests.txt`, `maqueta/` y `parches/` |

## Guía para CLAUDE.md

Instrucciones para `/init` y para revisar el resultado. Los documentos viven en `docs/`: `plan_mvp.md` (este), `ideas_base.md` y `casos_de_uso.md`.

**Objetivo:** reglas en español, sin justificaciones; lo que ya está en `docs/` se enlaza, no se copia. Tres archivos, y cada regla en uno solo:

- `CLAUDE.md` (raíz): lo común, 150 líneas como máximo. Una regla que vale para las dos carpetas, o de la que se duda, va aquí.
- `client/CLAUDE.md` y `server/CLAUDE.md`: lo que solo hace falta al tocar esa carpeta. Claude Code los carga al leer archivos de ella.

**Raíz, en este orden:**

1. **Proyecto:** una frase del objetivo del MVP, fecha de congelación (25-nov, desde el 16-nov), bloque actual (la línea `- Bloque actual:`, que lee el hook `inicio-sesion`), el stack y qué hay en los `CLAUDE.md` de las carpetas.
2. **Comandos:** la tabla de "Proyecto y comandos", con los mismos scripts que `package.json`.
3. **Tests:** dónde van y cómo se nombran, la BD de pruebas, que los tests existentes no se tocan (y su excepción) y test primero.
4. **Estructura:** árbol de carpetas del MVP (sin las de fases 2–3; lo vigila `claude-tree.test.ts`) y las reglas de arquitectura comunes: un solo servidor y el mapa de rutas, página = HTML + TS y el permiso de lectura en la API.
5. **Quién hace qué:** agentes, skills, hooks y permisos de `.claude/`.
6. **No haremos:** la columna "No haremos" completa, más "no crear nada de fases 2 y 3".
7. **Convenciones:** las comunes: idiomas, valores numéricos (zod como fuente de verdad), git y commits con RN.
8. **Trampas conocidas:** las que valen para cliente y servidor (ESM).
9. **Seguridad obligatoria:** permisos desde la BD en cada petición, SQL parametrizado, auditoría en la misma transacción, CSRF por `Origin`, escape de datos de usuario, sin datos sensibles en la auditoría.
10. **Cuándo leer `docs/`:** antes de tocar una regla, leer su RN en `plan_mvp.md`; antes de una tabla, el modelo de datos; antes de una ruta, el mapa de rutas y el contrato del bloque; antes de un CU, `casos_de_uso.md`. Si algo no está especificado, preguntar antes de implementarlo.
11. **Definición de terminado:** las listas de revisión del diff y de terminado. Es la única copia: este plan no las repite.

**`server/CLAUDE.md`:** el recorrido routes → schema → controller → service → repository → error-handler, con los drivers y `syncSubscription`; las convenciones del servidor (BD, auditoría, errores, `requestId`, `ILIKE`, redirecciones) y el resto de las trampas conocidas.

**`client/CLAUDE.md`:** las convenciones del cliente (peticiones por `api.ts`, formularios, `store`, sesión, `localStorage`, HTML semántico, CSS y el fragmento `#v-n`) y sus trampas (sin bundler).
