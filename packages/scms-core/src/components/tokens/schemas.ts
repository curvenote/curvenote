/**
 * The forms that make and remove tokens, as the actions validate them. Settings › API tokens and
 * a site's service account accept the same names, expiries and token ids.
 */
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { EXPIRY_VALUES, NAME_MAX } from './tokens.js';

export const CreateTokenSchema = zfd.formData({
  description: zfd.text(
    z
      .string({ error: 'Give the token a name.' })
      .trim()
      .min(1, 'Give the token a name.')
      .max(NAME_MAX, `Use at most ${NAME_MAX} characters for the name.`),
  ),
  expiry: zfd.text(z.enum(EXPIRY_VALUES, 'Choose an expiration.')),
});

export const DeleteTokensSchema = zfd.formData({
  tokenId: zfd.repeatable(z.array(zfd.text()).min(1, 'Choose a token to remove.')),
});
