# CLAUDE.md · Koma — plataforma de cómics

## Proyecto

**Koma**: plataforma de cómics estilo webtoon. MVP de punta a punta: un visitante encuentra una obra, la lee con límites según su rol, comenta una viñeta, paga premium en modo prueba, y un admin aprueba contenido y audita cada acción sensible. Especificaciones completas en `docs/`. Funciones congeladas el 25-nov; entrega el 3-dic (`docs/plan_mvp.md`, «Calendario»).

- Bloque actual: **Pulido visual y contenido (1 – 2 dic)**, con la entrega el jueves 3-dic. Todo **solo en local**, PC y portátil: nada se despliega ni se sube online hasta que el desarrollador lo dé por bueno. E1, E2 y E3 cerrados; de E4, todo menos cabecera, pie, auth y errores, que se quedan como están por falta de tiempo (1-dic). Sin funciones nuevas (congeladas el 25-nov). Todo en `docs/plan_mvp.md`, «Pulido» y «Calendario». Actualizar esta línea al cambiar de bloque.
- Stack: Node 24 LTS, Express 5, TypeScript estricto sin any (ESM, module: NodeNext), PostgreSQL con SQL a mano (`pg`), zod 4, HTML/CSS/TS sin frameworks. Un solo `package.json` en la raíz (`"type": "module"`, `engines.node: ">=24.2 <25"`: `import.meta.main` exige 24.2).
- Reglas por carpeta: `client/CLAUDE.md` (HTML, CSS y TS del cliente) y `server/CLAUDE.md` (recorrido de una petición, convenciones y trampas del servidor). Claude Code los carga al leer archivos de su carpeta; antes de tocar una carpeta, lee su `CLAUDE.md`.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `docker compose up -d db` | Levanta solo Postgres (desarrollo diario; la app corre en el host) |
| `npm run watch` · `npm run dev` | `tsc -b --watch` (terminal 1) · `node --watch --env-file=.env server/dist/server.js` (terminal 2; ejecuta lo compilado) |
| `npm run build` / `npm run typecheck` | `tsc -b` (raíz con referencias a `server/` y `client/`); compilar es comprobar tipos |
| `npm start` · `npm run migrate` | `node server/dist/server.js` (online; aplica migraciones al arrancar) · solo las migraciones pendientes |
| `npm run seed` · `npm run content:import` (y `seed:online` · `content:import:online`) | Cuentas demo, etiquetas base, anuncios y `settings` · importa `content/` (RN-18; requiere `migrate`; `-- --replace <slug>:<n>,…` retira y reimporta capítulos). `:online` se ejecuta desde local hacia Neon + R2 con `--env-file=.env.online` (ignorado por git y Docker) e imprime al empezar el host de la BD y `STORAGE_DRIVER` |
| `python tools/import_comics.py` (en Linux, `python3`; `--simular`, `--sin-importar`, `--si`, `--autor`, `--adultos`; tras `--`, argumentos de `content:import`) | Herramienta local (Python, solo biblioteca estándar): lee `comics-inbox/` (capítulos por patrón, orden natural de páginas, portada, ficha o preguntas), deja cada obra en `content/` con el formato de RN-18 y ejecuta `npm run build` y `npm run content:import`. Las +18 (nombre, carpeta `+18`, ficha o `--adultos`, con confirmación) se apartan en `content-adultos/` sin importarse (RN-17, fase 3). Tests: `python -m unittest discover -s tools -p "test_*.py"` |
| `npm run ilustraciones` (`-- --simular`, `--sin-aprobar`, `--dejar-pendientes N`, `--url`) | Lanza `tools/import_illustrations.py` (Python) con las contraseñas del seed cargadas como en `demo:data`: publica `comics-inbox/ilustraciones/` en el tablero por la API con la app arrancada (RN-22), con las cuentas `ilustrador1…10@demo.test` de `demo:data`: una por autor (del nombre del archivo o de la ficha, con su nombre visible) y el resto repartido; etiquetas preguntadas si faltan; la aprueba el admin (salvo `pendientes/`). Guía paso a paso: `comics-inbox/LEEME_ILUSTRACIONES.txt` |
| `npm run demo:data` · `npm run demo:activity` (y `demo:activity:online -- --confirm <host>`) | Datos de demostración para el panel del autor (obras, lecturas y comentarios) y las 10 cuentas `ilustrador*@demo.test` de `import_illustrations.py` (solo esas, sin obras: `npm run demo:ilustradores`); solo BD local: aborta si no lo es · una pasada de la actividad simulada (idea 24) por la API, con la app arrancada; `-- --fast` solo en local |
| `npm run demo:masivo` | `demo-bulk.ts`: 30 días de uso simulado sobre las obras publicadas (150 cuentas `masivo*@demo.test`, lecturas, comentarios, favoritos, reportes, solicitudes de autor y suspensiones, con auditoría; semilla fija). No crea obras; solo BD local; idempotente (`--bd-test` solo para probarlo en `koma_test`) |
| `python tools/descargar_tutoriales.py` (`--simular`, `--solo ID…`, `--destino`) | Herramienta local (Python; requiere `yt-dlp` y `ffmpeg`): baja a `videos/` (ignorado por git) los vídeos de `TUTORIALS` que falten (mp4, 720p máx.) para el respaldo sin internet; después, `TUTORIAL_VIDEOS_DIR=<ruta absoluta>` en `.env` |
| `npm run demo:mdns` | Anuncia `koma.local` en la red del portátil (respondedor mDNS, solo local; para la demo en Windows sin Docker, `docs/comandos.md`, apartado 10.12) |
| `npm test` (y `test:coverage`) | `tsc -b && node --test "server/dist/tests/unit/**/*.test.js"` (funciones puras). `test:coverage` añade `--experimental-test-coverage` sobre `server/dist` (sin `tests/`) e imprime la tabla; solo cuenta los archivos que carga algún test |
| `npm run test:api` (y `test:api:coverage`) | `tsc -b && node --env-file=.env --env-file=.env.test server/dist/scripts/reset-test-db.js && node --env-file=.env --env-file=.env.test --test "server/dist/tests/api/**/*.test.js"` (reinicia `koma_test`). `test:api:coverage`, lo mismo con la cobertura de `test:coverage` |
| `docker compose up` | App + BD en contenedores (respaldo de la demo sin internet) |

