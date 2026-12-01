-- Corazones y favoritos (1-dic; docs/modelo_datos.md, 012_favorites). Una fila = una cuenta da su corazón a una obra,
-- una ilustración o una ficha de autor; created_at ordena la lista propia. Una tabla por objetivo (sin relaciones
-- polimórficas). Quitar el corazón borra la fila: no es contenido ni acción sensible.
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
