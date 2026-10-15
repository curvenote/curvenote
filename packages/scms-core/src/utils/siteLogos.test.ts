// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { siteLogosFromMetadata } from './siteLogos.js';

describe('siteLogosFromMetadata', () => {
  it('reads the light and dark logos', () => {
    expect(
      siteLogosFromMetadata({ logo: 'light.svg', logo_dark: 'dark.svg', title: 'Curve Space' }),
    ).toEqual({ logo: 'light.svg', logo_dark: 'dark.svg' });
  });

  it('leaves out a logo that is not a string', () => {
    expect(siteLogosFromMetadata({ logo: 42, logo_dark: 'dark.svg' })).toEqual({
      logo: undefined,
      logo_dark: 'dark.svg',
    });
  });

  it('returns no logos when the metadata is missing or not an object', () => {
    expect(siteLogosFromMetadata(null)).toEqual({ logo: undefined, logo_dark: undefined });
    expect(siteLogosFromMetadata('logo.svg')).toEqual({ logo: undefined, logo_dark: undefined });
  });
});
