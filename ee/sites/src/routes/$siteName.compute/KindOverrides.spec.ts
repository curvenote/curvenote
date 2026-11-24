// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { ComputeHubDTO } from '@curvenote/scms-core';
import { HUB_INHERIT, HUB_KEEP, kindFormFrom } from './formState.js';
import { hasOverrides, overrideSummary } from './KindOverrides.js';

const hub: ComputeHubDTO = {
  id: 'hub-1',
  kind: 'BINDERHUB',
  url: 'https://mybinder.org/',
  title: 'mybinder.org',
  description: null,
  icon: null,
  client_proxy_url: null,
  git_puller_target_path: null,
};

describe('hasOverrides', () => {
  it('is false for a kind that changes nothing', () => {
    expect(hasOverrides({ name: 'Article', title: null, overrides: {}, hub: HUB_INHERIT })).toBe(
      false,
    );
  });

  it('counts a setting or a hub of its own', () => {
    expect(
      hasOverrides({
        name: 'Article',
        title: null,
        overrides: { figureCompute: false },
        hub: HUB_INHERIT,
      }),
    ).toBe(true);
    expect(hasOverrides({ name: 'Article', title: null, overrides: {}, hub: 'hub-1' })).toBe(true);
  });
});

describe('overrideSummary', () => {
  it('lists what the kind changes, its hub last', () => {
    const form = kindFormFrom({ enable: false, figureCompute: true }, 'hub-1');
    expect(overrideSummary(form, [hub])).toEqual([
      'Compute off',
      'Run figures: on',
      'Runs on mybinder.org',
    ]);
  });

  it('names a server no one registered', () => {
    const form = kindFormFrom({}, HUB_KEEP);
    expect(
      overrideSummary(form, [], { kind: 'BINDERHUB', url: 'https://binder.example.org/' }),
    ).toEqual(['Runs on https://binder.example.org/']);
  });
});
