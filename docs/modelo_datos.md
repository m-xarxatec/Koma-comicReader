# Modelo de datos · Koma — plataforma de cómics (especificación para migraciones y seeds)

Fuente de verdad del esquema. El constructor escribe cada migración a partir de este documento. Si difiere de `plan_mvp.md`, manda este documento; si algo no está aquí, se pregunta.
Estado: aprobado el 30-oct-2026.

## Convenciones

- Tablas en plural y `snake_case`. Claves foráneas `<entidad>_id`, booleanos `is_*`, fechas `*_at`.
- Claves primarias `INTEGER GENERATED ALWAYS AS IDENTITY`. Excepciones: `audit_log` usa `BIGINT`; las tablas de clave natural o compuesta no tienen `id`.
- Fechas siempre `TIMESTAMPTZ`. `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` en todas las tablas; `updated_at` solo en las editables, mantenida por el trigger `set_updated_at()`.
- Estados con `TEXT` + `CHECK (... IN (...))`, nunca `ENUM`.
- Borrado lógico (`deleted_at`, `hidden_at`). Las FK sin `ON DELETE` usan el comportamiento por defecto (impide borrar); solo `comic_tags` usa `CASCADE`. Única excepción al borrado lógico: las viñetas de un capítulo en `draft` (ver RN-05).
- Las restricciones de la BD protegen invariantes (unicidad, estados, coherencia entre columnas). Los límites configurables (longitudes de RN-12, máximo de imágenes de RN-10) se validan con zod y no se duplican en `CHECK`. Excepción: `comments.body` (1–500), fijado en el plan.
- Imágenes fuera de la BD: solo se guarda la clave `UUID.ext`. El driver `local` acepta cualquier carpeta montada, NAS incluido, en `STORAGE_LOCAL_DIR`.
- `schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())` la crea `scripts/migrate.ts`, no una migración.

## Migraciones

### 001_users

```sql
CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

CREATE TABLE users (
  id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email              TEXT NOT NULL,
  password_hash      TEXT NOT NULL,
  display_name       TEXT NOT NULL,
  role               TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_author          BOOLEAN NOT NULL DEFAULT false,
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  token_version      INTEGER NOT NULL DEFAULT 0,
  premium_until      TIMESTAMPTZ,
  stripe_customer_id TEXT UNIQUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_admin_not_author CHECK (NOT (role = 'admin' AND is_author))
);
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));
CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```

### 002_settings

```sql
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER settings_set_updated_at BEFORE UPDATE ON settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```

### 003_audit_log

```sql
CREATE TABLE audit_log (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    INTEGER REFERENCES users(id),            -- NULL = invitado o sistema
  action      TEXT NOT NULL CHECK (action ~ '^[a-z_]+\.[a-z_]+$'),
  entity_type TEXT NOT NULL,
  entity_id   TEXT,
  before      JSONB,                                    -- solo campos cambiados
  after       JSONB,
  reverts_id  BIGINT REFERENCES audit_log(id),          -- fase 2
  ip          INET,
  request_id  UUID NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_created_idx ON audit_log (created_at DESC);
CREATE INDEX audit_log_actor_idx   ON audit_log (actor_id, created_at DESC);
CREATE INDEX audit_log_entity_idx  ON audit_log (entity_type, entity_id);

CREATE FUNCTION audit_log_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log es de solo inserción';
END $$;
CREATE TRIGGER audit_log_no_update_delete BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_immutable();
```

### 004_comics_tags

