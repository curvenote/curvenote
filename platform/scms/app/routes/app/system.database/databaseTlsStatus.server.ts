/**
 * Turns the TLS state of a database connection and the app's own configuration into the status
 * System → Database shows. Pure: it reads nothing and connects to nothing, so it is unit tested.
 *
 * Nothing it returns identifies the database: never add the connection string, its host or its
 * credentials to the status. The loader's whole return value is serialized to the browser, so the
 * status is an explicit shape, built field by field from the socket's report and from allowlisted
 * URL parameters, rather than anything passed through.
 */
import { X509Certificate } from 'node:crypto';
import type { DatabaseTlsCheck, DatabaseTlsSocket } from '@curvenote/scms-db';

/** How much of a year is left before a certificate's expiry counts as soon. */
const A_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export type DatabaseTlsLevel = 'verified' | 'encrypted' | 'not-encrypted' | 'failed';

/** The CA certificate configured as `api.databaseCACertificate`, as far as it can be read. */
export type ConfiguredCa = {
  subject?: string;
  issuer?: string;
  /** `YYYY-MM-DD`, in UTC. */
  expiresOn?: string;
  /** SHA-256 fingerprint, as OpenSSL prints it. */
  fingerprint?: string;
  expired?: boolean;
  expiresWithinAYear?: boolean;
  /** Set when the certificate could not be parsed. */
  error?: string;
};

/**
 * What pg will actually do with TLS, once the database URL's parameters have had their say over
 * the `ssl` option the app passes (`makeClient`).
 *
 * - `configured-ca`: verified against `api.databaseCACertificate`, hostname checked.
 * - `public-cas`: the configured CA is dropped and the certificate is verified against Node's
 *   public CA bundle. A database with a private CA, such as Supabase, then refuses the connection.
 * - `unverified`: encrypted, with no certificate check at all.
 * - `off`: no TLS.
 * - `invalid`: pg refuses the combination, so the pool cannot be built.
 */
export type EffectiveSslMode = 'configured-ca' | 'public-cas' | 'unverified' | 'off' | 'invalid';

/** The `sslmode` values pg knows; the switches in `pg-connection-string` name these and no others. */
const KNOWN_SSL_MODES = [
  'disable',
  'allow',
  'prefer',
  'require',
  'verify-ca',
  'verify-full',
  'no-verify',
] as const;

export type KnownSslMode = (typeof KNOWN_SSL_MODES)[number];

/** `sslmode` as the browser may see it: a value pg knows, `unrecognized`, or null when unset. */
export type SafeSslMode = KnownSslMode | 'unrecognized' | null;

/** `uselibpqcompat` as the browser may see it. Only the exact string `true` turns it on. */
export type SafeLibpqCompat = 'true' | 'false' | 'unrecognized' | null;

/**
 * Which kind of Supabase host the server certificate's subject names, and not the name itself:
 * `*.pooler.supabase.com` is the shared pooler, `db.<project-ref>.supabase.co` the project's own
 * host, whose subject carries the project reference.
 */
export type DatabasePoolerKind = 'shared' | 'dedicated' | 'other';

export type DatabaseTlsConnectionCertificate = {
  pooler: DatabasePoolerKind;
  issuerCommonName?: string;
  validFrom?: string;
  validTo?: string;
};

/** What the browser is told about the connection. Built field by field; see `describeConnection`. */
export type DatabaseTlsConnection = {
  encrypted: boolean;
  verified: boolean;
  /** A code such as `SELF_SIGNED_CERT_IN_CHAIN`, never a message: `@curvenote/scms-db` sees to it. */
  authorizationError?: string;
  protocol?: string;
  cipher?: string;
  certificate?: DatabaseTlsConnectionCertificate;
};

export type DatabaseTlsConfiguration = {
  caConfigured: boolean;
  ca?: ConfiguredCa;
  /** The `sslmode` query parameter of the database URL, if it sets one. */
  sslmode: SafeSslMode;
  /** The `uselibpqcompat` query parameter of the database URL, if it sets one. */
  uselibpqcompat: SafeLibpqCompat;
  effectiveMode: EffectiveSslMode;
  /** The effective mode in words, so the screen needs nothing from this server-only module. */
  effectiveModeLabel: string;
  /** True when a CA is configured and the effective mode does not use it. */
  caIgnored: boolean;
};

export type DatabaseTlsStatus = {
  level: DatabaseTlsLevel;
  label: string;
  explanation: string;
  /** What of the socket's report the browser gets, or null when the check failed. */
  connection: DatabaseTlsConnection | null;
  error?: string;
  configuration: DatabaseTlsConfiguration;
  warnings: string[];
};

/** The `sslmode` and `uselibpqcompat` parameters of a database URL; nothing else is read from it. */
export function readUrlSslParams(databaseUrl?: string): {
  sslmode: string | null;
  uselibpqcompat: string | null;
} {
  if (!databaseUrl) return { sslmode: null, uselibpqcompat: null };
  try {
    const params = new URL(databaseUrl).searchParams;
    return {
      sslmode: params.get('sslmode'),
      uselibpqcompat: params.get('uselibpqcompat'),
    };
  } catch {
    return { sslmode: null, uselibpqcompat: null };
  }
}

