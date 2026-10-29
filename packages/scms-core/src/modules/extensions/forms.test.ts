// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { FormTemplate } from '../../forms/schema.js';
import { getDefaultFormTemplate, getFormTemplate } from './forms.js';
import type { ClientExtension } from './types.js';

function extension(partial: Partial<ClientExtension>): ClientExtension {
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

const config = appConfigWith({ a: {}, b: {}, ext: {}, 'no-forms': {} });
const article = template('article');
const preprint = template('preprint');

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

describe('getDefaultFormTemplate', () => {
  it('returns the template an extension declares as its default', () => {
    const extensions = [
      extension({ id: 'a', getFormTemplates: () => ({ templates: [preprint] }) }),
      extension({
        id: 'b',
        getFormTemplates: () => ({ templates: [preprint, article], defaultTemplate: 'article' }),
      }),
    ];

    expect(getDefaultFormTemplate(config, extensions)).toBe(article);
  });

  it('returns nothing when no extension declares a default', () => {
    const extensions = [
      extension({ getFormTemplates: () => ({ templates: [article] }) }),
      extension({ id: 'no-forms' }),
    ];

    expect(getDefaultFormTemplate(config, extensions)).toBeUndefined();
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
      getDefaultFormTemplate(appConfigWith({ a: { enabled: false } }), extensions),
    ).toBeUndefined();
  });

  it('refuses two extensions declaring a default', () => {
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

    expect(() => getDefaultFormTemplate(config, extensions)).toThrow(
      'Extensions a and b both declare a default form template',
    );
  });

  it('refuses a default the extension does not register', () => {
    const extensions = [
      extension({
        id: 'a',
        getFormTemplates: () => ({ templates: [article], defaultTemplate: 'preprint' }),
      }),
    ];

    expect(() => getDefaultFormTemplate(config, extensions)).toThrow(
      'Extension a declares preprint as its default form template but does not register it',
    );
  });
});