```sql
CREATE TABLE comics (
  id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug                TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title               TEXT NOT NULL,
  synopsis            TEXT NOT NULL,
  author_id           INTEGER REFERENCES users(id),     -- NULL = importada (RN-18)
  author_credit       TEXT NOT NULL,                    -- autor original (RN-07)
  license             TEXT NOT NULL,
  license_url         TEXT,
  authorship_declared BOOLEAN NOT NULL DEFAULT false,
  is_adult            BOOLEAN NOT NULL DEFAULT false,
  content_warning     TEXT,
  cover_key           TEXT CHECK (cover_key ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason    TEXT,
  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT comics_rejection_reason CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL),
  CONSTRAINT comics_authorship CHECK (author_id IS NULL OR authorship_declared),
  CONSTRAINT comics_adult_not_approved CHECK (NOT (is_adult AND status = 'approved'))  -- RN-17, se quita en fase 3
);
CREATE INDEX comics_author_idx ON comics (author_id);
CREATE INDEX comics_public_idx ON comics (created_at DESC)
  WHERE status = 'approved' AND deleted_at IS NULL;
CREATE TRIGGER comics_set_updated_at BEFORE UPDATE ON comics
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE tags (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name       TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('genre', 'theme')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE comic_tags (
  comic_id   INTEGER NOT NULL REFERENCES comics(id) ON DELETE CASCADE,
  tag_id     INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (comic_id, tag_id)
);
CREATE INDEX comic_tags_tag_idx ON comic_tags (tag_id);
```

El `slug` es único incluso en obras retiradas: la URL queda reservada y responde 410 (RN-06).

### 005_chapters_panels

```sql
CREATE TABLE chapters (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  comic_id         INTEGER NOT NULL REFERENCES comics(id),
  number           INTEGER NOT NULL CHECK (number >= 1),
  title            TEXT NOT NULL,                       -- por defecto "Capítulo N" (lo pone la app)
  status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'approved', 'rejected')),
  rejection_reason TEXT,
  published_at     TIMESTAMPTZ,                         -- se fija al aprobar
  deleted_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chapters_rejection_reason CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL),
  CONSTRAINT chapters_published CHECK (status <> 'approved' OR published_at IS NOT NULL)
);
CREATE UNIQUE INDEX chapters_comic_number_uq ON chapters (comic_id, number)
  WHERE deleted_at IS NULL AND status <> 'rejected';     -- RN-09: el reemplazo hereda el número
CREATE INDEX chapters_comic_idx ON chapters (comic_id);
CREATE TRIGGER chapters_set_updated_at BEFORE UPDATE ON chapters
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE panels (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id),
  position   INTEGER NOT NULL CHECK (position >= 1),
  image_key  TEXT NOT NULL UNIQUE CHECK (image_key ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),
  width      INTEGER NOT NULL CHECK (width > 0),        -- px, leídos de la cabecera del archivo
  height     INTEGER NOT NULL CHECK (height > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT panels_chapter_position_uq UNIQUE (chapter_id, position) DEFERRABLE INITIALLY IMMEDIATE
);
```

**Medidas de la viñeta:** el ancho y el alto se leen de la cabecera del archivo (JPEG, PNG o WebP, sin dependencias) al importar (RN-18) y al subir (RN-10). El lector los pone en `<img width height>` para reservar el hueco y que la página no salte mientras cargan.

**Viñetas en borrador (RN-05):** solo mientras el capítulo está en `draft`, el autor puede eliminar una viñeta. Es un borrado físico, porque nunca fue pública, y su imagen se borra del almacenamiento. Las posiciones posteriores se recompactan en la misma transacción:

```sql
SET CONSTRAINTS panels_chapter_position_uq DEFERRED;
DELETE FROM panels WHERE id = $1;
UPDATE panels SET position = position - 1 WHERE chapter_id = $2 AND position > $3;
```

También en `draft`, el autor puede mover una viñeta de la posición `$p` a `$q`; las intermedias se desplazan en una sola sentencia:

```sql
SET CONSTRAINTS panels_chapter_position_uq DEFERRED;
UPDATE panels
SET position = CASE WHEN position = $2::int THEN $3::int
                    WHEN $3::int < $2::int THEN position + 1
                    ELSE position - 1 END
WHERE chapter_id = $1 AND position BETWEEN least($2::int, $3::int) AND greatest($2::int, $3::int);
```

La restricción es `DEFERRABLE` porque, si no, estos `UPDATE` pueden chocar con la unicidad fila a fila. Fuera de `draft`, las viñetas no se tocan. La posición de una viñeta nueva es `max(position) + 1`, calculada con el capítulo bloqueado (`SELECT ... FOR UPDATE`).

### 006_comments

