// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';
import { checkComputeHub, isPrivateAddress } from './health.server.js';

function deps(responses: Record<string, { status?: number; body?: unknown } | Error>) {
  const fetch = vi.fn(async (url: URL | string) => {
    const response = responses[String(url)];
    if (!response) throw new Error(`unexpected fetch ${url}`);
    if (response instanceof Error) throw response;
    return new Response(JSON.stringify(response.body), { status: response.status ?? 200 });
  });
  return {
    fetch: fetch as unknown as typeof globalThis.fetch,
    resolve: vi.fn(async () => [{ address: '203.0.113.10' }]),
    now: vi.fn().mockReturnValueOnce(1000).mockReturnValue(1042),
  };
}

describe('isPrivateAddress', () => {
  test.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
  ])('%s is private', (address) => expect(isPrivateAddress(address)).toBe(true));
  test.each(['::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1'])('%s is private', (address) =>
    expect(isPrivateAddress(address)).toBe(true),
  );
  test.each(['203.0.113.10', '8.8.8.8', '2606:4700::1111'])('%s is public', (address) =>
    expect(isPrivateAddress(address)).toBe(false),
  );
});

describe('checkComputeHub', () => {
  test('reports a healthy BinderHub with its checks and versions', async () => {
    const d = deps({
      'https://binder.example.com/services/binder/health': {
        body: {
          ok: true,
          checks: [
            { service: 'Hub', ok: true },
            { service: 'Build', ok: true },
          ],
        },
      },
      'https://binder.example.com/services/binder/versions': {
        body: { binderhub: '1.0.0', builder: 'repo2docker 2024.07.0' },
      },
    });
    const health = await checkComputeHub(
      { kind: 'BINDERHUB', url: 'https://binder.example.com/services/binder' },
      d,
    );
    expect(health).toMatchObject({
      ok: true,
      latencyMs: 42,
      checks: [
        { service: 'Hub', ok: true },
        { service: 'Build', ok: true },
      ],
      versions: { binderhub: '1.0.0', builder: 'repo2docker 2024.07.0' },
      message: 'BinderHub is up and its checks pass.',
    });
  });

  test('reports a BinderHub whose checks fail', async () => {
    const d = deps({
      'https://binder.example.com/health': {
        status: 503,
        body: { ok: false, checks: [{ service: 'Build', ok: false }] },
      },
      'https://binder.example.com/versions': { status: 404 },
    });
    const health = await checkComputeHub(
      { kind: 'BINDERHUB', url: 'https://binder.example.com' },
      d,
    );
    expect(health).toMatchObject({ ok: false, checks: [{ service: 'Build', ok: false }] });
    expect(health.message).toContain('some of its checks fail');
  });

  test('reports a JupyterHub and its version', async () => {
    const d = deps({ 'https://hub.example.com/hub/api/': { body: { version: '5.2.1' } } });
    const health = await checkComputeHub({ kind: 'JUPYTERHUB', url: 'https://hub.example.com' }, d);
    expect(health).toMatchObject({ ok: true, versions: { jupyterhub: '5.2.1' } });
  });

  test('says when a server is not what its kind expects', async () => {
    const d = deps({ 'https://hub.example.com/hub/api/': { status: 404, body: {} } });
    const health = await checkComputeHub({ kind: 'JUPYTERHUB', url: 'https://hub.example.com' }, d);
    expect(health.ok).toBe(false);
    expect(health.message).toContain('not as a JupyterHub does');
  });

  test('says when a server cannot be reached', async () => {
    const d = deps({ 'https://binder.example.com/health': new TypeError('fetch failed') });
    const health = await checkComputeHub(
      { kind: 'BINDERHUB', url: 'https://binder.example.com' },
      d,
    );
    expect(health).toMatchObject({ ok: false, message: 'Couldn’t connect to the server.' });
  });

  test.each([
    ['http://binder.example.com', 'Only https servers can be checked.'],
    ['https://localhost:8888', 'Servers on a private network can’t be checked.'],
    ['https://10.0.0.5', 'Servers on a private network can’t be checked.'],
    ['not a url', "not a url isn't a valid URL."],
  ])('refuses %s without calling it', async (url, message) => {
    const d = deps({});
    const health = await checkComputeHub({ kind: 'BINDERHUB', url }, d);
    expect(health).toMatchObject({ ok: false, message });
    expect(d.fetch).not.toHaveBeenCalled();
  });

  test('refuses a hostname that resolves to a private address', async () => {
    const d = deps({});
    d.resolve.mockResolvedValue([{ address: '169.254.169.254' }]);
    const health = await checkComputeHub(
      { kind: 'JUPYTERHUB', url: 'https://metadata.example.com' },
      d,
    );
    expect(health.message).toBe('Servers on a private network can’t be checked.');
    expect(d.fetch).not.toHaveBeenCalled();
  });
});
