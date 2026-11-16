// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { resolveSiteSubmitScope, resolveSubmitToSiteExtension } from './submitToSite.js';
import type { ServerExtension } from './types.js';

function extension(partial: Partial<ServerExtension>): ServerExtension {
  return {
    id: partial.id ?? 'ext',
    name: partial.name ?? 'Extension',
    description: partial.description ?? 'Test extension',
    registerNavigation: partial.registerNavigation ?? (() => []),
    ...partial,
  };
}

describe('resolveSubmitToSiteExtension', () => {
  it('returns undefined when no extension operates the site', () => {
    const extensions = [
      extension({
        id: 'other',
        getOperatedSites: () => ['other-site'],
        submitToSite: async () => ({ success: true }),
      }),
    ];

    expect(resolveSubmitToSiteExtension(extensions, 'deposit-site')).toBeUndefined();
  });

  it('returns undefined when an extension operates the site but declares no submit handler', () => {
    const extensions = [
      extension({
        id: 'deposit-ext',
        getOperatedSites: () => ['deposit-site'],
      }),
    ];

    expect(resolveSubmitToSiteExtension(extensions, 'deposit-site')).toBeUndefined();
  });

  it('returns the extension when it operates the site and declares submitToSite', () => {
    const depositExt = extension({
      id: 'deposit-ext',
      getOperatedSites: () => ['deposit-site'],
      submitToSite: async () => ({ success: true, submissionVersionId: 'sv-1' }),
    });
    const extensions = [depositExt];

    expect(resolveSubmitToSiteExtension(extensions, 'deposit-site')).toBe(depositExt);
  });

  it('returns undefined when submitToSite is declared without getOperatedSites', () => {
    const extensions = [
      extension({
        id: 'deposit-ext',
        submitToSite: async () => ({ success: true }),
      }),
    ];

    expect(resolveSubmitToSiteExtension(extensions, 'deposit-site')).toBeUndefined();
  });

  it('returns undefined when getOperatedSites returns null or undefined', () => {
    const extensions = [
      extension({
        id: 'null-sites',
        getOperatedSites: () => null as unknown as string[],
        submitToSite: async () => ({ success: true }),
      }),
      extension({
        id: 'undefined-sites',
        getOperatedSites: () => undefined as unknown as string[],
        submitToSite: async () => ({ success: true }),
      }),
    ];

    expect(resolveSubmitToSiteExtension(extensions, 'deposit-site')).toBeUndefined();
  });

  it('does not throw when scanning extensions with missing or empty operated sites', () => {
    const extensions = [
      extension({
        id: 'no-operated-sites',
        submitToSite: async () => ({ success: true }),
      }),
      extension({
        id: 'empty-operated-sites',
        getOperatedSites: () => [],
        submitToSite: async () => ({ success: true }),
      }),
      extension({
        id: 'deposit-ext',
        getOperatedSites: () => ['deposit-site'],
        submitToSite: async () => ({ success: true, submissionVersionId: 'sv-1' }),
      }),
    ];

    expect(() => resolveSubmitToSiteExtension(extensions, 'deposit-site')).not.toThrow();
    expect(resolveSubmitToSiteExtension(extensions, 'deposit-site')?.id).toBe('deposit-ext');
  });

  it('returns the first matching extension when multiple declare the same site', () => {
    const first = extension({
      id: 'first',
      getOperatedSites: () => ['deposit-site'],
      submitToSite: async () => ({ success: true }),
    });
    const second = extension({
      id: 'second',
      getOperatedSites: () => ['deposit-site'],
      submitToSite: async () => ({ success: true }),
    });

    expect(resolveSubmitToSiteExtension([first, second], 'deposit-site')).toBe(first);
  });
});

describe('resolveSiteSubmitScope', () => {
  it('returns the scope the operating extension names for the site', () => {
    const extensions = [
      extension({ id: 'other-ext', getOperatedSites: () => ['other-site'] }),
      extension({
        id: 'test-ext',
        getOperatedSites: () => ['test-site'],
        getSiteSubmitScope: (siteName) => `ext:test-ext:feature:${siteName}`,
      }),
    ];

    expect(resolveSiteSubmitScope(extensions, 'test-site')).toBe('ext:test-ext:feature:test-site');
  });

  it('returns undefined when no extension operates the site', () => {
    const extensions = [
      extension({
        id: 'other-ext',
        getOperatedSites: () => ['other-site'],
        getSiteSubmitScope: () => 'ext:other-ext:feature',
      }),
    ];

    expect(resolveSiteSubmitScope(extensions, 'test-site')).toBeUndefined();
  });

  it('returns undefined when the operating extension names no scope', () => {
    const extensions = [extension({ id: 'test-ext', getOperatedSites: () => ['test-site'] })];

    expect(resolveSiteSubmitScope(extensions, 'test-site')).toBeUndefined();
  });

  it('ignores a scope from an extension that does not operate the site', () => {
    const extensions = [
      extension({ id: 'test-ext', getOperatedSites: () => ['test-site'] }),
      extension({ id: 'other-ext', getSiteSubmitScope: () => 'ext:other-ext:feature' }),
    ];

    expect(resolveSiteSubmitScope(extensions, 'test-site')).toBeUndefined();
  });
});
