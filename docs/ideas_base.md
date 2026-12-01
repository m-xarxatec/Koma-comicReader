# Ideas base · Koma — plataforma de cómics (proyecto final XarxaTec Activa)

Entrega: 3 de diciembre de 2026 (decidido el 1 de diciembre; antes, 30 de noviembre). Congelación de funciones: 25 de noviembre.
Regla del documento: solo se anotan ideas discutidas y aprobadas.
Documentos relacionados (en `docs/`): `plan_mvp.md` (alcance, fases, reglas RN, calendario, guía para CLAUDE.md) y `casos_de_uso.md`.

## Objetivo y método
- Lector de cómics tipo webtoon tratado como producto real; se evalúa el MVP.
- Método y objetivo del proyecto: **vibecoding**. El código lo genera Claude Code; el desarrollador especifica, revisa y corrige.
- El proceso se documenta en `docs/bitacora.md`: qué se pidió a la IA, qué falló y qué se corrigió a mano.

## Stack
| Capa | Tecnología | Uso |
|---|---|---|
| Frontend | HTML, CSS, TypeScript | Interfaz responsive (prioridad móvil) |
| Servidor | Node.js 24 LTS + Express 5 + TypeScript | API REST y servidor de páginas |
| Módulos | ESM (`"type": "module"`, `NodeNext`) | Cliente y servidor |
| Base de datos | PostgreSQL + `pg` | Datos de la plataforma; SQL escrito a mano |
| Contraseñas | bcrypt | Hash de contraseñas |
| Sesión | JWT (`jsonwebtoken`) en cookie httpOnly + `cookie-parser` | Autenticación y cookies firmadas |
| Subidas | multer | Recepción de archivos |
| Seguridad | helmet, express-rate-limit | Cabeceras HTTP y límite de peticiones |
| Validación | zod 4 | Validación de datos de entrada |
| Pagos | `stripe` | Suscripción en modo prueba |
| Almacenamiento | `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | Imágenes en Cloudflare R2 con URLs firmadas |
| Tests | `node:test` | Tests sobre el JS compilado |
| Entorno local | Docker Compose | PostgreSQL (y la app como respaldo de la demo) |

Un solo `package.json` en la raíz. Las versiones exactas se fijan al crearlo y se copian aquí.

**Versiones fijadas** (31-oct-2026, `npm install --save-exact`; Node 24.22.2, npm 11.19.1; Postgres 18 en Docker):

| Dependencia | Versión | Desarrollo | Versión |
|---|---|---|---|
| `express` | 5.3.0 | `typescript` | 7.0.2 |
| `zod` | 4.6.7 | `@types/node` | 24.19.2 |
| `bcrypt` | 6.0.0 | `@types/express` | 5.0.6 |
| `jsonwebtoken` | 9.0.3 | `@types/bcrypt` | 6.0.0 |
| `cookie-parser` | 1.4.7 | `@types/jsonwebtoken` | 9.0.10 |
| `multer` | 2.5.0 | `@types/cookie-parser` | 1.4.10 |
| `helmet` | 8.3.0 | `@types/multer` | 2.3.0 |
| `express-rate-limit` | 8.7.2 | `@types/pg` | 8.23.1 |
| `pg` | 8.23.1 | | |
| `stripe` | 23.1.0 | | |
| `@aws-sdk/client-s3` | 3.1160.0 | | |
| `@aws-sdk/s3-request-presigner` | 3.1160.0 | | |

## Estructura del proyecto
Monorepo con `client` y `server`. Un solo servidor Express sirve la API y el frontend. Las carpetas marcadas con fase **no se crean** antes de la entrega, salvo lo aprobado para los bloques 5 y 6 (ver "Decisiones tras el MVP" y "Bloque 6").

```
koma/
├── client/
│   ├── public/            # pages/<página>.html, errors/<código>.html, styles/, icons/ (favicon.svg, sprite.svg, koma-logo.webp, error-<código>.webp, koma-mascota-premium.png, koma-og.png)
│   │   ├── styles/        # variables.css, layers.css, base.css, components/ (CSS sin compilar)
│   │   ├── manifest.json  # (fase 2: PWA; ruta propia en la raíz)
│   │   └── sw.js          # (fase 2: PWA; ruta propia en la raíz)
│   ├── src/
│   │   ├── pages/         # home, reader, comic, profile, premium, author, admin,
│   │   │                  # auth, fake-checkout · (bloque 6: community, tutorials)
│   │   ├── components/    # header, comic-card, comment-panel, ad, timer
│   │   ├── services/      # api.ts (fetch centralizado), auth.ts
│   │   └── utils/         # validate.ts, redirect.ts, catalog.ts, fullscreen.ts, ratio.ts
│   └── tsconfig.json
├── server/
│   ├── src/
│   │   ├── modules/       # auth, users, comics, chapters, reading, comments, payments, audit, admin
│   │   │                  # (bloque 6: illustrations · fase 2: gamification)
│   │   │                  # reading/reading.rules.ts: reglas puras de RN-01–03 (sin BD ni reloj) · comics/comics.rules.ts: slug (RN-09)
│   │   ├── middlewares/   # request-id, trailing-slash, auth, roles, rate-limit, validate, upload, csrf, error-handler
│   │   ├── integrations/  # storage/ (driver.ts, index.ts, local.ts, r2.ts), payments (stripe, fake)
│   │   │                  # (fase 2: discord —webhook—, mailer)
│   │   ├── db/            # pool.ts, migrations/, seeds/
│   │   ├── scripts/       # migrate.ts, seed.ts, import-content.ts, reset-test-db.ts, demo-data.ts, demo-guard.ts y demo-png.ts (solo BD local) · (pulido: demo-mdns.ts, solo local; demo-activity.ts, demo-activity-guard.ts y demo-activity-plan.ts, la actividad simulada de la idea 24)
│   │   ├── config/        # env.ts, paths.ts, limits.ts (valores fijos del plan) · (bloque 6: tutorials.ts, la lista de vídeos)
│   │   ├── utils/         # logger.ts, app-error.ts, html.ts, origin.ts, password.ts, page.ts, layout.ts, redirect.ts, image.ts, signing.ts, text.ts, open-graph.ts · (bloque 6: tutorials.ts, la lista con respaldo local y `/videos`)
│   │   ├── tests/         # unit/ y api/: <tema>.test.ts
│   │   ├── app.ts
│   │   └── server.ts
│   └── tsconfig.json
├── docker/initdb/         # 01-test-db.sql: crea koma_test
├── content/               # obras para importar (ignorado por git); formato en plan_mvp.md
├── storage/               # imágenes del driver local (ignorado por git)
├── tools/                 # import_comics.py, import_illustrations.py, ilustraciones.mjs y sus tests (Python, solo local, fuera de la app y de Docker)
├── comics-inbox/          # obras e ilustraciones de entrada (ignorado por git, salvo los dos LEEME)
├── docs/                  # plan_mvp.md, modelo_datos.md, ideas_base.md, casos_de_uso.md, bitacora.md,
│                          # credenciales.local.md (ignorado por git)
├── tsconfig.json          # referencias a client y server (tsc -b)
├── package.json
├── docker-compose.yml
├── Dockerfile
├── .dockerignore
├── .claude/            # agents/auditor.md, agents/frontend.md, skills/constructor/SKILL.md (ignorado por git)
├── .env.example
├── .env.test              # solo DATABASE_URL de koma_test (versionado)
└── README.md
```

`.gitignore`: `.env`, `.env.online`, `node_modules/`, `dist/`, `/storage/`, `content/`, `content-adultos/`, `comics-inbox/` (salvo los dos LEEME), `.claude/`, `docs/credenciales.local.md`. `.env.test` sí se versiona: no contiene secretos.

**Arquitectura:** monolito modular por dominios, con arquitectura en capas y patrón Repository.

- Cada módulo: routes → schema → controller → service → repository.
- El SQL solo vive en los repositorios; la lógica de negocio, en los servicios.
- Frontend multipágina en TypeScript compilado con `tsc`, sin bundler. Cada página es `client/public/pages/<página>.html` + `client/src/pages/<página>.ts`. `express.static` solo sirve `/styles`, `/icons` y `client/dist` en `/js`; los HTML salen por el mapa de rutas.
- Páginas: HTML estático por página + datos desde `/api`. Express comprueba cada ruta en la BD (404/410/301) e inyecta el `requestId` (y, en el bloque 5, las meta etiquetas Open Graph de `/`, `/obra` y `/leer`).
- Todas las imágenes con URLs firmadas que caducan (2 h). Driver `r2` online; driver `local` (disco + firma HMAC) en desarrollo y como respaldo sin internet.
- Pagos con driver `stripe` online y driver `fake` (pago simulado mínimo) sin internet; `fake` prohibido en producción.
- Las obras se añaden copiando carpetas en `content/` y ejecutando `npm run content:import`.

**Convenciones:** código, tablas, archivos y rutas de la API en inglés; interfaz, URLs de páginas y mensajes en español.

## Despliegue
Doble despliegue con el mismo código; solo cambian las variables de entorno.

| | Local | Online |
|---|---|---|
| Uso | Desarrollo y respaldo sin internet | Demo pública |
| Web | App en el host (desarrollo, solo `localhost`); contenedor para la demo en la LAN de confianza (`http://koma.local`) | Render |
| Base de datos | PostgreSQL en contenedor | Neon |
| Imágenes | Disco local | Cloudflare R2 |
| Pagos | Pago simulado mínimo | Stripe modo prueba |

