-- Solicitud para ser autor (2-dic; docs/modelo_datos.md, 015_author_requests). Una cuenta pide el rol de autor con una
-- obra de muestra (1 a 3 páginas). Las páginas no se publican: solo las ven el admin y el solicitante, con URL firmada.
-- Una sola pendiente por cuenta (índice parcial); tras un rechazo puede enviar otra. Sin borrado.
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
