import { z } from 'zod';
import { AUTHOR_BIO_MAX } from '../../config/limits.js';
import { textField } from '../../utils/text.js';
import { pageQuery } from '../admin/admin.schema.js';
import { SLUG_PATTERN } from '../comics/comics.schema.js';
import { routeInteger } from '../reading/reading.schema.js';
import { checkAuthorLink, type AuthorLinkField } from './authors.rules.js';

// Entrada de la API de las fichas de autor (1-dic). zod es la fuente de verdad.

// :slug de una ficha. Uno que no cumple el patrón no puede existir: 404 (validate con `notFound: ['params']`).
export const authorParams = z.object({ slug: z.string().regex(SLUG_PATTERN, { error: 'El autor no existe' }) });
export type AuthorParams = z.infer<typeof authorParams>;

export const authorPageQuery = z.object({ page: pageQuery });
export type AuthorPageQuery = z.infer<typeof authorPageQuery>;

// Un enlace: '' (o solo espacios) lo borra (null); si no, las reglas de checkAuthorLink y se guarda normalizado.
const linkField = (field: AuthorLinkField) =>
  z
    .string({ error: 'El enlace debe ser un texto' })
    .trim()
    .transform((value, ctx) => {
      if (value === '') return null;
      const result = checkAuthorLink(field, value);
      if (result.ok) return result.value;
      ctx.addIssue({ code: 'custom', message: result.message });
      return z.NEVER;
    })
    .optional();

// PATCH /api/me/author: todos opcionales; bio de 0 a AUTHOR_BIO_MAX con la regla común de textos (varias líneas) y
// '' como null.
export const authorBody = z.object({
  bio: textField({ min: 0, max: AUTHOR_BIO_MAX, multiline: true })
    .transform((value) => (value === '' ? null : value))
    .optional(),
  website: linkField('website'),
  instagram: linkField('instagram'),
  x: linkField('x'),
  youtube: linkField('youtube'),
});
export type AuthorInput = z.infer<typeof authorBody>;

// PATCH /api/admin/authors/:id: lo mismo más el tipo (solo en las fichas de crédito; lo decide el servicio).
export const adminAuthorBody = authorBody.extend({
  kind: z.enum(['person', 'publisher'], { error: 'Tipo no válido' }).optional(),
});
export type AdminAuthorInput = z.infer<typeof adminAuthorBody>;

export const adminAuthorParams = z.object({ id: routeInteger('El autor no existe') });
export type AdminAuthorParams = z.infer<typeof adminAuthorParams>;

export const adminAuthorsQuery = z.object({ page: pageQuery });
export type AdminAuthorsQuery = z.infer<typeof adminAuthorsQuery>;