- Demo local en la LAN de confianza: `http://koma.local` por mDNS (Avahi), sin puerto; Postgres solo en `127.0.0.1`. Sin HTTPS en local ni uso en redes públicas o desconocidas.
- En `http` fuera de `localhost` no hay Web Share ni portapapeles: se muestra el enlace para copiarlo a mano (CU-06).
- Migraciones al arrancar; seed e importación de contenido a mano desde local.
- Cuentas demo (una por rol): contraseñas por variables de entorno, anotadas en `docs/credenciales.local.md`, nunca en el repo.

## Actores
| Actor | Descripción |
|---|---|
| Invitado | Sin cuenta. Lectura limitada. |
| Registrado | Cuenta gratuita. Lectura con anuncios y espera para desbloquear. |
| Premium | Sin anuncios ni espera. (Fase 3: pase anticipado y descarga sin conexión.) |
| Autor | Rol que se suma a una cuenta registrada. Lo activa el admin; cada obra se verifica al aprobarla. Sube obras propias. |
| Admin | Aprueba, publica y supervisa toda la plataforma. No es autor; importa contenido por consola. |

## Contenido inicial
- Lo añade el desarrollador en `content/` y se publica con `npm run content:import`.
- Solo licencias que permitan uso comercial (la plataforma vende suscripción): CC BY, CC BY-SA, dominio público u obra propia. Sin licencias NC.
- Candidatas: Pepper&Carrot ("Pimienta y Zanahoria", CC BY 4.0, en español) y cómics de dominio público del Digital Comic Museum (en inglés; se pueden traducir).
- Cada obra muestra autor original, "publicado por" y licencia con enlace en su ficha.

