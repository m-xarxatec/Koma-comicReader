-- Fichas de autor (1-dic; docs/modelo_datos.md, 011_authors). Una ficha es de una CUENTA (user_id: sus obras y sus
-- ilustraciones; el nombre es siempre users.display_name) o de un CRÉDITO importado (credit_key: las obras con
-- author_id NULL cuyo author_credit normalizado coincide). Nunca se unen por el nombre. Sin borrado.

-- Clave de un crédito: recortado, con los espacios colapsados (los que JS considera espacio: \s más los Unicode que
-- PostgreSQL no cuenta, como el de no separación) y en minúsculas. Es la única normalización: el código no la repite.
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

-- @relleno
-- Fichas de lo que ya existe: cada crédito importado y cada cuenta con alguna obra aprobada (aunque se retirase) o
-- alguna ilustración aprobada alguna vez (published_at). De la más antigua a la más nueva; el slug, del nombre sin
-- acentos (NFD sin marcas combinantes, como authorSlugBase de authors.rules.ts; RN-09, «autor» si queda vacío) y
-- -2, -3… si choca. Idempotente: lo que ya tiene ficha no se toca.
-- Los créditos de PUBLISHER_CREDITS (config/limits.ts) nacen como editorial.
-- La función es temporal: desaparece con la sesión de la migración.
CREATE OR REPLACE FUNCTION pg_temp.author_slug_base(name TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(NULLIF(regexp_replace(left(btrim(regexp_replace(lower(regexp_replace(normalize(name, NFD),
    '[\u0300-\u036F\u0483-\u0489\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE00-\uFE0F\uFE20-\uFE2F]', '', 'g')), '[^a-z0-9]+', '-', 'g'), '-'), 80), '-+$', ''), ''), 'autor')
$$;

DO $$
DECLARE
  candidate RECORD;
  base TEXT;
  free_slug TEXT;
  n INTEGER;
BEGIN
  FOR candidate IN
    SELECT * FROM (
      SELECT u.id AS user_id, NULL::text AS credit_name, u.display_name AS name,
             LEAST((SELECT min(c.created_at) FROM comics c WHERE c.author_id = u.id AND c.status = 'approved'),
                   (SELECT min(i.published_at) FROM illustrations i WHERE i.user_id = u.id AND i.published_at IS NOT NULL)) AS first_at
      FROM users u
      WHERE EXISTS (SELECT 1 FROM comics c WHERE c.author_id = u.id AND c.status = 'approved')
         OR EXISTS (SELECT 1 FROM illustrations i WHERE i.user_id = u.id AND i.published_at IS NOT NULL)
      UNION ALL
      SELECT NULL, (array_agg(c.author_credit ORDER BY c.created_at, c.id))[1], (array_agg(c.author_credit ORDER BY c.created_at, c.id))[1],
             min(c.created_at)
      FROM comics c
      WHERE c.author_id IS NULL
      GROUP BY author_credit_key(c.author_credit)
    ) pending
    ORDER BY first_at, name
  LOOP
    IF candidate.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM authors WHERE user_id = candidate.user_id) THEN CONTINUE; END IF;
    IF candidate.user_id IS NULL AND EXISTS (SELECT 1 FROM authors WHERE credit_key = author_credit_key(candidate.credit_name)) THEN CONTINUE; END IF;
    base := pg_temp.author_slug_base(candidate.name);
    free_slug := base;
    n := 1;
    WHILE EXISTS (SELECT 1 FROM authors WHERE slug = free_slug) LOOP
      n := n + 1;
      free_slug := base || '-' || n;
    END LOOP;
    INSERT INTO authors (slug, kind, user_id, credit_name, credit_key)
    VALUES (free_slug,
            CASE WHEN author_credit_key(candidate.credit_name) IN ('koma original', 'koma originals') THEN 'publisher' ELSE 'person' END,
            candidate.user_id, candidate.credit_name, author_credit_key(candidate.credit_name));
  END LOOP;
END $$;