```sql
CREATE TABLE comments (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  panel_id   INTEGER NOT NULL REFERENCES panels(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  hidden_at  TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX comments_panel_idx ON comments (panel_id, created_at);
CREATE INDEX comments_user_idx  ON comments (user_id);
```

Solo se comenta en viñetas de capítulos `approved`; lo comprueba el servicio. El contador por viñeta se calcula sin columna guardada:

```sql
SELECT p.position, count(c.id) AS comments
FROM panels p
LEFT JOIN comments c ON c.panel_id = p.id AND c.hidden_at IS NULL AND c.deleted_at IS NULL
WHERE p.chapter_id = $1
GROUP BY p.position;
```

### 007_reading

```sql
CREATE TABLE chapter_reads (
  user_id       INTEGER NOT NULL REFERENCES users(id),
  chapter_id    INTEGER NOT NULL REFERENCES chapters(id),
  first_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),     -- hace de created_at
  last_read_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_panel    INTEGER,                                -- RN-21: viñeta máxima alcanzada (bloque 5); NULL = sin progreso
  PRIMARY KEY (user_id, chapter_id)
);
CREATE INDEX chapter_reads_chapter_idx ON chapter_reads (chapter_id);

CREATE TABLE reading_credits (
  user_id           INTEGER PRIMARY KEY REFERENCES users(id),
  balance           INTEGER NOT NULL CHECK (balance >= 0),
  period_started_at TIMESTAMPTZ,                        -- NULL = saldo lleno
  reads_since_ad    INTEGER NOT NULL DEFAULT 0 CHECK (reads_since_ad >= 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER reading_credits_set_updated_at BEFORE UPDATE ON reading_credits
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE chapter_read_counts (
  chapter_id  INTEGER NOT NULL REFERENCES chapters(id),
  day         DATE NOT NULL,
  guest_reads INTEGER NOT NULL DEFAULT 0 CHECK (guest_reads >= 0),
  user_reads  INTEGER NOT NULL DEFAULT 0 CHECK (user_reads >= 0),
  PRIMARY KEY (chapter_id, day)
);
```

**Saldo (RN-02):**
- La fila de `reading_credits` se crea en la primera lectura de cualquier capítulo (también de los caps. 1–2, que cuentan para `reads_since_ad`, RN-03), con `balance` = máximo vigente y `period_started_at` NULL; si no existe, el saldo es el máximo vigente. `period_started_at` NULL significa siempre «lleno con el máximo vigente»: si el admin sube el máximo, el saldo lleno sube con él.
- El cálculo de recarga se hace en una función pura y la fila se actualiza con `SELECT ... FOR UPDATE` para evitar dobles consumos simultáneos.

**Estadísticas** (invitados y registrados por separado):
- `user_reads` suma 1 cuando se crea la fila de `chapter_reads`, es decir, en la primera lectura de ese usuario: cuenta lectores registrados únicos.
- `guest_reads` suma 1 cuando un invitado abre un capítulo que no está en su cookie firmada de progreso. Esa cookie guarda como máximo los últimos 50 ids de capítulo contados.
- No se cuentan las lecturas del autor dueño ni del admin.
- `day` es la fecha en `Europe/Madrid`: `(now() AT TIME ZONE 'Europe/Madrid')::date`.
- Suma atómica:

```sql
INSERT INTO chapter_read_counts (chapter_id, day, guest_reads)
VALUES ($1, (now() AT TIME ZONE 'Europe/Madrid')::date, 1)
ON CONFLICT (chapter_id, day) DO UPDATE
  SET guest_reads = chapter_read_counts.guest_reads + 1;
```

Crece como capítulos × días con lecturas, sin una fila por visita. El panel del autor (bloque 3, RN-19) lee estas filas, y las estadísticas globales (bloque 5, RN-20) también.

**Punto de abandono (RN-21, bloque 5):** el progreso solo hace `UPDATE` de una fila existente, nunca `INSERT`:

```sql
UPDATE chapter_reads SET last_panel = GREATEST(COALESCE(last_panel, 0), $3)
WHERE user_id = $1 AND chapter_id = $2;
```

