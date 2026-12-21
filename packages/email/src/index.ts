/**
 * `@curvenote/email` — emails from MyST. {@link EmailContent} renders our mdast as React
 * Email components; {@link toEmailTree} first flattens whatever an email can't hold (a
 * table, a callout, math) to text, so any document makes a working email.
 *
 * ```tsx
 * import { render } from '@react-email/render';
 * import { Email, EmailContent } from '@curvenote/email';
 *
 * const html = await render(
 *   <Email preview="What's new">
 *     <EmailContent tree={tree} values={{ first_name: 'Ada', org: 'Example' }} />
 *   </Email>,
 * );
 * ```
 */
export {
  EmailContent,
  defaultStyles,
  fillPlaceholders,
  PLACEHOLDER_PATTERN,
  type EmailContentProps,
  type EmailStyles,
} from './render.js';
export { Email, type EmailProps } from './email.js';
export { toEmailTree, textOf, EMAIL_BLOCKS, EMAIL_INLINES } from './simplify.js';
export {
  BrandEmail,
  brandContentStyles,
  type BrandEmailProps,
  type Block,
  type Detail,
  type Guides,
} from './brand/brand-email.js';
export { detailsFromList, detailsFromTable, splitDetails } from './brand/details.js';
export {
  LOOKS,
  PARTNER_LOOKS,
  lookById,
  PALETTES,
  BRAND_COLORS,
  BRAND_GRADIENT,
  type Look,
  type Palette,
  type Partner,
  type Scheme,
} from './brand/looks.js';
export { partners, PARTNER_IDS, type PartnerId } from './brand/partners.js';
