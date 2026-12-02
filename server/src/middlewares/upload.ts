import { rm } from 'node:fs/promises';
import os from 'node:os';
import type { ErrorRequestHandler } from 'express';
import multer from 'multer';
import { MAX_IMAGE_BYTES } from '../config/limits.js';

// Subida de una imagen (RN-10; contrato del bloque 3, "Errores de las subidas"). multer en disco, nunca en
// memoria: el archivo va a os.tmpdir() con un nombre aleatorio de multer (sin el del cliente) y el servicio lo
// copia al almacenamiento y lo borra siempre (`finally`). Un solo archivo en el campo `image`, sin campos de texto
// y 5 MB como mucho. Los errores de multer los traduce error-handler.ts (413 FILE_TOO_LARGE o 400); si corta la
// subida, multer borra el archivo parcial antes de pasar el error.
//
// Va después de requireAuthor, del limitador de subidas y de la comprobación de la obra: un 401, 403, 404, 410 o
// 429 no escribe nada en disco. Una petición que no es multipart/form-data pasa sin archivo (400 en fields.image).
// La carpeta se pide en cada subida (y no al cargar el módulo) para que los tests puedan fijar TMPDIR.
export const uploadImage = multer({
  storage: multer.diskStorage({ destination: (_req, _file, cb) => cb(null, os.tmpdir()) }),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0, parts: 1 },
}).single('image');

// Ilustraciones de la comunidad (RN-22; contrato del bloque 6): la misma imagen y, a diferencia de las viñetas, hasta
// tres campos de texto (`title`, `description` y `tags`), que zod valida después. `fieldSize` acota cada texto: la
// descripción (500 caracteres) y las etiquetas caben de sobra.
export const ILLUSTRATION_TEXT_FIELDS: readonly string[] = ['title', 'description', 'tags']; // error-handler.ts nombra el que se pasa
const ILLUSTRATION_FIELD_BYTES = 4 * 1024;

export const uploadIllustration = multer({
  storage: multer.diskStorage({ destination: (_req, _file, cb) => cb(null, os.tmpdir()) }),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
    fields: ILLUSTRATION_TEXT_FIELDS.length,
    fieldSize: ILLUSTRATION_FIELD_BYTES,
    parts: ILLUSTRATION_TEXT_FIELDS.length + 1,
  },
}).single('image');

// Va detrás de lo que sigue a multer en la ruta: si la validación del texto (o cualquier otro paso) falla, el temporal
// que dejó multer se borra antes de que el error llegue a error-handler.
export const discardUpload: ErrorRequestHandler = async (err, req, _res, next) => {
  // Si multer corta la subida (dos archivos, demasiados campos…), ya borró el parcial y `path` puede faltar.
  if (req.file?.path) await rm(req.file.path, { force: true });
  next(err);
};

// Solicitud para ser autor (2-dic): de 1 a 3 páginas de muestra en el campo `images` y seis textos que zod valida
// después. El temporal de cada archivo lo borra siempre el servicio (o discardAuthorRequestUpload si algo falla antes).
export const AUTHOR_REQUEST_TEXT_FIELDS: readonly string[] = ['artistName', 'motivation', 'portfolioUrl', 'comicTitle', 'synopsis', 'genre'];
export const AUTHOR_REQUEST_FILES_MAX = 3; // = AUTHOR_REQUEST_SAMPLES_MAX (config/limits.ts)

export const uploadAuthorRequest = multer({
  storage: multer.diskStorage({ destination: (_req, _file, cb) => cb(null, os.tmpdir()) }),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: AUTHOR_REQUEST_FILES_MAX,
    fields: AUTHOR_REQUEST_TEXT_FIELDS.length,
    fieldSize: ILLUSTRATION_FIELD_BYTES * 2,
    parts: AUTHOR_REQUEST_TEXT_FIELDS.length + AUTHOR_REQUEST_FILES_MAX,
  },
}).array('images', AUTHOR_REQUEST_FILES_MAX);

export const discardAuthorRequestUpload: ErrorRequestHandler = async (err, req, _res, next) => {
  const files = Array.isArray(req.files) ? req.files : [];
  await Promise.all(files.map((file) => rm(file.path, { force: true })));
  next(err);
};