- Cuentas demo: `admin@`, `author@`, `premium@`, `reader@demo.test`; contraseñas en `docs/credenciales.local.md` (ignorado por git).

## Tests

- Tests en `server/src/tests/unit/` y `server/src/tests/api/`, archivos `<tema>.test.ts`; el nombre de cada test empieza por su RN (`'RN-02: recarga 2 por periodo'`) o, si no tiene, por `'Seguridad:'`. Un solo test: `npm run build && node --test server/dist/tests/unit/<tema>.test.js`, o filtrar con `--test-name-pattern="RN-02"`.
- Pruebas de API: BD `koma_test` (`.env.test` solo sobrescribe `DATABASE_URL`); `reset-test-db.ts` hace `DROP SCHEMA` + migraciones + seed y aborta si la BD no termina en `_test`. Usan `startTestServer()` de `tests/api/helpers.ts`: importa `app` de `app.ts`, `listen(0)` en `before()` y cierra servidor y pool en `after()`.
- Los tests existentes no se modifican ni se borran (tampoco `helpers.ts` ni `reading-fixtures.ts`). Única excepción, si un cambio de contrato aprobado lo exige: parar, explicar qué aserción cambia y por qué, esperar el permiso del usuario y anotarlo en `docs/bitacora.md`.
- Toda funcionalidad o corrección trae su test nuevo en el mismo commit. Test primero: se escribe y se ve fallar antes de programar.

## Estructura