## Decisiones de alcance (30 de octubre)
- MVP con recorte B: auditoría solo de consulta, contenido semilla mínimo, tests durante cada bloque.
- Demo local en la LAN de confianza (cambio del 1 de noviembre) y pago simulado mínimo; contingencia por niveles el 12 de noviembre (ver plan).
- Editar los datos de una obra aprobada no exige reaprobación; queda en la auditoría.
- Dedicación prevista: 6 h o más al día, fines de semana incluidos.

## Decisiones tras el MVP (10 de noviembre)
El MVP (bloques 1–4) se cerró el 9 de noviembre, antes de lo previsto. Se abre un **bloque 5** con funciones de la fase 2 elegidas por su valor en la presentación. Fue la primera excepción a "nada de las fases 2 y 3"; la segunda es el bloque 6 (16 de noviembre).

Orden de construcción:

| # | Función | Idea | Notas |
|---|---|---|---|
| 1 | Estadísticas globales del admin (CU-39) y su exportación | 7 | Solo lectura; parte de las métricas de la maqueta del admin. Exportación: vista de impresión para guardar como PDF, sin dependencias |
| 2 | Punto de abandono (CU-31, resto) | 7 | Viñeta máxima alcanzada; sin migración (`chapter_reads.last_panel`) |
| 3 | Open Graph (CU-06) | 1 | En `/`, `/obra` y `/leer`; imagen propia de Koma, no la portada |
| 4 | Enlace «Únete a nuestro Discord» | 10 | Solo el enlace de invitación; el webhook sigue en fase 2 |

