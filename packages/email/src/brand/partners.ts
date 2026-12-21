import type { Partner } from './looks.js';

/**
 * White-label customers, by the id a deployment sets as `app.branding.brand`. This one is an
 * example: replace it with your own. Its images aren't included.
 */
export const PARTNER_IDS = ['example'] as const;
export type PartnerId = (typeof PARTNER_IDS)[number];

// Images are served from `<assets>/partners/<id>/`.
export const partners = (assets: string): Record<PartnerId, Partner> => ({
  example: {
    id: 'example',
    name: 'Example Portal',
    short: 'Example',
    accent: '#1f6feb',
    accentDark: '#6ea8fe',
    deep: '#10233f',
    tint: '#e8f0fe',
    tintDark: '#14243b',
    logo: {
      light: `${assets}/partners/example/logo.png`,
      dark: `${assets}/partners/example/logo-white.png`,
      ratio: 4,
    },
    domain: 'example.org',
    support: 'help@example.org',
    links: [{ label: 'Getting started', href: 'https://example.org' }],
  },
});