```
├── package.json · tsconfig.json (referencias) · docker-compose.yml (db, app) · Dockerfile · .dockerignore · docker/initdb/ · .env.example · .env.test · README.md · .claude/ (agentes, skills, hooks y settings.json: ver «Quién hace qué»)
├── CLAUDE.md · client/CLAUDE.md · server/CLAUDE.md   # reglas comunes · del cliente · del servidor (se cargan al leer archivos de su carpeta)
├── server/src/
│   ├── app.ts · server.ts      # server.ts → server/dist/server.js
│   ├── modules/                # auth, users, comics, chapters, reading (RN-01–03, anuncios), comments, illustrations (RN-22), authors (fichas de autor), favorites (corazones y favoritos), payments, audit, admin
│   │   └── auth/permissions.ts # ÚNICO archivo con las reglas de permisos
│   ├── middlewares/            # request-id, trailing-slash, auth, roles, rate-limit, validate, upload, csrf, error-handler
│   ├── integrations/           # misma interfaz por driver: storage (local | r2), payments (fake | stripe)
│   ├── db/                     # pool.ts (pool, withTransaction, Queryable), migrations/ (001_users … 012_favorites)
│   ├── scripts/                # migrate.ts, seed.ts, import-content.ts, reset-test-db.ts, demo-data.ts, demo-guard.ts, demo-png.ts y demo-mdns.ts (solo local), demo-activity.ts, demo-activity-guard.ts y demo-activity-plan.ts (actividad simulada, idea 24)
│   ├── config/                 # env.ts (valida variables con zod al arrancar; si falta una, termina), paths.ts, limits.ts (valores fijos del plan), tutorials.ts (lista de vídeos, CU-42)
│   ├── utils/                  # logger.ts (una línea JSON por evento), app-error.ts, html.ts (escapeHtml, fillTemplate), origin.ts (CSRF), password.ts (RN-12), page.ts (sendPage), layout.ts (head, cabecera y pie), redirect.ts (next), image.ts (firma y medidas de imagen), signing.ts (HMAC por uso), text.ts (regla común de textos), open-graph.ts (meta Open Graph), tutorials.ts (lista con respaldo local y `/videos`)
│   └── tests/                  # unit/ y api/: <tema>.test.ts
├── client/
│   ├── public/                 # pages/<página>.html, errors/<código>.html, styles/ (variables.css, layers.css, base.css, components/), icons/ (favicon.svg, sprite.svg, logo, ilustraciones de error, mascota de premium, banner del hero (`koma-hero.webp`), imagen Open Graph (`koma-og.png`) y `tutorials/<id>.webp`, la portada de cada vídeo de Tutoriales, 640 × 360, que genera `/anadir-video`)
│   └── src/                    # TS → client/dist, servido en /js
│       ├── pages/              # home, catalog, new-chapters, genres, comic, reader, auth, profile, premium, fake-checkout, author, admin, tutorials, community, author-profile
│       ├── components/         # header, comic-card, comment-panel, ad, timer, confirm-dialog (diálogo y aviso flotante del estudio, D2), hero-carousel y home-cover (carrusel del hero y portada de reserva, D22), author-link (nombre enlazado a la ficha), illustration-board e illustration-detail (mosaico y detalle), own-author y author-edit-form (fichas en /perfil y /admin), favorite-button y favorites (corazón y «Favoritos» de /perfil), gallery (cuadrícula con «Ver más»), icon
│       ├── services/           # api.ts (todas las peticiones), auth.ts, admin.ts, payments.ts, illustrations.ts, authors.ts, favorites.ts
│       └── utils/              # validate.ts, redirect.ts, catalog.ts, fullscreen.ts, ratio.ts, admin.ts, tutorials.ts, illustrations.ts, author.ts, authors.ts, favorites.ts, hero.ts
├── content/ · storage/         # obras a importar · imágenes del driver local (ignorados por git)
├── tools/ · comics-inbox/      # import_comics.py, import_illustrations.py, tools/ilustraciones.mjs (lanzador de npm) y sus tests (Python, fuera de la app y de Docker) · obras e ilustraciones de entrada (ignorada por git salvo `LEEME.txt` y `LEEME_ILUSTRACIONES.txt`)
└── docs/                       # plan_mvp.md, modelo_datos.md, ideas_base.md, casos_de_uso.md, bitacora.md, comandos.md, harness.md
```

