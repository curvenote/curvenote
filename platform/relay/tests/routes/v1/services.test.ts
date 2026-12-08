import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { ServicePlugin } from '@curvenote/check-plugin-types';
import { app } from '../../../app/app.js';
import { registry } from '../../../app/plugins/registry.js';
import { relayConfig } from '../../../app/relay-config.js';
import { makeTestPlugin } from '../../../app/test-plugin.js';

describe('GET /api/v1/services', () => {
  beforeEach(() => {
    registry.clear();
  });

  it('returns empty array when no plugins registered', async () => {
    const res = await app.request('/api/v1/services', {
      headers: { Authorization: 'Bearer test-api-key' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns all registered service manifests', async () => {
    registry.register(makeTestPlugin('alpha'));
    registry.register(makeTestPlugin('beta'));
    const res = await app.request('/api/v1/services', {
      headers: { Authorization: 'Bearer test-api-key' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(2);
    expect(body[0].name).toBe('alpha');
    expect(body[1].name).toBe('beta');
  });

  it('list items expose manifest fields only', async () => {
    registry.register(makeTestPlugin('checker'));
    const res = await app.request('/api/v1/services', {
      headers: { Authorization: 'Bearer test-api-key' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body[0].name).toBe('checker');
    expect(body[0].title).toBe('checker Service');
    expect(body[0].actions).toBeUndefined();
  });
});

describe('GET /api/v1/services/:serviceName', () => {
  beforeEach(() => {
    registry.clear();
  });

  it('returns service detail from manifest', async () => {
    registry.register(makeTestPlugin('plagiarism-checker'));
    const res = await app.request('/api/v1/services/plagiarism-checker', {
      headers: { Authorization: 'Bearer test-api-key' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.name).toBe('plagiarism-checker');
    expect(body.title).toBe('plagiarism-checker Service');
    expect(body.metadata).toEqual({});
    expect(body.actions).toBeUndefined();
  });

  it('returns 404 for unknown service', async () => {
    const res = await app.request('/api/v1/services/nonexistent', {
      headers: { Authorization: 'Bearer test-api-key' },
    });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toContain('nonexistent');
  });
});

describe('POST /api/v1/services/:serviceName/instances/:instanceId/configure', () => {
  beforeEach(() => {
    registry.clear();
  });

  it('returns plugin configure result', async () => {
    registry.register(
      makeTestPlugin('detailer', {
        configure: async (credentials: Record<string, unknown>) => ({
          status: 'completed' as const,
          result: { echo: true, hasKey: typeof credentials.apiKey === 'string' },
        }),
      }),
    );
    const res = await app.request('/api/v1/services/detailer/instances/detailer/configure', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-api-key',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('completed');
    expect(body.result).toEqual({ echo: true, hasKey: true });
  });
});

describe('POST /api/v1/services/:serviceName/instances/:instanceId/upload', () => {
  beforeEach(() => {
    registry.clear();
  });

  it('rejects notify_url outside configured allowlist', async () => {
    registry.register(makeTestPlugin('checker'));
    const res = await app.request('/api/v1/services/checker/instances/checker/upload', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-api-key',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: 'client-1',
        notify_url: 'https://evil.example.test/hooks/checks',
        files: [{ url: 'https://files.example.test/manuscript.pdf', filename: 'manuscript.pdf' }],
      }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.message).toContain('allowlist');
  });

  it('accepts notify_url under an allowed base URL path prefix', async () => {
    registry.register(makeTestPlugin('checker'));
    const res = await app.request('/api/v1/services/checker/instances/checker/upload', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-api-key',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: 'client-2',
        notify_url: 'https://client.example.test/hooks/checks/tenant-a',
        files: [{ url: 'https://files.example.test/manuscript.pdf', filename: 'manuscript.pdf' }],
      }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.status).toBe('submitted');
    expect(body.result.externalId).toBe('ext-client-2');
  });
});

const pollingPlugin = (overrides: Partial<ServicePlugin> = {}) => {
  const base = makeTestPlugin('checker');
  return makeTestPlugin('checker', {
    manifest: { ...base.manifest, metadata: { delivery: 'polling' } },
    ...overrides,
  });
};

describe('POST …/upload without notify_url', () => {
  const upload = (body: Record<string, unknown>) =>
    app.request('/api/v1/services/checker/instances/checker/upload', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-api-key',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: 'client-1',
        files: [{ url: 'https://files.example.test/manuscript.pdf', filename: 'manuscript.pdf' }],
        ...body,
      }),
    });

  beforeEach(() => {
    registry.clear();
  });

  it('is still refused (400, the old message) for a webhook plugin', async () => {
    let uploaded = false;
    registry.register(
      makeTestPlugin('checker', {
        upload: async () => {
          uploaded = true;
          return { status: 'submitted', result: { externalId: 'x' } };
        },
      }),
    );
    const res = await upload({});
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe(
      'Missing required fields: client_id, files, notify_url',
    );
    expect(uploaded).toBe(false);
  });

  it('is accepted for a polling-only plugin, which gets no notifyUrl', async () => {
    let payload: Record<string, unknown> | undefined;
    registry.register(
      pollingPlugin({
        upload: async (_credentials, p) => {
          payload = { ...p };
          return { status: 'submitted', result: { externalId: 'ext-1' } };
        },
      }),
    );
    const res = await upload({});
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      status: 'submitted',
      result: { externalId: 'ext-1' },
    });
    expect(payload).toBeDefined();
    expect('notifyUrl' in payload!).toBe(false);
    expect(payload!.clientId).toBe('client-1');
  });

  it('does not need an allowlist for a polling-only plugin', async () => {
    registry.register(pollingPlugin());
    const saved = relayConfig().notifyUrlAllowlist;
    relayConfig().notifyUrlAllowlist = undefined;
    try {
      const res = await upload({});
      expect(res.status).toBe(201);
    } finally {
      relayConfig().notifyUrlAllowlist = saved;
    }
  });

  it('still requires client_id and files', async () => {
    registry.register(pollingPlugin());
    const res = await upload({ client_id: undefined });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('Missing required fields: client_id, files');
  });

  it('refuses a notify_url that is not a string', async () => {
    registry.register(pollingPlugin());
    const res = await upload({ notify_url: 5 });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('client_id and notify_url must be strings');
  });

  it('still vets a notify_url that is present', async () => {
    registry.register(pollingPlugin());
    const res = await upload({ notify_url: 'https://evil.example.test/hooks/checks' });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain('allowlist');
  });
});

describe('POST …/upload with a fileUrlAllowlist', () => {
  const upload = (urls: string[]) =>
    app.request('/api/v1/services/checker/instances/checker/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-api-key', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: 'client-1',
        notify_url: 'https://client.example.test/hooks/checks/run-1',
        files: urls.map((url) => ({ url, filename: 'm.txt' })),
      }),
    });
  let saved: string[] | undefined;
  let uploaded: Record<string, unknown> | undefined;

  beforeEach(() => {
    registry.clear();
    uploaded = undefined;
    registry.register(
      makeTestPlugin('checker', {
        upload: async (credentials) => {
          uploaded = credentials;
          return { status: 'submitted', result: { externalId: 'x' } };
        },
      }),
    );
    saved = relayConfig().fileUrlAllowlist;
    relayConfig().fileUrlAllowlist = ['https://files.example.test/texts'];
  });
  afterEach(() => {
    relayConfig().fileUrlAllowlist = saved;
  });

  it('passes the allowlist to the plugin with the credentials when every file matches', async () => {
    const res = await upload(['https://files.example.test/texts/a.txt?token=1']);
    expect(res.status).toBe(201);
    expect(uploaded?.fileUrlAllowlist).toEqual(['https://files.example.test/texts']);
  });

  it.each([
    'https://files.example.test/other/a.txt',
    'https://files.example.test/textsX/a.txt',
    'http://files.example.test/texts/a.txt',
    'https://files.example.test:8443/texts/a.txt',
    'https://evil.example.test/texts/a.txt',
    'http://127.0.0.1:9/texts/a.txt',
  ])('refuses %s (400) before calling the plugin', async (url) => {
    const res = await upload([url]);
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe('files[].url is not in the configured allowlist');
    expect(uploaded).toBeUndefined();
  });

  it('refuses when any one of several files is outside it', async () => {
    const res = await upload([
      'https://files.example.test/texts/a.txt',
      'https://evil.example.test/b.txt',
    ]);
    expect(res.status).toBe(400);
    expect(uploaded).toBeUndefined();
  });

  it('does not vet or pass anything when it is not configured', async () => {
    relayConfig().fileUrlAllowlist = undefined;
    const res = await upload(['https://anywhere.example.test/a.txt']);
    expect(res.status).toBe(201);
    expect(uploaded && 'fileUrlAllowlist' in uploaded).toBe(false);
  });
});

describe('an instance without a signingSecret', () => {
  beforeEach(() => {
    registry.clear();
    registry.register(pollingPlugin());
  });

  it('refuses configure (400) before calling the plugin', async () => {
    const res = await app.request('/api/v1/services/checker/instances/polling-fixture/configure', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-api-key',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toBe(
      'signingSecret is not configured for instance "polling-fixture"',
    );
  });

  it('refuses ingest (404) without calling the plugin', async () => {
    let verified = false;
    registry.clear();
    registry.register(
      makeTestPlugin('checker', {
        verifyWebhook: async () => {
          verified = true;
        },
      }),
    );
    const res = await app.request('/api/v1/ingest/polling-fixture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toContain('not enabled');
    expect(verified).toBe(false);
  });

  it('still takes uploads', async () => {
    const res = await app.request('/api/v1/services/checker/instances/polling-fixture/upload', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-api-key',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: 'client-1',
        files: [{ url: 'https://files.example.test/manuscript.pdf', filename: 'manuscript.pdf' }],
      }),
    });
    expect(res.status).toBe(201);
  });
});

