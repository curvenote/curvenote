// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import {
  findSignInDesign,
  getExtensionSignInDesigns,
  resolveSignInDesign,
  signInLegalLinks,
} from './signInDesigns.js';
import type { ClientExtension, ExtensionSignInDesign } from './types.js';

function design(id: string): ExtensionSignInDesign {
  return { id, name: id, component: () => null };
}

function extension(id: string, designs?: string[]): ClientExtension {
  return {
    id,
    name: id,
    description: 'Test extension',
    registerNavigation: () => [],
    ...(designs ? { getSignInDesigns: () => designs.map(design) } : {}),
  };
}

const ext = extension('ext', ['basic', 'tiered']);
const other = extension('other-ext', ['tiered', 'framed']);
const plain = extension('plain-ext');

describe('getExtensionSignInDesigns', () => {
  it('lists designs from enabled extensions only, in extension order', () => {
    const designs = getExtensionSignInDesigns([ext, other, plain], ['other-ext', 'plain-ext']);
    expect(designs.map((d) => `${d.extensionId}:${d.design.id}`)).toEqual([
      'other-ext:tiered',
      'other-ext:framed',
    ]);
  });
});

describe('resolveSignInDesign', () => {
  it('shows Core when no extension supplies designs', () => {
    expect(resolveSignInDesign([plain], ['plain-ext'])).toEqual({ id: 'core' });
  });

  it('shows Core when the extension with designs is not enabled', () => {
    expect(resolveSignInDesign([ext], [])).toEqual({ id: 'core' });
  });

  it('shows basic when an enabled extension supplies it and no design is named', () => {
    expect(resolveSignInDesign([ext], ['ext'])).toEqual({ id: 'basic', extensionId: 'ext' });
  });

  it('shows Core when no design is named and no extension supplies basic', () => {
    expect(resolveSignInDesign([other], ['other-ext'])).toEqual({ id: 'core' });
  });

  it('shows the named design from the first enabled extension that supplies it', () => {
    expect(resolveSignInDesign([ext, other], ['ext', 'other-ext'], 'tiered')).toEqual({
      id: 'tiered',
      extensionId: 'ext',
    });
    expect(resolveSignInDesign([ext, other], ['other-ext'], 'tiered')).toEqual({
      id: 'tiered',
      extensionId: 'other-ext',
    });
  });

  it('keeps a base design when the config names one, even with extensions', () => {
    expect(resolveSignInDesign([ext], ['ext'], 'core')).toEqual({ id: 'core' });
    expect(resolveSignInDesign([ext], ['ext'], 'classic')).toEqual({ id: 'classic' });
  });

  it('falls back and reports a named design nobody supplies', () => {
    expect(resolveSignInDesign([ext], ['ext'], 'framed')).toEqual({
      id: 'basic',
      extensionId: 'ext',
      missing: 'framed',
    });
    expect(resolveSignInDesign([], [], 'framed')).toEqual({ id: 'core', missing: 'framed' });
  });

  it('ignores an extension whose hook throws', () => {
    const broken: ClientExtension = {
      ...extension('broken-ext'),
      getSignInDesigns: () => {
        throw new Error('boom');
      },
    };
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(resolveSignInDesign([broken, ext], ['broken-ext', 'ext'])).toEqual({
      id: 'basic',
      extensionId: 'ext',
    });
    expect(findSignInDesign([broken], { id: 'basic', extensionId: 'broken-ext' })).toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('treats a blank design as unset', () => {
    expect(resolveSignInDesign([], [], '  ')).toEqual({ id: 'core' });
  });
});

describe('findSignInDesign', () => {
  it('finds the component for an extension design', () => {
    expect(findSignInDesign([ext, other], { id: 'framed', extensionId: 'other-ext' })?.id).toBe(
      'framed',
    );
  });

  it('returns undefined for a base design or an unknown extension', () => {
    expect(findSignInDesign([ext], { id: 'core' })).toBeUndefined();
    expect(findSignInDesign([ext], { id: 'basic', extensionId: 'gone' })).toBeUndefined();
  });
});

describe('signInLegalLinks', () => {
  const legal = 'https://curvenote.com/legal';
  const terms = 'https://example.org/terms';
  const privacy = 'https://example.org/privacy';

  it('links Curvenote’s legal page when nothing is set', () => {
    expect(signInLegalLinks(undefined)).toEqual({
      termsUrl: legal,
      privacyUrl: legal,
      ownLegal: false,
    });
    expect(signInLegalLinks({})).toEqual({ termsUrl: legal, privacyUrl: legal, ownLegal: false });
  });

  it('uses the deployment’s terms and Curvenote’s privacy when only terms are set', () => {
    expect(signInLegalLinks({ termsUrl: terms })).toEqual({
      termsUrl: terms,
      privacyUrl: legal,
      ownLegal: true,
    });
  });

  it('uses the deployment’s privacy and Curvenote’s terms when only privacy is set', () => {
    expect(signInLegalLinks({ privacyUrl: privacy })).toEqual({
      termsUrl: legal,
      privacyUrl: privacy,
      ownLegal: true,
    });
  });

  it('counts whitespace-only values as unset', () => {
    expect(signInLegalLinks({ termsUrl: '  ', privacyUrl: '\n\t' })).toEqual({
      termsUrl: legal,
      privacyUrl: legal,
      ownLegal: false,
    });
  });

  it('trims the values', () => {
    expect(signInLegalLinks({ termsUrl: ` ${terms} `, privacyUrl: ` ${privacy}\n` })).toEqual({
      termsUrl: terms,
      privacyUrl: privacy,
      ownLegal: true,
    });
  });
});