- Un solo servidor Express: API en `/api/*`; `express.static` solo para `/styles` e `/icons` (de `client/public`) y `/js` (`client/dist`). Los HTML salen siempre por el mapa de rutas (comprobaciones, theme-color, cabecera, pie y página activa de `layout.ts` con los marcadores `<!-- @head -->`, `<!-- @header -->` y `<!-- @footer -->`, `<!-- @community -->` solo en `home.html` y `<!-- @discord-card -->` solo en `community.html`, e inyección de `requestId`), nunca por `express.static`.
- Cada página = `client/public/pages/<página>.html` + `client/src/pages/<página>.ts`, cargado con `<script type="module" src="/js/pages/<página>.js">`. Una página solo informativa (`become-author`) no lleva `.ts`.
- El permiso de lectura de un capítulo lo decide la API, no la ruta HTML: la página carga y la API devuelve capítulo, anuncio, invitación a registrarse o muro de límite.

## Quién hace qué

| Pieza (`.claude/`) | Qué hace |
| --- | --- |
| Agentes `auditor` y `frontend` | Revisan sin modificar archivos: `auditor`, el código frente a los `CLAUDE.md` y `docs/`; `frontend`, cada página frente a la maqueta (`.claude/maqueta/`) |
| Skills (`skills/`) | Solo las lanza el usuario: `/constructor` construye una tarea o un bloque con los `CLAUDE.md` y `docs/`; `/cerrar-bloque` recorre la definición de terminado; `/encargo-codex` redacta un encargo; `/reemplazar-capitulos` y `/actividad-simulada` guían esas operaciones del pulido sin ejecutarlas. `/anadir-video <enlace>` añade un vídeo a Tutoriales (título y descripción de YouTube). También las usa Claude al cerrar cada tarea: `bitacora` escribe la entrada y `entregar-commit` da los comandos git |
| Hooks (`hooks/`) | `proteger-tests` y `proteger-secretos` bloquean antes de editar o ejecutar · `verificar-al-terminar` no deja cerrar con tests protegidos cambiados ni con `npm test` en rojo · `inicio-sesion` muestra el bloque y `git status` |
| Permisos (`settings.json`) | deny: secretos, git que escribe y borrar la BD local · ask: `:online`, `psql` y scripts que escriben en la BD · allow: tests, build y lectura de git |

## No haremos