- El enlace de Discord empieza solo con las tres primeras desplegadas y auditadas.
- Antes de la primera: cerrar lo pendiente del bloque 4 y probar la demo en contenedores de punta a punta.
- Quedan fuera antes de la entrega: avatar, PWA, reportes (descartados), todo lo que necesita correo o cambia el login, puntos y logros, restauración y apelaciones, y la fase 3 entera (desde el 16 de noviembre, salvo las ilustraciones de la comunidad: ver "Bloque 6").
- Actividad simulada antes de la demo (idea 24): excepción a la regla de que los datos de demostración solo viven en local.
- Test Clocks de Stripe: recortado el 9 de noviembre (contingencia nivel 1).

## Pulido (desde el 10 de noviembre)
El bloque 5 se cerró el 10 de noviembre. Sin funciones nuevas, salvo la actividad simulada (idea 24). Detalle, reparto y decisiones en `plan_mvp.md`, sección «Pulido».

- **Diseño:** lo escribe Codex en encargos sucesivos (E1 premium, gracias y pago simulado; E2 `/admin`; E3 estudio del autor; E4 el conjunto), y Claude Code lo integra y lo audita. El estudio del autor se pule sobre su diseño actual, sin volver a la maqueta, y pasa al aviso flotante y al `<dialog>` de `/admin`.
- **Maqueta:** vuelve «Descubrir Premium» en la ficha y «Premium» en el pie. Desvíos anotados: «En publicación» (no hay dato), y «Ayuda» en la navegación y el pie (no tiene página). Comunidad y Tutoriales dejaron de ser un desvío el 16 de noviembre: tienen página desde el bloque 6.
- **Imágenes:** banner del hero temporal en `icons/koma-hero.webp` (la definitiva sustituye el archivo con el mismo nombre); mascota en WebP y nueva imagen de Open Graph a partir de la mascota con fondo transparente.
- **Segunda obra:** los capítulos 2 a 4 siguen siendo provisionales; se reemplazarán al final con `--replace` (idea 23).

## Bloque 6 · Comunidad y Tutoriales (16 de noviembre)
Con el plazo nuevo (entrega el 30 de noviembre, congelación el 25) se abre un **bloque 6**, del 17 al 20 de noviembre, antes de terminar la pasada de diseño. Es la segunda excepción a "nada de las fases 2 y 3". Contrato y decisiones (D1–D16) en `plan_mvp.md`, «Contrato de la API del bloque 6».

| # | Función | Idea | Notas |
|---|---|---|---|
| 1 | Comunidad: ilustraciones de los usuarios (CU-18, sin reto) | 3 | Adelantada de la fase 3; el reto semanal (CU-37) sigue en fase 3 |
| 2 | Tutoriales (CU-42) | 25 | Vídeos de YouTube incrustados, con respaldo local solo para la demo sin internet |

- «Comunidad» y «Tutoriales» entran en la cabecera, la navegación móvil y los accesos rápidos de la portada; el enlace de Discord pasa a estar dentro de `/comunidad` y sigue en el pie.
- Sin dependencias nuevas. Una migración (`010_illustrations`) y una variable opcional, solo local (`TUTORIAL_VIDEOS_DIR`).
- Si la noche del 20 no está desplegado y auditado, se recorta en este orden: el respaldo local de vídeos, el filtro por etiqueta y la lista de etiquetas. Publicar, aprobar y retirar ilustraciones no se recortan.
- El pulido sigue en paralelo: E1 y E3 durante el bloque; E2, E4 y la actividad simulada, del 21 al 24.

## Aprobadas
Entre paréntesis, la fase de cada idea o parte. Sin indicación = MVP. "Bloque 5" y "Bloque 6" = se construyen antes de la entrega (ver "Decisiones tras el MVP" y "Bloque 6").

