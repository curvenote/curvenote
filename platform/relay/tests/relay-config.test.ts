import { describe, it, expect } from 'vitest';
import { getInstanceConfig, instanceCredentials } from '../app/relay-config.js';

describe('instanceCredentials', () => {
  it('passes the provider key, URL and integration, and no model when none is set', () => {
    const credentials = instanceCredentials(getInstanceConfig('checker'));
    expect(credentials).toEqual({
      apiKey: 'test-checker-key',
      apiUrl: 'https://checker.example.test',
      integrationName: 'checks-relay-test',
      integrationVersion: '1.0.0',
    });
  });

  it('passes a configured model', () => {
    const credentials = instanceCredentials({
      ...getInstanceConfig('checker'),
      model: 'example-model',
    });
    expect(credentials.model).toBe('example-model');
  });

  it('loads an instance with no signingSecret (schema allows it)', () => {
    expect(getInstanceConfig('polling-fixture').signingSecret).toBeUndefined();
  });
});