Sin migración ni índice nuevo: el panel del autor agrupa por `chapter_id` (`chapter_reads_chapter_idx`). `npm run demo:data` rellena `last_panel` solo donde es NULL, con un valor determinista, para que repetirlo no cambie nada.

### 008_ads

```sql
CREATE TABLE ads (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  brand      TEXT NOT NULL,                             -- marca inventada
  body       TEXT NOT NULL,                             -- antes "text" en el plan
  image_key  TEXT CHECK (image_key ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),  -- opcional
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER ads_set_updated_at BEFORE UPDATE ON ads
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```

Un anuncio sin imagen se muestra como tarjeta de texto.

### 009_billing

```sql
CREATE TABLE subscriptions (
  id                       INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id                  INTEGER NOT NULL REFERENCES users(id),
  provider                 TEXT NOT NULL CHECK (provider IN ('stripe', 'fake')),
  provider_subscription_id TEXT NOT NULL UNIQUE,        -- 'sub_…' o 'fake_<uuid>'
  status                   TEXT NOT NULL CHECK (status IN ('incomplete', 'incomplete_expired', 'trialing',
                             'active', 'past_due', 'canceled', 'unpaid', 'paused')),
  current_period_end       TIMESTAMPTZ NOT NULL,
  cancel_at_period_end     BOOLEAN NOT NULL DEFAULT false,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_user_idx ON subscriptions (user_id);
CREATE TRIGGER subscriptions_set_updated_at BEFORE UPDATE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE payment_events (
  id          TEXT PRIMARY KEY,                         -- id del evento del proveedor
  type        TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()        -- hace de created_at
);
```

`syncSubscription` actualiza `subscriptions` y recalcula `users.premium_until` en la misma transacción. Su valor es el `current_period_end` mayor entre las suscripciones `active` del usuario, o `NULL` si no hay ninguna.

### 010_illustrations (bloque 6, aprobada el 16-nov)

```sql
CREATE TABLE illustrations (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  title            TEXT NOT NULL,
  description      TEXT,
  image_key        TEXT NOT NULL UNIQUE CHECK (image_key ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),
  width            INTEGER NOT NULL CHECK (width > 0),      -- px, leídos de la cabecera del archivo
  height           INTEGER NOT NULL CHECK (height > 0),
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT,
  published_at     TIMESTAMPTZ,                             -- se fija al aprobar
  deleted_at       TIMESTAMPTZ,                             -- retirada (dueño o admin)
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT illustrations_rejection_reason CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL),
  CONSTRAINT illustrations_published CHECK (status <> 'approved' OR published_at IS NOT NULL)
);
CREATE INDEX illustrations_public_idx ON illustrations (published_at DESC)
  WHERE status = 'approved' AND deleted_at IS NULL;
CREATE INDEX illustrations_user_idx ON illustrations (user_id, created_at DESC);
CREATE TRIGGER illustrations_set_updated_at BEFORE UPDATE ON illustrations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE illustration_tags (
  illustration_id INTEGER NOT NULL REFERENCES illustrations(id),
  tag             TEXT NOT NULL CHECK (tag ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),  -- slug normalizado (RN-22)
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (illustration_id, tag)
);
CREATE INDEX illustration_tags_tag_idx ON illustration_tags (tag);
```

- Las etiquetas de la comunidad van aparte de `tags`, que son de las obras (géneros y temáticas): no se mezclan en el catálogo.
- El tope de 5 pendientes por usuario (RN-22) no es un `CHECK`: se comprueba antes de multer y otra vez en la transacción del alta, con la fila del usuario bloqueada (`SELECT … FROM users WHERE id = $1 FOR UPDATE`), para que dos subidas a la vez no lo superen.
- La retirada es lógica (`deleted_at`); la imagen se queda en el almacenamiento (riesgo aceptado, como los rechazos de RN-10).
- Tutoriales no tiene tabla: su lista es una constante versionada (`server/src/config/tutorials.ts`, D11 del bloque 6).

### 011_authors (fichas de autor, aprobada el 1-dic)

