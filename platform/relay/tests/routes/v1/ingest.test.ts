// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import echoPlugin from '@curvenote/check-relay-plugin-echo';
import { app } from '../../../app/app.js';
import { registry } from '../../../app/plugins/registry.js';
import { relayConfig } from '../../../app/relay-config.js';
import { makeTestPlugin } from '../../../app/test-plugin.js';

describe('POST /api/v1/ingest', () => {
  beforeEach(() => {
    registry.clear();
    registry.register(echoPlugin);
  });

  it('returns 401 for echo service instances via signature failure path', async () => {
    const res = await app.request('/api/v1/ingest/echo-fixture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        externalId: 'echo-1',
        notifyUrl: 'http://169.254.169.254/latest/meta-data/',
        step: 'complete',
      }),
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Invalid webhook signature');
  });

  it('does not forward when plugin-recovered notifyUrl is outside allowlist', async () => {
    registry.clear();
    registry.register(
      makeTestPlugin('checker', {
        parseWebhook: async () => ({
          status: 'completed',
          externalId: 'ext-1',
          notifyUrl: 'https://evil.example.test/hooks/checks',
          clientId: 'client-1',
          result: {},
        }),
      }),
    );

    const res = await app.request('/api/v1/ingest/checker', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'done' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ received: true, forwarded: false });
  });
});

describe('POST /api/v1/ingest with no notifyUrlAllowlist', () => {
  let savedAllowlist: string[] | undefined;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    savedAllowlist = relayConfig().notifyUrlAllowlist;
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    registry.clear();
    registry.register(
      makeTestPlugin('checker', {
        parseWebhook: async () => ({
          status: 'completed',
          externalId: 'ext-1',
          // On the test allow-list, so only the missing allow-list can refuse it.
          notifyUrl: 'https://client.example.test/hooks/checks/run-1',
          clientId: 'client-1',
          result: {},
        }),
      }),
    );
  });

  afterEach(() => {
    relayConfig().notifyUrlAllowlist = savedAllowlist;
    fetchSpy.mockRestore();
  });

  async function ingest() {
    return app.request('/api/v1/ingest/checker', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'done' }),
    });
  }

  it('with the allow-list unset, a recovered notifyUrl is not forwarded', async () => {
    relayConfig().notifyUrlAllowlist = undefined;
    const res = await ingest();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, forwarded: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('with an empty allow-list, a recovered notifyUrl is not forwarded', async () => {
    relayConfig().notifyUrlAllowlist = [];
    const res = await ingest();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, forwarded: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('with the allow-list set, a listed notifyUrl is forwarded', async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));
    const res = await ingest();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toBe(
      'https://client.example.test/hooks/checks/run-1',
    );
  });
});

describe('POST /api/v1/ingest does not follow redirects from the notify URL', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    registry.clear();
    registry.register(
      makeTestPlugin('checker', {
        parseWebhook: async () => ({
          status: 'completed',
          externalId: 'ext-1',
          notifyUrl: 'https://client.example.test/hooks/checks/run-1',
          clientId: 'client-1',
          result: {},
        }),
      }),
    );
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it('0.6-6: forwards with redirect "manual"', async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));
    const res = await app.request('/api/v1/ingest/checker', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'done' }),
    });
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect((fetchSpy.mock.calls[0][1] as RequestInit).redirect).toBe('manual');
  });

  it('a 3xx from the notify URL is a failed forward, logged, and not followed', async () => {
    fetchSpy.mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      }),
    );
    const res = await app.request('/api/v1/ingest/checker', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'done' }),
    });
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const logged = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(logged).toContain('Notify forwarding failed for ext-1: 302');
    expect(logged).toContain('redirect not followed');
    expect(logged).not.toContain('169.254.169.254');
  });
});