/**
 * Narrows the URL's parameters to values this page knows about, because everything the loader
 * returns is serialized to the browser and a URL carries whatever it carries: a password with an
 * unencoded `?` in it puts the rest of the credentials in the query string. An `sslmode` pg does
 * not know is `unrecognized` here and goes down the same path in pg, which leaves `ssl = {}`
 * whatever the value is and only then switches on the ones it knows.
 */
export function allowlistSslParams({
  sslmode,
  uselibpqcompat,
}: {
  sslmode: string | null;
  uselibpqcompat: string | null;
}): { sslmode: SafeSslMode; uselibpqcompat: SafeLibpqCompat } {
  const known = (KNOWN_SSL_MODES as readonly string[]).includes(sslmode ?? '');
  return {
    sslmode: sslmode === null ? null : known ? (sslmode as KnownSslMode) : 'unrecognized',
    uselibpqcompat:
      uselibpqcompat === null
        ? null
        : uselibpqcompat === 'true' || uselibpqcompat === 'false'
          ? uselibpqcompat
          : 'unrecognized',
  };
}

/**
 * What pg 8.23 resolves the app's `ssl: { ca }` option to, given the URL's parameters. The URL
 * wins: `pg-connection-string` replaces the whole `ssl` option as soon as the URL carries an
 * `sslmode`, and only then reads `uselibpqcompat` (which counts only as the exact string `true`).
 * Checked against the installed pg; `sslrootcert` in the URL is not covered, as the app never
 * sets one.
 */
export function effectiveSslMode({
  sslmode,
  uselibpqcompat,
  caConfigured,
}: {
  sslmode: SafeSslMode;
  uselibpqcompat: SafeLibpqCompat;
  /** `makeClient` passes an `ssl` option only when `api.databaseCACertificate` is set. */
  caConfigured: boolean;
}): EffectiveSslMode {
  // No sslmode leaves the app's own ssl option in place, whatever uselibpqcompat says. With no CA
  // there is no such option, and pg falls back to no TLS (unless PGSSLMODE is set in the
  // environment, which this app does not do).
  if (sslmode === null) return caConfigured ? 'configured-ca' : 'off';
  if (sslmode === 'disable') return 'off';

  if (uselibpqcompat === 'true') {
    // libpq's own meanings: require and prefer stop checking the certificate
    if (sslmode === 'require' || sslmode === 'prefer') return 'unverified';
    // verify-ca needs a CA from sslrootcert, which the app never sets: pg throws when it builds
    if (sslmode === 'verify-ca') return 'invalid';
    return 'public-cas';
  }

  // Without libpq compatibility only no-verify stops the check; every other mode, and an
  // unrecognized one, leaves an empty ssl option, which Node verifies against its public CAs
  if (sslmode === 'no-verify') return 'unverified';
  return 'public-cas';
}

/** The common name of an X.509 subject or issuer string, or the whole string when it has none. */
function commonName(distinguishedName: string): string {
  const match = /(?:^|\n|,\s*)CN=([^\n,]+)/.exec(distinguishedName);
  return (match?.[1] ?? distinguishedName.replace(/\n/g, ', ')).trim();
}

function utcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Reads the configured CA certificate. Never throws: a certificate that will not parse is reported. */
export function describeConfiguredCa(pem: string | undefined, now: Date): ConfiguredCa | undefined {
  if (!pem || !pem.trim()) return undefined;
  let certificate: X509Certificate;
  try {
    certificate = new X509Certificate(pem);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  const expiresAt = certificate.validToDate ?? new Date(certificate.validTo);
  const expiryKnown = !Number.isNaN(expiresAt.getTime());

  return {
    subject: commonName(certificate.subject),
    issuer: commonName(certificate.issuer),
    expiresOn: expiryKnown ? utcDate(expiresAt) : undefined,
    fingerprint: certificate.fingerprint256,
    expired: expiryKnown ? expiresAt.getTime() <= now.getTime() : undefined,
    expiresWithinAYear: expiryKnown
      ? expiresAt.getTime() > now.getTime() && expiresAt.getTime() - now.getTime() < A_YEAR_MS
      : undefined,
  };
}

/**
 * Which kind of Supabase host a server certificate's subject names. The subject itself never
 * reaches the browser: a dedicated pooler's certificate is issued to `db.<project-ref>.supabase.co`
 * and the project reference names the database.
 */
export function poolerKind(subjectCommonName?: string): DatabasePoolerKind {
  const name = subjectCommonName?.trim().toLowerCase();
  if (!name) return 'other';
  if (name.endsWith('.pooler.supabase.com')) return 'shared';
  if (name.endsWith('.supabase.co')) return 'dedicated';
  return 'other';
}

/**
 * The socket's report as the browser gets it, copied field by field on purpose: a field added to
 * `DatabaseTlsSocket` later has to be added here before it can leave the server.
 */
function describeConnection(socket: DatabaseTlsSocket): DatabaseTlsConnection {
  return {
    encrypted: socket.encrypted,
    verified: socket.verified,
    authorizationError: socket.authorizationError,
    protocol: socket.protocol,
    cipher: socket.cipher,
    certificate: socket.certificate
      ? {
          pooler: poolerKind(socket.certificate.subjectCommonName),
          issuerCommonName: socket.certificate.issuerCommonName,
          validFrom: socket.certificate.validFrom,
          validTo: socket.certificate.validTo,
        }
      : undefined,
  };
}

function levelOf(check: DatabaseTlsCheck): DatabaseTlsLevel {
  if (!check.ok) return 'failed';
  if (!check.socket.encrypted) return 'not-encrypted';
  return check.socket.verified ? 'verified' : 'encrypted';
}

const LABELS: Record<DatabaseTlsLevel, string> = {
  verified: 'Verified',
  encrypted: 'Encrypted, not verified',
  'not-encrypted': 'Not encrypted',
  failed: 'Check failed',
};

const EXPLANATIONS: Record<DatabaseTlsLevel, string> = {
  verified:
    'This server reaches the database over TLS, and the certificate the database presented was verified against a trusted CA.',
  encrypted:
    'This server reaches the database over TLS, but the certificate the database presented was not verified. The traffic is private, yet nothing proves it goes to the right server.',
  'not-encrypted':
    'This server reaches the database without TLS. Expected in local development, where the database runs on this machine; in a deployed environment it means the traffic is in the clear.',
  failed:
    'The TLS state of the connection could not be read, so this page cannot say whether the connection is encrypted.',
};

/** A human label for the effective mode, shown beside the raw parameters. */
export const EFFECTIVE_MODE_LABELS: Record<EffectiveSslMode, string> = {
  'configured-ca': 'Verify against the configured CA',
  'public-cas': "Verify against Node's public CAs",
  unverified: 'Encrypt without verifying',
  off: 'No TLS',
  invalid: 'Refused by pg',
};

/** The warning the effective mode deserves, or null when it needs none. */
function describeEffectiveMode({
  effectiveMode,
  sslmode,
  caConfigured,
}: {
  effectiveMode: EffectiveSslMode;
  sslmode: SafeSslMode;
  caConfigured: boolean;
}): string | null {
  // Only an allowlisted value is ever named: the raw one can hold a credential
  const sets =
    sslmode === 'unrecognized'
      ? 'The database URL sets an sslmode pg does not know.'
      : `The database URL sets sslmode=${sslmode}.`;
  switch (effectiveMode) {
    case 'configured-ca':
      return null;
    case 'off':
      // No CA and no sslmode is how local development runs: the status says so already
      return sslmode === null
        ? null
        : `${sets} TLS is turned off, so traffic between this server and the database is in the clear.`;
    case 'public-cas':
      return `${sets} pg takes the TLS settings from the URL over the ones this app passes, so the certificate is verified against Node's public CAs${
        caConfigured ? ', and the configured CA is not used' : ''
      }. A database whose certificate comes from a private CA, as Supabase's does, refuses the connection in this mode.`;
    case 'unverified':
      return `${sets} The connection is encrypted, but the database's certificate is not checked at all${
        caConfigured ? ', and the configured CA is not used' : ''
      }, so nothing proves the traffic goes to the right server.`;
    case 'invalid':
      return `${sets} With uselibpqcompat=true, pg refuses sslmode=verify-ca unless sslrootcert names a CA file, so the connection pool cannot be built.`;
  }
}

export function describeDatabaseTls({
  check,
  caCertificate,
  databaseUrl,
  now = new Date(),
}: {
  check: DatabaseTlsCheck;
  caCertificate?: string;
  databaseUrl?: string;
  now?: Date;
}): DatabaseTlsStatus {
  const level = levelOf(check);
  const { sslmode, uselibpqcompat } = allowlistSslParams(readUrlSslParams(databaseUrl));
  const ca = describeConfiguredCa(caCertificate, now);
  const caConfigured = ca !== undefined;
  const effectiveMode = effectiveSslMode({ sslmode, uselibpqcompat, caConfigured });
  const caIgnored = caConfigured && effectiveMode !== 'configured-ca';

  const warnings: string[] = [];
  const modeWarning = describeEffectiveMode({ effectiveMode, sslmode, caConfigured });
  if (modeWarning) warnings.push(modeWarning);
  if (ca?.error) {
    warnings.push(`The configured CA certificate could not be read: ${ca.error}`);
  }
  if (ca?.expired) {
    warnings.push(`The configured CA certificate expired on ${ca.expiresOn}.`);
  } else if (ca?.expiresWithinAYear) {
    warnings.push(
      `The configured CA certificate expires on ${ca.expiresOn}, within a year. Plan its replacement.`,
    );
  }

  return {
    level,
    label: LABELS[level],
    explanation: EXPLANATIONS[level],
    connection: check.ok ? describeConnection(check.socket) : null,
    error: check.ok ? undefined : check.error,
    configuration: {
      caConfigured,
      ca,
      sslmode,
      uselibpqcompat,
      effectiveMode,
      effectiveModeLabel: EFFECTIVE_MODE_LABELS[effectiveMode],
      caIgnored,
    },
    warnings,
  };
}