```sql
CREATE FUNCTION author_credit_key(credit TEXT) RETURNS TEXT
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
  AS $$ SELECT lower(btrim(regexp_replace(credit, '[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'))) $$;

CREATE TABLE authors (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),  -- no cambia aunque cambie el nombre
  kind        TEXT NOT NULL DEFAULT 'person' CHECK (kind IN ('person', 'publisher')),
  user_id     INTEGER UNIQUE REFERENCES users(id),
  credit_name TEXT UNIQUE,
  credit_key  TEXT UNIQUE,
  bio         TEXT,
  website     TEXT,
  instagram   TEXT,
  x           TEXT,
  youtube     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT authors_one_owner CHECK (num_nonnulls(user_id, credit_key) = 1),
  CONSTRAINT authors_credit_pair CHECK ((credit_name IS NULL) = (credit_key IS NULL)),
  CONSTRAINT authors_credit_key CHECK (credit_key = author_credit_key(credit_name)),
  CONSTRAINT authors_account_person CHECK (user_id IS NULL OR kind = 'person')
);
CREATE TRIGGER authors_set_updated_at BEFORE UPDATE ON authors
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Obras importadas por crédito (ficha de crédito y slug del autor en los DTO).
CREATE INDEX comics_credit_key_idx ON comics (author_credit_key(author_credit)) WHERE author_id IS NULL;
```

- Ficha de cuenta (`user_id`) o de crédito (`credit_key`), nunca las dos ni unidas por el nombre. El nombre de la de cuenta es `users.display_name`. Sin borrado.
- `author_credit_key` es la única normalización del crédito (el código no la repite): la usan el relleno, el alta y las consultas, con su índice sobre `comics`.
- **Relleno** (al final de la migración, idempotente): una ficha por crédito importado y por cuenta con alguna obra aprobada (aunque se retirase) o alguna ilustración aprobada alguna vez, de la más antigua a la más nueva; slug del nombre sin acentos, `-2`, `-3`… si choca; `publisher` en «KOMA Original» y «KOMA Originals». El slug se calcula en una función temporal igual que `authorSlugBase` (`api/schema-authors.test.ts` lo comprueba).
- El alta posterior (`authors.repository.ts`) usa `ON CONFLICT DO NOTHING` y vuelve a mirar, en la transacción de la importación, la aprobación o la edición.

### 012_favorites (corazones y favoritos, aprobada el 1-dic)

```sql
CREATE TABLE favorite_comics (
  user_id    INTEGER NOT NULL REFERENCES users(id),
  comic_id   INTEGER NOT NULL REFERENCES comics(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, comic_id)
);
CREATE INDEX favorite_comics_comic_idx ON favorite_comics (comic_id);

CREATE TABLE favorite_illustrations (
  user_id         INTEGER NOT NULL REFERENCES users(id),
  illustration_id INTEGER NOT NULL REFERENCES illustrations(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, illustration_id)
);
CREATE INDEX favorite_illustrations_illustration_idx ON favorite_illustrations (illustration_id);

CREATE TABLE favorite_authors (
  user_id    INTEGER NOT NULL REFERENCES users(id),
  author_id  INTEGER NOT NULL REFERENCES authors(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, author_id)
);
CREATE INDEX favorite_authors_author_idx ON favorite_authors (author_id);
```

- Una fila por cuenta y objetivo, sin relaciones polimórficas; `created_at` ordena las listas propias y repetir el corazón no la cambia (`ON CONFLICT DO NOTHING`). Quitarlo borra la fila (no es contenido). Retirar el objetivo no la borra: deja de salir y de contar en las listas.

### 013_user_profile (perfil ampliado, aprobada el 2-dic)

```sql
ALTER TABLE users
  ADD COLUMN avatar_key TEXT CHECK (avatar_key ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),
  ADD COLUMN about      TEXT,
  ADD COLUMN website    TEXT,
  ADD COLUMN instagram  TEXT,
  ADD COLUMN x          TEXT,
  ADD COLUMN youtube    TEXT,
  ADD COLUMN tiktok     TEXT;
```

- Todo opcional. `avatar_key`, clave `UUID.ext` del almacenamiento (sale solo con URL firmada; al cambiarla, la anterior se borra tras el COMMIT). `about` («Sobre mí», hasta `USER_ABOUT_MAX`, regla común de textos) y las redes, ya normalizadas como URL https (`checkAuthorLink`; un handle `@nombre` se convierte en la URL de su red). Cambios auditados como `user.update_profile` (solo los campos que cambian). Seed: «Sobre mí» y redes inventadas en las cuentas demo, sin foto.