- Frameworks de frontend (React, Vue…), bundler, frameworks CSS (Bootstrap, Tailwind), ORM (Prisma, Sequelize…), microservicios ni WebSockets.
- Depender de internet el día de la presentación (ni fuentes, scripts o estilos desde CDN o servicios externos); redes públicas o desconocidas ni HTTPS en local (la demo local es en la LAN de confianza, `http://koma.local`).
- Pagos reales (online, Stripe solo en modo prueba) ni guardar datos de tarjeta; el driver `fake` nunca en producción (`env.ts` lo rechaza); anuncios reales (solo marcas inventadas).
- Imágenes con URL pública permanente; alojar vídeos (salvo el respaldo local de Tutoriales, solo en la demo local: bloque 6); borrado físico desde la interfaz (salvo viñetas de un borrador); internacionalización.
- Verificación de identidad real ni contenido +18 real; obras con licencia NC; APK o apps nativas antes de la entrega.
- **Nada de las fases 2 y 3**, salvo lo aprobado para los bloques 5 y 6 (listas cerradas en `docs/plan_mvp.md`, "Fase 2 · bloque 5" y "Bloque 6 · Comunidad y Tutoriales"): ni carpetas, ni tablas, ni rutas, ni dependencias.
- Dependencias: solo las del stack de `docs/ideas_base.md` (`express`, `zod`, `bcrypt`, `jsonwebtoken`, `cookie-parser`, `multer`, `helmet`, `express-rate-limit`, `pg`, `stripe`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`; en desarrollo `typescript` y tipos). Ninguna otra sin aprobación; sin dotenv (`--env-file` nativo).

## Convenciones

- Código, tablas, nombres de archivo y rutas de la API en inglés; textos de interfaz, URLs de páginas (`/obra/:slug`, `/leer/:slug/:numero`) y mensajes de error en español.
- Valores numéricos en constantes o en la tabla `settings`, nunca dispersos. zod en el servidor es la fuente de verdad; el cliente duplica sus constantes de forma explícita.
- Git y GitHub los maneja solo el usuario. Nunca ejecutes `git add`, `commit`, `push` ni nada que modifique el repositorio; al cerrar cada tarea, entrega los comandos `git add` y `git commit` listos para copiar. Puedes usar `git status` y `git diff` para leer. "Haz un commit" significa "dame los comandos". Commits en español con prefijo y regla: `feat(reading): saldo global (RN-02)`.
- Las del cliente, en `client/CLAUDE.md`; las del servidor, en `server/CLAUDE.md`.

## Trampas conocidas

- **ESM:** sin `__dirname` ni `require`; `import.meta.dirname` e imports con extensión `.js`, también en el cliente.
- Las del cliente, en `client/CLAUDE.md`; las del servidor (Express 5, zod 4, Stripe, R2, `trust proxy`, bcrypt, Neon y Render), en `server/CLAUDE.md`.

## Seguridad obligatoria

- Permisos calculados en el servidor en cada petición con el usuario leído de la BD (`status`, `token_version`), nunca solo del JWT. La propiedad se comprueba en el servicio; el frontend solo oculta botones.
- SQL siempre parametrizado (`$1, $2`), nunca concatenado.
- La auditoría va en la misma transacción que el cambio; `audit_log` es solo inserción (triggers contra UPDATE, DELETE y TRUNCATE). Nunca contraseñas, hashes, tokens ni datos de pago en `before`/`after`.
- CSRF: toda petición que modifica datos exige un `Origin` de `ALLOWED_ORIGINS` (por defecto, el origen de `APP_URL`; si no, 403 `CSRF`); solo el webhook de Stripe queda exento (se valida por firma). Ningún GET modifica datos. `next` (`safeNext`, `utils/redirect.ts`) solo acepta rutas que empiezan por `/`; rechaza las que empiezan por `//` o `/\` y las que contienen caracteres de control.
- Datos de usuario escapados al inyectarse en HTML (servidor) y pintados con `textContent` (cliente). Sin scripts en línea; CSP de helmet directiva a directiva.
- JWT en cookie `httpOnly`, `SameSite=Lax`, `Secure` según `COOKIE_SECURE`; nada sensible en `localStorage`.
- Imágenes siempre con URL firmada. Subidas comprobadas por firma de archivo, multer en disco, claves `UUID.ext` generadas por el servidor; `/files/:key` valida la clave con `^[0-9a-f-]{36}\.(jpg|png|webp)$` antes de tocar el disco.

## Cuándo leer `docs/`

- Antes de tocar una regla → su RN en `docs/plan_mvp.md` ("Reglas de negocio").
- Antes de una tabla, migración o seed → `docs/modelo_datos.md` (DDL, índices, triggers y seeds por bloque).
- Antes de una ruta → "Mapa de rutas HTML" y el contrato de API del bloque. Si el contrato del bloque aún no está escrito, pedirlo.
- Antes de un caso de uso → `docs/casos_de_uso.md` (comprobar su fase).
- Antes de añadir una dependencia, carpeta o módulo → stack y estructura en `docs/ideas_base.md`; cada idea aprobada lleva su fase.
- Errores, auditoría, importación de `content/` y variables de entorno → su sección en `docs/plan_mvp.md`.
- **Si algo no está especificado, preguntar antes de implementarlo.**
- Si un `CLAUDE.md` y `docs/` se contradicen, avisar y preguntar; no elegir en silencio.

## Definición de terminado

Antes de cada commit, revisar el diff:
- [ ] Cada ruta nueva tiene el middleware de permisos que le corresponde.
- [ ] SQL parametrizado; nada concatenado.
- [ ] Datos de usuario escapados (servidor) o con `textContent` (cliente).
- [ ] Las acciones sensibles escriben en `audit_log` en la misma transacción.
- [ ] Sin dependencias, carpetas ni tablas fuera del plan.

Un bloque está cerrado solo cuando:
- [ ] `npm run typecheck` sin errores.
- [ ] Funciona en local y desplegado online.
- [ ] Tests de sus RN (cada RN con cálculo tiene ejemplos) y pruebas de API en verde.
- [ ] Diff revisado con la lista anterior.
- [ ] Revisado en móvil (360 px) y escritorio, con teclado.
- [ ] Sin errores en la consola del navegador ni en los logs.
- [ ] Sus acciones sensibles aparecen en la auditoría.
- [ ] Variables nuevas en `.env.example` y en el README.
- [ ] Entrada del bloque en `docs/bitacora.md`.
