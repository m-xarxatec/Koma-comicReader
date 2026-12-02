import { z } from 'zod';
import { USER_ABOUT_MAX } from '../../config/limits.js';
import { textField } from '../../utils/text.js';
import { displayName } from '../auth/auth.schema.js';
import { checkAuthorLink, handleToUrl, type ProfileLinkField } from '../authors/authors.rules.js';

// Un enlace del perfil: '' lo borra (null); un handle de red se convierte en su URL; si no, las reglas de
// checkAuthorLink y se guarda normalizado.
const linkField = (field: ProfileLinkField) =>
  z
    .string({ error: 'El enlace debe ser un texto' })
    .trim()
    .transform((value, ctx) => {
      if (value === '') return null;
      const result = checkAuthorLink(field, handleToUrl(field, value) ?? value);
      if (result.ok) return result.value;
      ctx.addIssue({ code: 'custom', message: result.message });
      return z.NEVER;
    })
    .optional();

// PATCH /api/me (CU-23): el nombre visible, con la regla del registro (RN-12), y desde el 2-dic «Sobre mí» y redes,
// opcionales ('' los borra). El correo no se edita en el MVP.
export const profileBody = z.object({
  displayName,
  about: textField({ min: 0, max: USER_ABOUT_MAX, multiline: true })
    .transform((value) => (value === '' ? null : value))
    .optional(),
  website: linkField('website'),
  instagram: linkField('instagram'),
  x: linkField('x'),
  youtube: linkField('youtube'),
  tiktok: linkField('tiktok'),
});
export type ProfileInput = z.infer<typeof profileBody>;