### 014_reports (reportes de contenido, aprobada el 2-dic)

```sql
CREATE TABLE reports (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('comment', 'comic', 'illustration')),
  target_id   INTEGER NOT NULL,
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  reason      TEXT NOT NULL CHECK (reason IN ('spam', 'offensive', 'inappropriate', 'copyright', 'other')),
  details     TEXT CHECK (details IS NULL OR char_length(details) BETWEEN 1 AND 300),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
  resolved_by INTEGER REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT reports_resolution_check CHECK ((status = 'pending') = (resolved_at IS NULL) AND (resolved_by IS NULL) = (resolved_at IS NULL)),
  CONSTRAINT reports_one_per_target UNIQUE (reporter_id, target_type, target_id)
);
CREATE INDEX reports_queue_idx ON reports (target_type, status, created_at DESC);
```

- `target_id` sin clave foránea (depende de `target_type`): el servicio comprueba al crear que el objetivo existe y es público. Un reporte por cuenta y objetivo. Resolver o descartar rellena `resolved_by` y `resolved_at` y se audita (`report.resolve`, `report.dismiss`). Sin seed.

### 015_author_requests (solicitud para ser autor, aprobada el 2-dic)

```sql
CREATE TABLE author_requests (
  id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  artist_name      TEXT NOT NULL,
  motivation       TEXT NOT NULL,
  portfolio_url    TEXT,
  comic_title      TEXT NOT NULL,
  synopsis         TEXT NOT NULL,
  genre_tag_id     INTEGER NOT NULL REFERENCES tags(id),
  sample_keys      TEXT[] NOT NULL CHECK (cardinality(sample_keys) BETWEEN 1 AND 3),
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT,
  reviewed_by      INTEGER REFERENCES users(id),
  reviewed_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT author_requests_reason CHECK ((status = 'rejected') = (rejection_reason IS NOT NULL)),
  CONSTRAINT author_requests_reviewed CHECK ((status = 'pending') = (reviewed_at IS NULL))
);
CREATE UNIQUE INDEX author_requests_one_pending ON author_requests (user_id) WHERE status = 'pending';
CREATE INDEX author_requests_user_idx ON author_requests (user_id, created_at DESC);
```

- Las páginas de muestra van en `sample_keys` (claves `UUID.ext`, de 1 a 3, `AUTHOR_REQUEST_SAMPLES_MAX`); no se publican: salen solo con URL firmada al solicitante y al admin. Una pendiente por cuenta (índice parcial); tras un rechazo se puede enviar otra. Sin borrado. Auditoría: `author_request.create`, `.approve` y `.reject`. Sin seed.

## Consultas clave

Búsqueda combinando etiquetas (Y, RN y CU-01):

```sql
SELECT c.* FROM comics c
WHERE c.status = 'approved' AND c.deleted_at IS NULL
  AND c.id IN (
    SELECT comic_id FROM comic_tags
    WHERE tag_id = ANY($1::int[])
    GROUP BY comic_id
    HAVING count(*) = cardinality($1::int[])
  )
ORDER BY c.created_at DESC;
```

## Seeds

Todo idempotente: ejecutarlo dos veces no duplica nada ni pisa cambios hechos desde el panel. Cada fila creada de verdad (no omitida por `ON CONFLICT`) se audita con la acción `system.seed`: actor `NULL`, `entity_type` = la tabla, `after` = los ids o claves creados (nunca contraseñas ni hashes) y el `request_id` del script.

### Bloque 1 (tras 001–003)

| Qué | Detalle | Conflicto |
|---|---|---|
| `admin@demo.test` | `role = 'admin'`, nombre "Admin Demo" | `ON CONFLICT ((lower(email))) DO NOTHING` |
| `author@demo.test` | `is_author = true`, nombre "Autora Demo" | ídem |
| `premium@demo.test` | Nombre "Lector Premium". Con `PAYMENTS_DRIVER=fake`, `premium_until = now() + 30 días`; con `stripe`, `NULL` | ídem |
| `reader@demo.test` | Nombre "Lector Demo" | ídem |
| `settings` | `reading.wait_minutes = 1` (demo), `reading.max_balance = 5`, `reading.refill = 2` | `ON CONFLICT (key) DO NOTHING` |

