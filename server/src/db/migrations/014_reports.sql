-- 014_reports · copiada de docs/modelo_datos.md (fuente de verdad del esquema). Reportes de contenido (2-dic): una cuenta
-- reporta un comentario, una obra o una ilustración con un motivo de lista cerrada; el admin lo resuelve o lo descarta
-- (report.resolve, report.dismiss). Un reporte por cuenta y objetivo. target_id sin clave foránea: el objetivo depende
-- de target_type (el servicio comprueba que existe al crear el reporte).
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