### 1. Compartir la viñeta exacta
- Enlace profundo que abre el capítulo directamente en la viñeta compartida: `/leer/:slug/:numero#v-:n`.
- Slug de obra fijo; el capítulo se identifica por número y su reemplazo hereda número y URL.
- Viñeta = cada imagen del capítulo, en orden.
- En móvil, menú nativo de compartir (Web Share API); en escritorio, botones y copiar enlace.
- (Bloque 5) Vista previa en redes sociales (Open Graph) en `/` (texto fijo), `/obra/:slug` (título y sinopsis) y `/leer/:slug/:numero` (obra y capítulo).
  - Imagen: una propia de Koma, en PNG y servida desde `/icons`. No se usa la portada: las imágenes de las obras van con URL firmada que caduca.
  - `og:image` y `og:url` son URLs absolutas, construidas con `APP_URL`.

### 2. Seguridad visible
- Contraseñas con hash (bcrypt).
- Control de acceso por roles.
- Límite de peticiones (rate limiting) en login, registro, subidas y comentarios.
- Validación real de archivos subidos (firma del archivo y tamaño).
- Registro de auditoría consultable desde el dashboard de administración.

### 3. Ilustraciones de la comunidad (bloque 6; retos semanales en fase 3)
- (Bloque 6) Tablero público en `/comunidad` con las ilustraciones de los usuarios registrados; el detalle se abre en la misma página.
- (Bloque 6) Publica cualquier cuenta registrada activa, autores y premium incluidos; el admin no. Cada ilustración lleva imagen, título, descripción opcional y hasta 5 etiquetas libres.
- (Bloque 6) Nada se ve hasta que el admin lo aprueba; rechazar exige motivo. La retiran su dueño o el admin, y una retirada no vuelve. Como mucho 5 pendientes por usuario (RN-22).
- (Bloque 6) «Mis ilustraciones» dentro de `/comunidad`; el admin las revisa en una sección propia de `/admin`.
- (Bloque 6) Las imágenes siguen las reglas de las demás subidas: firma del archivo, 5 MB y URL firmada.
- Fuera del bloque 6: «me gusta», comentarios, perfiles públicos y contenido +18. (Desde el 1-dic hay fichas de autor y corazones: `docs/plan_mvp.md`, «Fichas de autor (1-dic)» y «Corazones y favoritos (1-dic)».)
- (Fase 3) Un reto con temática por semana dentro de la comunidad.

### 4. Comentarios por viñeta
- Icono discreto con contador en cada viñeta.
- Al tocarlo se abre un panel inferior con los comentarios; la lectura queda limpia.
- Botón para ocultar todos los iconos.
- El admin puede ocultar o eliminar comentarios (borrado lógico).

### 5. Límites de lectura y gamificación
- Invitado: caps. 1 y 2 libres; cap. 3 tras ver un anuncio; desde el cap. 4 debe registrarse.
- Registrado: un anuncio al final de cada capítulo y un intersticial cada 5 capítulos nuevos.
- Registrado: saldo de 5 capítulos; después se desbloquean 2 por periodo de espera. Los caps. 1–2 y las relecturas no consumen.
- El saldo de capítulos es global por usuario (no por obra).
- Cada lectura se registra desde el MVP.
- Tiempo de espera configurable desde el dashboard del admin (en la demo, 1 minuto).
- Premium y admin: sin espera ni anuncios.
- (Fase 2) Puntos por leer y comentar; logros desbloqueables.

### 6. PWA (fase 2; descarga en fase 3)
- Instalable para todos.
- Descarga de capítulos para lectura sin conexión: exclusiva de premium.
- No entra antes de la entrega: `http://koma.local` no es un contexto seguro y un service worker con fallos se queda instalado en los dispositivos de la demo.

