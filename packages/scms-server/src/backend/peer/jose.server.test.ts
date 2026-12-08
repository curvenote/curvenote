// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, test, vi } from 'vitest';
import { exportJWK, generateKeyPair, importJWK, SignJWT } from 'jose';
import { PEER_TOKEN_TYPE, type PeerClaims, type PeerRow } from '@curvenote/scms-peer';
import { createJoseSigner, createJoseVerifier } from './jose.server.js';
import { publicPeerJwks, type PrivateEd25519Jwk, type SigningKeys } from './keys.server.js';

const SENDER = 'https://sender.example';
const SENDER_JWKS = `${SENDER}/.well-known/jwks.json`;
const senderPeer: PeerRow = {
  integration: 'submission-sender',
  origin: SENDER,
  status: 'ACTIVE',
};

type Page = (init: RequestInit) => Promise<Response>;
type FetchCall = { url: string; init: RequestInit };

async function privateKey(kid: string): Promise<PrivateEd25519Jwk> {
  const pair = await generateKeyPair('EdDSA', { extractable: true });
  const jwk = await exportJWK(pair.privateKey);
  return { ...jwk, kid } as PrivateEd25519Jwk;
}

function claims(overrides: Partial<PeerClaims> = {}): PeerClaims {
  return {
    iss: SENDER,
    aud: 'https://receiver.example',
    exp: 2000000000,
    jti: 'jti-1',
    body_sha256: 'abc',
    htm: 'POST',
    htu: 'https://receiver.example/v1/peer/submission-receiver/submissions',
    ...overrides,
  };
}

function jsonPage(body: unknown): Page {
  return async () => new Response(JSON.stringify(body), { status: 200 });
}

function fakeNetwork(pages: Record<string, Page>) {
  const calls: FetchCall[] = [];
  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const page = pages[url];
    if (!page) {
      return new Response('not found', { status: 404 });
    }
    return page(init);
  }) as typeof fetch;
  return { fetch: fetchImpl, calls, pages };
}

async function senderKeys(kids: string[]): Promise<SigningKeys> {
  const keys: PrivateEd25519Jwk[] = [];
  for (const kid of kids) {
    const key = await privateKey(kid);
    keys.push(key);
  }
  return { current: kids[kids.length - 1], keys };
}