describe('POST /api/v1/ingest signs the notifies it forwards', () => {
  let savedSecret: string | undefined;
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  const SECRET = 'relay-notify-secret-for-the-ingest-test';

  beforeEach(() => {
    savedSecret = relayConfig().notifySigningSecret;
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    registry.clear();
    registry.register(
      makeTestPlugin('checker', {
        parseWebhook: async () => ({
          status: 'completed',
          externalId: 'ext-1',
          notifyUrl: 'https://client.example.test/hooks/checks/run-1/capability-value',
          clientId: 'run-1',
          result: {},
        }),
      }),
    );
  });

  afterEach(() => {
    relayConfig().notifySigningSecret = savedSecret;
    fetchSpy.mockRestore();
    vi.restoreAllMocks();
  });

  async function ingest() {
    return app.request('/api/v1/ingest/checker', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'done' }),
    });
  }

  function sent() {
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const init = fetchSpy.mock.calls[0][1] as RequestInit;
    return { headers: new Headers(init.headers), body: init.body as string };
  }

  it('signs when a secret is set', async () => {
    relayConfig().notifySigningSecret = SECRET;
    fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));
    const res = await ingest();
    expect(res.status).toBe(200);
    const { headers } = sent();
    expect(headers.get('content-type')).toBe('application/json');
    expect(headers.get('webhook-id')).toMatch(/^msg_/);
    expect(headers.get('webhook-timestamp')).toMatch(/^\d+$/);
    expect(headers.get('webhook-signature')).toMatch(/^v1,[A-Za-z0-9+/]+=*$/);
  });

  // whsec_ alone (or a key shorter than 32 bytes) is no key, so the relay sends the notify
  // unsigned and the SCMS reads no_secret
  it.each(['whsec_', 'whsec_!!!!', 'short-relay-secret'])(
    'a secret whose key is shorter than 32 bytes (%s) signs nothing',
    async (secret) => {
      relayConfig().notifySigningSecret = secret;
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));
      await ingest();
      const { headers } = sent();
      expect([...headers.keys()]).toEqual(['content-type']);
    },
  );

  // The webhook-id the signature covers names the run (the check's client id), so a signed
  // notify for one run is refused at another run's URL
  it('the webhook-id names the run the notify is for', async () => {
    relayConfig().notifySigningSecret = SECRET;
    fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));
    await ingest();
    const { headers } = sent();
    expect(headers.get('webhook-id')).toMatch(/^msg_[A-Za-z0-9_-]+\.run-1$/);
  });

  it('sends no signature headers when unset', async () => {
    relayConfig().notifySigningSecret = undefined;
    fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));
    await ingest();
    const { headers } = sent();
    expect([...headers.keys()]).toEqual(['content-type']);
  });

  it('the signature covers the exact body sent', async () => {
    relayConfig().notifySigningSecret = SECRET;
    fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));
    await ingest();
    const { headers, body } = sent();
    expect(typeof body).toBe('string');
    expect(JSON.parse(body)).toMatchObject({ event: 'UPLOAD_COMPLETE', client_id: 'run-1' });
    const expected = createHmac('sha256', Buffer.from(SECRET, 'utf8'))
      .update(`${headers.get('webhook-id')}.${headers.get('webhook-timestamp')}.${body}`)
      .digest('base64');
    expect(headers.get('webhook-signature')).toBe(`v1,${expected}`);
  });

  it('logs neither the signature nor the notify URL when a forward fails', async () => {
    relayConfig().notifySigningSecret = SECRET;
    const spies = (['log', 'info', 'warn', 'error'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    fetchSpy.mockResolvedValue(new Response(null, { status: 401 }));
    await ingest();
    const { headers } = sent();
    const logged = spies
      .flatMap((s) => s.mock.calls.map((args) => args.map(String).join(' ')))
      .join('\n');
    expect(logged).toContain('Notify forwarding failed for ext-1: 401');
    expect(logged).not.toContain(headers.get('webhook-signature')!.slice(3));
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain('capability-value');
  });
});
