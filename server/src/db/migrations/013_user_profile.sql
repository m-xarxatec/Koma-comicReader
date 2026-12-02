-- Perfil ampliado (2-dic; docs/modelo_datos.md, 013_user_profile): foto, «Sobre mí» y redes de cada cuenta. La foto es
-- una clave UUID.ext del almacenamiento (como las demás imágenes; sale solo con URL firmada); las redes se guardan ya
-- normalizadas como URL https. Todo opcional (NULL).
ALTER TABLE users
  ADD COLUMN avatar_key TEXT CHECK (avatar_key ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),
  ADD COLUMN about      TEXT,
  ADD COLUMN website    TEXT,
  ADD COLUMN instagram  TEXT,
  ADD COLUMN x          TEXT,
  ADD COLUMN youtube    TEXT,
  ADD COLUMN tiktok     TEXT;