async function signedWith(key: PrivateEd25519Jwk, typ: string): Promise<string> {
  const cryptoKey = await importJWK(key, 'EdDSA');
  return new SignJWT(claims())
    .setProtectedHeader({ alg: 'EdDSA', typ, kid: key.kid })
    .sign(cryptoKey);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('createJoseVerifier', () => {
  test('a note signed by the sender verifies at the receiver', async () => {
    const keys = await senderKeys(['s-1']);
    const network = fakeNetwork({ [SENDER_JWKS]: jsonPage(publicPeerJwks(keys)) });
    const verifier = createJoseVerifier({ fetch: network.fetch });
    const token = await createJoseSigner(keys).sign(claims());

    const first = await verifier.verify(token, senderPeer);
    const second = await verifier.verify(token, senderPeer);

    expect(first).toEqual(claims());
    expect(second).toEqual(claims());
    expect(network.calls.map((call) => call.url)).toEqual([SENDER_JWKS]);
  });

  test("an expired note still verifies here; expiry is the check's job", async () => {
    const keys = await senderKeys(['s-1']);
    const network = fakeNetwork({ [SENDER_JWKS]: jsonPage(publicPeerJwks(keys)) });
    const expired = claims({ exp: 1000 });
    const token = await createJoseSigner(keys).sign(expired);

    const verifier = createJoseVerifier({ fetch: network.fetch });
    const verified = await verifier.verify(token, senderPeer);

    expect(verified).toEqual(expired);
  });

  test('a note with another typ is refused', async () => {
    const keys = await senderKeys(['s-1']);
    const network = fakeNetwork({ [SENDER_JWKS]: jsonPage(publicPeerJwks(keys)) });
    const token = await signedWith(keys.keys[0], 'scms-job+jwt');

    const verifier = createJoseVerifier({ fetch: network.fetch });
    const verified = await verifier.verify(token, senderPeer);

    expect(verified).toBeNull();
  });

  test('a note signed by another key under a published kid is refused', async () => {
    const keys = await senderKeys(['s-1']);
    const network = fakeNetwork({ [SENDER_JWKS]: jsonPage(publicPeerJwks(keys)) });
    const impostor = await privateKey('s-1');
    const token = await signedWith(impostor, PEER_TOKEN_TYPE);

    const verifier = createJoseVerifier({ fetch: network.fetch });
    const verified = await verifier.verify(token, senderPeer);

    expect(verified).toBeNull();
  });

  test('an HS256 note is refused', async () => {
    const keys = await senderKeys(['s-1']);
    const network = fakeNetwork({ [SENDER_JWKS]: jsonPage(publicPeerJwks(keys)) });
    const token = await new SignJWT(claims())
      .setProtectedHeader({ alg: 'HS256', typ: PEER_TOKEN_TYPE, kid: 's-1' })
      .sign(new TextEncoder().encode('a shared secret of at least 32 bytes!!'));

    const verifier = createJoseVerifier({ fetch: network.fetch });
    const verified = await verifier.verify(token, senderPeer);

    expect(verified).toBeNull();
    expect(network.calls).toEqual([]);
  });

  test("keys are fetched only from the peer row's origin", async () => {
    const keys = await senderKeys(['s-1']);
    const network = fakeNetwork({
      [SENDER_JWKS]: jsonPage(publicPeerJwks(keys)),
      'https://evil.example/.well-known/jwks.json': jsonPage(publicPeerJwks(keys)),
    });
    const token = await createJoseSigner(keys).sign(claims({ iss: 'https://evil.example' }));

    const verifier = createJoseVerifier({ fetch: network.fetch });
    const verified = await verifier.verify(token, senderPeer);

    expect(verified).toBeNull();
    expect(network.calls.map((call) => call.url)).toEqual([SENDER_JWKS]);
  });

  test('an unknown kid triggers one refetch, then the rotated key verifies', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T10:00:00Z'));
    const keys = await senderKeys(['s-1', 's-2']);
    const before: SigningKeys = { current: 's-1', keys: [keys.keys[0]] };
    const network = fakeNetwork({ [SENDER_JWKS]: jsonPage(publicPeerJwks(before)) });
    const verifier = createJoseVerifier({ fetch: network.fetch });
    const oldToken = await createJoseSigner(before).sign(claims());
    await verifier.verify(oldToken, senderPeer);

    network.pages[SENDER_JWKS] = jsonPage(publicPeerJwks(keys));
    const rotatedToken = await createJoseSigner(keys).sign(claims());
    vi.setSystemTime(new Date('2026-11-17T10:00:30Z'));
    const duringCooldown = await verifier.verify(rotatedToken, senderPeer);
    vi.setSystemTime(new Date('2026-11-17T10:01:01Z'));
    const verified = await verifier.verify(rotatedToken, senderPeer);

    expect(duringCooldown).toBeNull();
    expect(verified).toEqual(claims());
    expect(network.calls.map((call) => call.url)).toEqual([SENDER_JWKS, SENDER_JWKS]);
  });

  test('a key page that redirects gives null and is never followed', async () => {
    const keys = await senderKeys(['s-1']);
    const network = fakeNetwork({
      [SENDER_JWKS]: async (init) => {
        if (init.redirect === 'error') {
          throw new TypeError('fetch failed: redirect mode is set to error');
        }
        return new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example/.well-known/jwks.json' },
        });
      },
    });
    const token = await createJoseSigner(keys).sign(claims());

    const verifier = createJoseVerifier({ fetch: network.fetch });
    const verified = await verifier.verify(token, senderPeer);

    expect(verified).toBeNull();
    expect(network.calls.map((call) => call.url)).toEqual([SENDER_JWKS]);
    expect(network.calls[0].init.redirect).toBe('error');
  });

  test('a key page that fails gives null', async () => {
    const keys = await senderKeys(['s-1']);
    const token = await createJoseSigner(keys).sign(claims());
    const serverError = fakeNetwork({
      [SENDER_JWKS]: async () => new Response('down', { status: 500 }),
    });
    const networkError = fakeNetwork({
      [SENDER_JWKS]: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const notJson = fakeNetwork({
      [SENDER_JWKS]: async () => new Response('<html>', { status: 200 }),
    });

    for (const network of [serverError, networkError, notJson]) {
      const verifier = createJoseVerifier({ fetch: network.fetch });
      const verified = await verifier.verify(token, senderPeer);
      expect(verified).toBeNull();
    }
  });

  test('a key page that times out gives null', async () => {
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation(() =>
        AbortSignal.abort(new DOMException('The operation timed out.', 'TimeoutError')),
      );
    const keys = await senderKeys(['s-1']);
    const network = fakeNetwork({
      [SENDER_JWKS]: (init) =>
        new Promise<Response>((_, reject) => {
          const signal = init.signal as AbortSignal;
          if (signal.aborted) {
            reject(signal.reason);
            return;
          }
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
    });
    const token = await createJoseSigner(keys).sign(claims());

    const verifier = createJoseVerifier({ fetch: network.fetch });
    const verified = await verifier.verify(token, senderPeer);

    expect(verified).toBeNull();
    expect(timeout).toHaveBeenCalledWith(5000);
  });

  test('a peer origin that is not a URL gives null', async () => {
    const keys = await senderKeys(['s-1']);
    const network = fakeNetwork({});
    const token = await createJoseSigner(keys).sign(claims());

    const verified = await createJoseVerifier({ fetch: network.fetch }).verify(token, {
      ...senderPeer,
      origin: 'not a url',
    });

    expect(verified).toBeNull();
  });
});

describe('readClaims', () => {
  test('reads the claims of a note without checking its signature', async () => {
    const keys = await senderKeys(['s-1']);
    const token = await createJoseSigner(keys).sign(claims({ idempotency_key: 'key-1' }));

    expect(createJoseVerifier().readClaims(token)).toEqual(claims({ idempotency_key: 'key-1' }));
  });

  test('a token that is not a peer note reads as null', async () => {
    const keys = await senderKeys(['s-1']);
    const missingJti = await createJoseSigner(keys).sign({
      ...claims(),
      jti: undefined,
    } as unknown as PeerClaims);
    const stringExp = await createJoseSigner(keys).sign({
      ...claims(),
      exp: 'soon',
    } as unknown as PeerClaims);
    const verifier = createJoseVerifier();

    expect(verifier.readClaims('not a token')).toBeNull();
    expect(verifier.readClaims(missingJti)).toBeNull();
    expect(verifier.readClaims(stringExp)).toBeNull();
  });
});

describe('createJoseSigner', () => {
  test('signs with the current key and the peer note header', async () => {
    const keys = await senderKeys(['s-1', 's-2']);
    const token = await createJoseSigner(keys).sign(claims());
    const header = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());

    expect(header).toEqual({ alg: 'EdDSA', typ: PEER_TOKEN_TYPE, kid: 's-2' });
  });
});
