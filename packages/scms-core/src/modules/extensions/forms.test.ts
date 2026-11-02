// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { FormTemplate } from '../../forms/schema.js';
import { getFormTemplate, getSiteFormTemplate } from './forms.js';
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

function template(id: string): FormTemplate {
  return {
    id,
    version: 1,
    title: id,
    steps: [{ type: 'kind-and-collection', title: 'Categorize' }],
  };
}

function appConfigWith(extensions: Record<string, unknown>): AppConfig {
  return { app: { extensions } } as unknown as AppConfig;
}

const config = appConfigWith({
  a: {},
  b: {},
  ext: {},
  'no-forms': {},
  sites: {},
  bridge: {},
  'other-ext': {},
});
const article = template('article');
const preprint = template('preprint');

const sites = extension({
  id: 'sites',
  getFormTemplates: () => ({ templates: [article], defaultTemplate: 'article' }),
});
const bridge = extension({
  id: 'bridge',
  getFormTemplates: () => ({ templates: [preprint], defaultTemplate: 'preprint' }),
  getOperatedSites: () => ['deposit-site'],
});

describe('getFormTemplate', () => {
  it('finds a template any extension registers', () => {
    const extensions = [
      extension({ id: 'a', getFormTemplates: () => ({ templates: [article] }) }),
      extension({ id: 'b', getFormTemplates: () => ({ templates: [preprint] }) }),
    ];

    expect(getFormTemplate(config, extensions, 'preprint')).toBe(preprint);
  });

  it('finds nothing in an extension that is turned off', () => {
    const extensions = [extension({ id: 'a', getFormTemplates: () => ({ templates: [article] }) })];

    expect(
      getFormTemplate(appConfigWith({ a: { enabled: false } }), extensions, 'article'),
    ).toBeUndefined();
  });

  it('finds nothing when no extension registers the template', () => {
    const extensions = [extension({ getFormTemplates: () => ({ templates: [article] }) })];

    expect(getFormTemplate(config, extensions, 'preprint')).toBeUndefined();
  });
});

describe('getSiteFormTemplate', () => {
  it('opens the form of the extension that operates the site', () => {
    expect(getSiteFormTemplate(config, [sites, bridge], 'deposit-site')).toBe(preprint);
  });

  it('opens the default form on a site no extension operates', () => {
    expect(getSiteFormTemplate(config, [sites, bridge], 'curvenote-testing')).toBe(article);
  });

  it('opens the default form when the operating extension is turned off', () => {
    const bridgeOff = appConfigWith({ sites: {}, bridge: { enabled: false } });

    expect(getSiteFormTemplate(bridgeOff, [sites, bridge], 'deposit-site')).toBe(article);
  });

  it('opens the default form when the operating extension registers no form', () => {
    const otherExt = extension({ id: 'other-ext', getOperatedSites: () => ['other-site'] });

    expect(getSiteFormTemplate(config, [sites, otherExt], 'other-site')).toBe(article);
  });

  it('returns nothing when no extension declares a default', () => {
    const extensions = [
      extension({ getFormTemplates: () => ({ templates: [article] }) }),
      extension({ id: 'no-forms' }),
    ];

    expect(getSiteFormTemplate(config, extensions, 'curvenote-testing')).toBeUndefined();
  });

  it('ignores the default of an extension that is turned off or not configured', () => {
    const extensions = [
      extension({
        id: 'a',
        getFormTemplates: () => ({ templates: [article], defaultTemplate: 'article' }),
      }),
      extension({
        id: 'unconfigured',
        getFormTemplates: () => ({ templates: [preprint], defaultTemplate: 'preprint' }),
      }),
    ];

    expect(
      getSiteFormTemplate(
        appConfigWith({ a: { enabled: false } }),
        extensions,
        'curvenote-testing',
      ),
    ).toBeUndefined();
  });

  it('refuses two extensions that operate no site both declaring a default', () => {
    const extensions = [
      extension({
        id: 'a',
        getFormTemplates: () => ({ templates: [article], defaultTemplate: 'article' }),
      }),
      extension({
        id: 'b',
        getFormTemplates: () => ({ templates: [preprint], defaultTemplate: 'preprint' }),
      }),
    ];

    expect(() => getSiteFormTemplate(config, extensions, 'curvenote-testing')).toThrow(
      'Extensions a and b both declare a default form template',
    );
  });

  it('accepts a default next to an operating extension declaring its own', () => {
    expect(() => getSiteFormTemplate(config, [sites, bridge], 'curvenote-testing')).not.toThrow();
  });

  it('refuses a default the extension does not register', () => {
    const extensions = [
      extension({
        id: 'a',
        getFormTemplates: () => ({ templates: [article], defaultTemplate: 'preprint' }),
      }),
    ];

    expect(() => getSiteFormTemplate(config, extensions, 'curvenote-testing')).toThrow(
      'Extension a declares preprint as its default form template but does not register it',
    );
  });
});
