/**
 * The TLS state of the connections this process already holds to the database.
 *
 * `makeClient` registers every `pg.Pool` it builds here, so a caller (System → Database) can take a
 * connection out of the pool the app itself uses, read its socket and release it again, rather than
 * opening a connection of its own with different settings.
 */
import type { Pool, PoolClient } from 'pg';

/** The name of the shared, app-wide pool; `index.ts` names its default client with it. */
export const DEFAULT_POOL_NAME = 'default';

const g = globalThis as unknown as { __prismaPools?: Map<string, Pool> };

/** Records the pool backing the named Prisma client. Called by `makeClient`. */
export function registerPool(name: string, pool: Pool): void {
  (g.__prismaPools ??= new Map()).set(name, pool);
}

/** The pool backing the named Prisma client, once that client has been built in this process. */
export function getRegisteredPool(name: string = DEFAULT_POOL_NAME): Pool | undefined {
  return g.__prismaPools?.get(name);
}

/** The server certificate the database presented, as the socket reports it. */
export type DatabaseTlsCertificate = {
  subjectCommonName?: string;
  issuerCommonName?: string;
  /** As OpenSSL prints it, e.g. `Apr 26 23:59:59 2031 GMT`. */
  validFrom?: string;
  validTo?: string;
};

export type DatabaseTlsSocket = {
  /** `tls.TLSSocket.encrypted`: TLS was negotiated on this connection. */
  encrypted: boolean;
  /** `tls.TLSSocket.authorized`: the server certificate was verified against the CA pg was given. */
  verified: boolean;
  /**
   * `tls.TLSSocket.authorizationError` as a code and nothing else, e.g.
   * `SELF_SIGNED_CERT_IN_CHAIN`: see {@link describeAuthorizationError}.
   */
  authorizationError?: string;
  protocol?: string;
  cipher?: string;
  certificate?: DatabaseTlsCertificate;
};

export type DatabaseTlsCheck =
  { ok: true; socket: DatabaseTlsSocket } | { ok: false; error: string };

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | undefined {
  return typeof value === 'object' && value !== null ? (value as UnknownRecord) : undefined;
}

function asText(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Calls a zero-argument method of `target` if it has one; any throw is the caller's to handle. */
function callMethod(target: UnknownRecord, name: string): unknown {
  const method = target[name];
  if (typeof method !== 'function') return undefined;
  return (method as () => unknown).call(target);
}

/** An OpenSSL or Node error code, as opposed to a sentence. */
const CODE = /^[A-Z0-9_]+$/;

/** What a failure is called when it carries no code; a message would name the host. */
const UNKNOWN_AUTHORIZATION_ERROR = 'UNKNOWN';

/**
 * The code of a verification failure, never its message: Node spells a hostname mismatch out as
 * `Hostname/IP does not match certificate's altnames: Host: db.example.com...`, and the caller
 * shows this to a person.
 */
function describeAuthorizationError(value: unknown): string | undefined {
  if (value instanceof Error) {
    const code = asText((value as unknown as UnknownRecord).code);
    return code && CODE.test(code) ? code : UNKNOWN_AUTHORIZATION_ERROR;
  }
  const text = asText(value);
  if (!text) return undefined;
  return CODE.test(text) ? text : UNKNOWN_AUTHORIZATION_ERROR;
}

/**
 * Reads pg's internal, untyped connection object. In pg 8 `client.connection.stream` is a
 * `tls.TLSSocket` once TLS was negotiated, and a plain `net.Socket` otherwise. Nothing here is part
 * of pg's public API, so the caller treats a throw as a failed check rather than a crash.
 */
function readSocket(client: PoolClient): DatabaseTlsSocket {
  const connection = asRecord(asRecord(client)?.connection);
  const stream = asRecord(connection?.stream);

  if (!stream || stream.encrypted !== true) {
    return { encrypted: false, verified: false };
  }

  const peer = asRecord(callMethod(stream, 'getPeerCertificate'));
  const subject = asRecord(peer?.subject);
  const issuer = asRecord(peer?.issuer);
  const cipher = asRecord(callMethod(stream, 'getCipher'));
  const hasCertificate = peer !== undefined && Object.keys(peer).length > 0;

  return {
    encrypted: true,
    verified: stream.authorized === true,
    authorizationError: describeAuthorizationError(stream.authorizationError),
    protocol: asText(callMethod(stream, 'getProtocol')),
    cipher: asText(cipher?.name),
    certificate: hasCertificate
      ? {
          subjectCommonName: asText(subject?.CN),
          issuerCommonName: asText(issuer?.CN),
          validFrom: asText(peer?.valid_from),
          validTo: asText(peer?.valid_to),
        }
      : undefined,
  };
}

/** When the failure carries no code to name. */
const UNNAMED_FAILURE = 'The connection could not be opened or read.';

/**
 * The error's code, and nothing else. A pg or net message names the host or address it failed on
 * (`getaddrinfo EAI_AGAIN db.example.com`, `connect ECONNREFUSED 10.0.0.1:5432`), and the caller
 * shows this to a person, so only the code crosses the boundary. The whole error goes to the
 * server log.
 */
function failureCode(error: unknown): string {
  console.error('[db:tls:check]', error);
  const code = error instanceof Error ? (error as unknown as UnknownRecord).code : undefined;
  return asText(code) ?? UNNAMED_FAILURE;
}

/**
 * Takes a connection from the named pool, reads the TLS state of its socket and releases it.
 *
 * Returns the failure rather than throwing, so a caller can show what went wrong. The failure is
 * only ever a code (`ECONNREFUSED`, `SELF_SIGNED_CERT_IN_CHAIN`): see {@link failureCode}.
 */
export async function checkDatabaseTls(
  name: string = DEFAULT_POOL_NAME,
): Promise<DatabaseTlsCheck> {
  const pool = getRegisteredPool(name);
  if (!pool) {
    return {
      ok: false,
      error: `No "${name}" connection pool has been built in this process yet.`,
    };
  }

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    return { ok: true, socket: readSocket(client) };
  } catch (error) {
    return { ok: false, error: failureCode(error) };
  } finally {
    client?.release();
  }
}
