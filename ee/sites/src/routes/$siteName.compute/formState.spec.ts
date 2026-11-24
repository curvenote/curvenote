// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { kindFormFrom, kindOverridesFrom, siteFormFrom, siteSettingsFrom } from './formState.js';

describe('site form', () => {
  test('round-trips the settings, leaving the server to the hub', () => {
    const settings = {
      binderUrlOverride: 'https://binder.example.com/',
      mecaBundle: true,
      launchBinder: true,
      notebookCompute: true,
      figureCompute: true,
    };
    const form = siteFormFrom(settings, 'hub-1');
    expect(form).toMatchObject({ on: true, hub: 'hub-1' });
    expect(siteSettingsFrom(form, settings)).toEqual({
      enable: undefined,
      mecaBundle: true,
      launchBinder: true,
      notebookCompute: true,
      figureCompute: true,
      openInServerRoot: false,
    });
  });

  test('writes enable only when compute changes', () => {
    const off = siteFormFrom({}, 'none');
    expect(siteSettingsFrom(off, {}).enable).toBeUndefined();
    expect(siteSettingsFrom({ ...off, on: true }, {}).enable).toBe(true);
    const on = { launchBinder: true };
    expect(siteSettingsFrom({ ...siteFormFrom(on, 'none'), on: false }, on).enable).toBe(false);
  });
});

describe('kind form', () => {
  test('keeps only what differs from the site, leaving the server to the hub', () => {
    const form = kindFormFrom(
      { mecaBundle: false, binderUrlOverride: 'https://other.example.com/' },
      'hub-2',
    );
    expect(form.hub).toBe('hub-2');
    expect(form.flags.mecaBundle).toBe('off');
    expect(form.flags.launchBinder).toBe('inherit');
    expect(kindOverridesFrom(form)).toEqual({ mecaBundle: false });
  });
});
