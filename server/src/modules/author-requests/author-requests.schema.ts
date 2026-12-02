import { z } from 'zod';
import { AUTHOR_REQUEST_MOTIVATION_MAX, AUTHOR_REQUEST_NAME_MAX, COMIC_SYNOPSIS_MAX, COMIC_TITLE_MAX } from '../../config/limits.js';
import { textField } from '../../utils/text.js';
import { checkAuthorLink } from '../authors/authors.rules.js';
import { SLUG_PATTERN } from '../comics/comics.schema.js';
import { routeInteger } from '../reading/reading.schema.js';

// Solicitud para ser autor (2-dic; docs/plan_mvp.md, «Pulido»). Los textos llegan en el multipart (multer los deja en
// req.body); zod es la fuente de verdad y el cliente duplica las constantes.
export const authorRequestBody = z.object({
  artistName: textField({ min: 2, max: AUTHOR_REQUEST_NAME_MAX }),
  motivation: textField({ min: 10, max: AUTHOR_REQUEST_MOTIVATION_MAX, multiline: true }),
  portfolioUrl: z
    .string({ error: 'El enlace debe ser un texto' })
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (!value) return null;
      const result = checkAuthorLink('website', value);
      if (result.ok) return result.value;
      ctx.addIssue({ code: 'custom', message: result.message });
      return z.NEVER;
    }),
  comicTitle: textField({ min: 1, max: COMIC_TITLE_MAX }),
  synopsis: textField({ min: 1, max: COMIC_SYNOPSIS_MAX, multiline: true }),
  genre: z.string({ error: 'Elige un género' }).regex(SLUG_PATTERN, { error: 'Elige un género' }),
});
export type AuthorRequestInput = z.infer<typeof authorRequestBody>;

export const authorRequestParams = z.object({ id: routeInteger('La solicitud no existe') });
export type AuthorRequestParams = z.infer<typeof authorRequestParams>;