### 7. Estadísticas (autor en el MVP; admin, punto de abandono y exportación en el bloque 5)
- Autor (MVP): lecturas por obra y por capítulo (total, 7 y 30 días) y comentarios recientes en su panel.
- (Bloque 5) Punto de abandono en el panel del autor:
  - Se guarda la viñeta máxima alcanzada por cada lector registrado (no la última vista). Los invitados no cuentan.
  - Por capítulo: lectores que llegan al final (en número y en porcentaje) y viñeta donde más se abandona.
  - El progreso solo actualiza una lectura ya registrada; nunca la crea. El valor solo sube.
  - Fuera del cálculo: el admin y el autor dueño.
  - El observador del lector es pasivo: si el envío falla, la lectura sigue igual.
- (Bloque 5) Admin: estadísticas de toda la plataforma (CU-39), solo lectura y sin datos personales.
  - Cuatro métricas de la maqueta: revisión pendiente, comentarios de 7 días con los moderados (sustituye a «Comentarios reportados»), usuarios activos (con alguna lectura en los últimos 30 días) y eventos recientes de 24 h.
  - Sección «Estadísticas» con cuatro tablas: usuarios por rol y estado, lecturas (total, 7 y 30 días; invitados y registrados por separado), obras más leídas, y actividad y catálogo (premium activos, obras y capítulos publicados, comentarios).
- (Bloque 5) Exportar las estadísticas del admin: vista de impresión (`@media print`) que el navegador guarda como PDF, con cabecera «Koma · Informe de la plataforma» y la fecha. Solo se imprime la sección «Estadísticas». Sin dependencias nuevas ni generación de archivos en el servidor. Se construye junto con CU-39.

### 8. Zona +18 (fase 3; campo `is_adult` en el MVP)
- Pestaña visible solo para usuarios con edad verificada (vacía en la demo).
- Verificación: fecha de nacimiento + subida simulada de documento, aprobada por el admin desde el dashboard.
- Cada obra declara si es +18 (`is_adult`) desde el MVP; el admin rechaza las mal clasificadas. En el MVP las obras +18 no se publican.

### 9. Pago premium
- Suscripción mensual con Stripe en modo de prueba (tarjetas de prueba, sin dinero real).
- Al completar el pago, el usuario sube a premium; el estado se actualiza por webhook.
- Cancelación y cambio de tarjeta en el portal de cliente de Stripe.
- Renovación con Test Clocks de Stripe: recortada el 9 de noviembre. La demo muestra alta, portal, cancelación y renovación desde el portal.
- Sin internet: pago simulado mínimo (pagar y cancelar) por el mismo servicio.
- La plataforma nunca maneja datos de tarjeta.

### 10. Discord (enlace en el bloque 5; webhook en fase 2)
- Canal real de la comunidad.
- (Bloque 5) Enlace «Únete a nuestro Discord» que abre la invitación en otra pestaña: en el pie de todas las páginas y en el acceso rápido «Comunidad» de la portada. Sin la URL de invitación configurada (`DISCORD_INVITE_URL`), el pie no lo muestra y «Comunidad» sigue en «Próximamente». Sin internet no abre nada, y la plataforma sigue funcionando igual.
- (Bloque 6) El acceso rápido «Comunidad» lleva a `/comunidad` y el enlace de Discord pasa a una tarjeta dentro de esa página; el del pie no cambia. Sin la URL configurada, ni la tarjeta ni el pie lo muestran.
- (Fase 2) Webhook que publica automáticamente cada capítulo nuevo aprobado.

### 11. Anuncios falsos
- Anuncios divertidos de marcas inventadas (nunca marcas reales).
- Fijos desde el seed; (fase 2) gestión desde el dashboard.

### 12. Etiquetas
- Etiquetas de género y temática (`#horror`, `#psicologico`…); el género es un tipo de etiqueta.
- Búsqueda combinando varias etiquetas: muestra las obras que tienen todas.

### 13. Doble factor (fase 2; TOTP en fase 3)
- Inicio de sesión desde un dispositivo nuevo: código de 6 dígitos al correo, válido 10 minutos.
- Código generado con aleatoriedad criptográfica (`crypto.randomInt`).
- Lista de dispositivos de confianza.
- Opcional: app autenticadora (TOTP).

### 14. Pase anticipado (fase 3)
- Lectura de capítulos antes de su publicación general, con premium o con puntos.