Las contraseñas salen de `SEED_*_PASSWORD`. Si falta alguna, el script termina sin crear nada.

### Bloque 2 (tras 004 y 008)

- **Etiquetas base**, con `ON CONFLICT (slug) DO NOTHING`:
  - `genre`: fantasia, aventura, comedia, drama, horror, misterio, romance, ciencia-ficcion.
  - `theme`: magia, psicologico, sobrenatural, slice-of-life.
- **Tres anuncios de marcas inventadas**, solo texto. Se crean solo si `ads` está vacía:
  - "Tinta Eterna": bolígrafos que duran más que tu última racha de dibujo.
  - "Café Página Doble": la taza que aguanta un capítulo entero sin enfriarse.
  - "Gomas Arrepentidas S.A.": borramos tus trazos, no tus recuerdos.
- **Obras:** no van en el seed. Llegan con `npm run content:import` (RN-18), que además actualiza las etiquetas de `content/tags.json` con `ON CONFLICT (slug) DO UPDATE SET name, type`.

### Bloque 4 (tras 009)

- Con `PAYMENTS_DRIVER=fake`, si la cuenta premium no tiene una suscripción `active` con `current_period_end` futuro, recibe una suscripción `provider = 'fake'`, `status = 'active'` y `current_period_end = now() + 30 días`, y `premium_until` se recalcula con `syncSubscription`. Así, repetir el seed renueva la cuenta demo cuando ha caducado y no hace nada mientras sigue vigente. Desde aquí, el seed ya no escribe `premium_until` directamente.

### Fuera del seed

- **Cuentas de la actividad simulada** (`actividad1…6@demo.test`, idea 24): no son seed. Se registran por la API con `npm run demo:activity` (o `:online`), como cualquier lector, y quedan con `user.register` en la auditoría (`plan_mvp.md`, «Pulido»).

## Riesgos aceptados

- Al reemplazar un capítulo (también con `content:import -- --replace`, RN-18), sus comentarios quedan en las viñetas antiguas y el nuevo empieza sin comentarios.
- Los borradores descartados, los capítulos rechazados y las obras cuya importación falla dentro de la transacción (RN-18) dejan sus imágenes en el almacenamiento. En fase 2 se puede añadir un script de limpieza de claves sin referencia.
- Un invitado que borra sus cookies vuelve a sumar en `guest_reads`.
- Releer un capítulo que reemplazó a otro (nuevo `chapter_id`) vuelve a consumir saldo.
- Punto de abandono (RN-21): un enlace `#v-n` lleva a la viñeta n y la cuenta como alcanzada; el capítulo de reemplazo empieza sin datos.
- Logout sin revocación: cerrar sesión borra la cookie, pero el JWT no se revoca en el servidor (no hay tabla de sesiones). Un token robado sigue valiendo hasta que caduca (7 días) o hasta que cambia `token_version` (contraseña, rol o estado, RN-15).

## Estado que vive en el navegador (sin tablas)

Lo que es preferencia o comodidad de la interfaz se guarda en `localStorage`; los permisos, el saldo y los límites, siempre en el servidor.

- Advertencias aceptadas por obra (RN-08): lista de slugs. El aviso se repite una vez por dispositivo.
- Ocultar los iconos de comentarios (idea 4).
- Todo acceso a `localStorage` va envuelto en `try/catch`: si falla, la página funciona igual y vuelve a preguntar.

## Fase 3 (no crear)

Las ilustraciones y los retos se añaden sin tocar nada de lo anterior:

- `challenges (id, title, theme, starts_at, ends_at)`
- `illustrations (id, user_id, challenge_id NULL, image_key, title, hidden_at, deleted_at)`
- `illustration_comments (id, illustration_id, user_id, body, hidden_at, deleted_at)`: tabla propia, sin relaciones polimórficas.