describe('POST …/upload with no notifyUrlAllowlist', () => {
  beforeEach(() => {
    registry.clear();
  });

  for (const [label, value] of [
    ['unset', undefined],
    ['empty', []],
  ] as const) {
    it(`refuses (400) a notify_url when the allow-list is ${label}, before calling the plugin`, async () => {
      let uploaded = false;
      registry.register(
        makeTestPlugin('checker', {
          upload: async () => {
            uploaded = true;
            return { status: 'submitted', result: { externalId: 'x' } };
          },
        }),
      );
      const saved = relayConfig().notifyUrlAllowlist;
      relayConfig().notifyUrlAllowlist = value === undefined ? undefined : [...value];
      try {
        const res = await app.request('/api/v1/services/checker/instances/checker/upload', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer test-api-key',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            client_id: 'client-1',
            notify_url: 'https://client.example.test/hooks/checks/run-1',
            files: [
              { url: 'https://files.example.test/manuscript.pdf', filename: 'manuscript.pdf' },
            ],
          }),
        });
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.message).toBe('notify_url allowlist is not configured');
        expect(uploaded).toBe(false);
      } finally {
        relayConfig().notifyUrlAllowlist = saved;
      }
    });
  }
});

describe('POST /api/v1/services/:serviceName/instances/:instanceId/check/:externalId/trigger-stage', () => {
  beforeEach(() => {
    registry.clear();
  });

  it('returns 400 when phase is missing', async () => {
    registry.register(makeTestPlugin('stager'));
    const res = await app.request(
      '/api/v1/services/stager/instances/stager/check/ext-1/trigger-stage',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-api-key',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      },
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.message).toContain('phase');
  });

  it('invokes triggerProcessingStage with phase in body', async () => {
    registry.register(
      makeTestPlugin('stager', {
        triggerProcessingStage: async (_c, externalId, body) => ({
          status: 'processing' as const,
          message: 'kicked',
          result: { externalId, phase: body.phase },
        }),
      }),
    );
    const res = await app.request(
      '/api/v1/services/stager/instances/stager/check/ext-42/trigger-stage',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-api-key',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ phase: 'similarity' }),
      },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('processing');
    expect(body.result).toEqual({
      externalId: 'ext-42',
      phase: 'similarity',
    });
  });
});