### 15. Apoyo al autor (fase 3)
- Los lectores envían puntos a un autor en cada capítulo.

### 16. Referidos (fase 3)
- Versión mínima: solo enlace de referido.

### 17. Onboarding por gustos (fase 2)
- Al registrarse, el usuario elige géneros favoritos para recibir recomendaciones.

### 18. Seguir series (fase 2)
- Notificación de capítulo nuevo por correo y en la bandeja de entrada del perfil.
- Discord publica los capítulos nuevos en el canal de la comunidad.

### 19. Advertencias de contenido
- Aviso previo en obras de horror o temas sensibles; la aceptación se recuerda por obra.

### 20. Recursos para creadores (fase 3; los vídeos, en el bloque 6: idea 25)
- Sección con libros, tutoriales, videos y tips de dibujo.
- Videos: solo enlaces o incrustaciones de YouTube; nunca se alojan en la plataforma (única excepción: el respaldo local de la idea 25).
- Temas: crear webtoons, crecer en la app, compartir en redes.
- Ubicación: los vídeos, en la pestaña propia «Tutoriales» (idea 25); el resto, por decidir.

### 21. Eventos (fase 3)
- El admin crea eventos: sorteos (tableta de dibujo, pase premium), concursos de dibujo y convocatorias de obras.

### 22. Reportes (descartada el 10 de noviembre)
- Botón de reportar en obras, contenidos, usuarios y comentarios, con revisión en el panel del admin.
- No se construye: la moderación ya se hace desde el panel del admin.

### 23. Importación de obras desde directorios
- El desarrollador copia cada obra en `content/<slug>/` con `comic.json`, portada y una carpeta por capítulo.
- `npm run content:import` valida, sube las imágenes y publica las obras ya aprobadas; es idempotente.
- Solo cuenta como existente un capítulo vivo (ni retirado ni rechazado).
- (Pulido) `--replace <slug>:<números>` retira esos capítulos y los vuelve a crear desde `content/` en la misma transacción; el reemplazo hereda número y URL. Si un número no es un capítulo vivo o no tiene carpeta, se omite la obra entera sin retirar nada.

### 24. Actividad simulada para la demo (antes de la presentación)
- Cuentas que actúan como usuarios reales, para que la plataforma muestre actividad: lecturas, progreso, comentarios y datos en las estadísticas.
- Es una excepción aprobada a la regla de que los datos de demostración solo viven en local: Koma se trata como producto real, pero es una demo de clase.
- **Cuentas:** seis, `actividad1…6@demo.test`, con nombres visibles naturales y la contraseña de `SEED_READER_PASSWORD`. Se dan de alta por la API real, como mucho tres por pasada, para respetar el límite de registro (RN-13).
- **Acciones:** siempre por la API real y respetando sus límites: leer, enviar progreso y comentar. Unas pocas lecturas de invitado por pasada, solo en los capítulos libres y en el del anuncio.
- **Entorno:** `npm run demo:activity` (local) y `npm run demo:activity:online`, con una guarda que impide ejecutarlos fuera de su destino. Una pasada al día en los días previos a la demo, lanzada por el desarrollador.
- **Punto de abandono:** se enseña solo en local; online no se crean obras desde el script.
- **Rastro y retirada:** solo queda lo que la API ya audita. Tras la demo, las cuentas se suspenden y sus comentarios se eliminan desde `/admin`; sus lecturas se quedan en los totales.

### 25. Tutoriales (bloque 6)
- Página `/tutoriales` con vídeos de YouTube incrustados, en la cabecera y en los accesos rápidos de la portada (CU-42).
- La lista de vídeos es fija y vive en el código; no se gestiona desde `/admin` ni se suben vídeos.
- Incrustados desde `youtube-nocookie.com`, cargados solo al llegar a ellos; es el único origen externo que admite la página.
- Respaldo para la demo sin internet: si el portátil tiene el archivo de un vídeo en la carpeta `TUTORIAL_VIDEOS_DIR`, la página lo reproduce desde ahí. Solo en local: online, la variable se rechaza.
- Es la única excepción a «no alojar vídeos», y solo vale para la demo local. Sin internet y sin archivo local, ese vídeo no carga.
