/* eslint-disable import/no-extraneous-dependencies */
/**
 * The pure half of System → Database: a socket's report plus the app's configuration become the
 * status the page shows. Nothing here opens a connection.
 */
import { describe, expect, it } from 'vitest';
import type { DatabaseTlsCheck } from '@curvenote/scms-db';
import {
  allowlistSslParams,
  describeConfiguredCa,
  describeDatabaseTls,
  effectiveSslMode,
  poolerKind,
  readUrlSslParams,
  type EffectiveSslMode,
  type SafeLibpqCompat,
  type SafeSslMode,
} from './databaseTlsStatus.server.js';

/** A self-signed test CA, `CN=Test Root CA`, that expires on 2036-12-07. */
const TEST_CA = `-----BEGIN CERTIFICATE-----
MIIDTTCCAjWgAwIBAgIUY4s2GebYzKRhXRL2U4/4eRf44wIwDQYJKoZIhvcNAQEL
BQAwNjELMAkGA1UEBhMCVVMxEDAOBgNVBAoMB1Rlc3QgQ0ExFTATBgNVBAMMDFRl
c3QgUm9vdCBDQTAeFw0yNjEyMTAyMzU4MzVaFw0zNjEyMDcyMzU4MzVaMDYxCzAJ
BgNVBAYTAlVTMRAwDgYDVQQKDAdUZXN0IENBMRUwEwYDVQQDDAxUZXN0IFJvb3Qg
Q0EwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCKneU0k6Vn23PnYvLD
fj9jdYeNW/gZURkDmdDyA2KiO9FQnd1DJ7Cy+4PCcuBRgT5f4Z/2WmY9pyKYc0pp
xRkoUY4cPt1G3g8gq0up0plmwct0/FHRvJOnXYwfcTYhItZDN1m8KalrF+Vv+GDj
D2bmDjMZ7MxzhPzqQuwde25kp5Bgjk4r2CC/O9vQmHLMRa7/bIt6exyfPyQ5mc/B
OPzeqhMQxP9HenpdRI9efU1Isx/4erN9aB2fBwMgThyR1UPmLkGitBN/5waazFdk
znyDIlkEFLDZbO95eUK2XAO7GyatsVqAtMjPU0AbqerXjJUwNwMsn8KWkDmPFVTF
U0chAgMBAAGjUzBRMB0GA1UdDgQWBBT6q658sK/WU84AnfjK9E8YzpLu3TAfBgNV
HSMEGDAWgBT6q658sK/WU84AnfjK9E8YzpLu3TAPBgNVHRMBAf8EBTADAQH/MA0G
CSqGSIb3DQEBCwUAA4IBAQBy0VmbIi6+9B3aSgQTfO5IRwkd4WHYppj9IJ34f113
KvF8F81RnDWlzTUy/v8fAP/r/bPQAx9r0RujFDDRqpHytP02PumKS10RZiYCR8Um
cgObehAlgGtBMMSWGh+9wQS+bp7U8unapC1CORPrJfg0t1g2zFkH+Ymvx3ii56XS
gQvWeRBeJyEvFGfwLjwvdSZf+UEFvIyQXAkNArEJ+zw3PTOCODB+ClymPL1p3wQo
wHTsLyi+hl4t+OKoAX/B2fMy8OE3ScPu08QdgiP7CLd7q6l9hDC79/gg1pcbhrjd
qLk+X8kqp4gX0XEcKrzXHO5fdoSxRcJRgp3iwDlI80Bl
-----END CERTIFICATE-----
`;

const LONG_BEFORE_EXPIRY = new Date('2026-12-11T00:00:00Z');
const WITHIN_A_YEAR_OF_EXPIRY = new Date('2036-06-01T00:00:00Z');
const AFTER_EXPIRY = new Date('2037-01-01T00:00:00Z');

const VERIFIED: DatabaseTlsCheck = {
  ok: true,
  socket: {
    encrypted: true,
    verified: true,
    protocol: 'TLSv1.3',
    cipher: 'TLS_AES_256_GCM_SHA384',
    certificate: {
      subjectCommonName: 'db.example.com',
      issuerCommonName: 'Example Root 2021 CA',
      validFrom: 'Apr 27 00:00:00 2021 GMT',
      validTo: 'Apr 26 23:59:59 2031 GMT',
    },
  },
};

const UNVERIFIED: DatabaseTlsCheck = {
  ok: true,
  socket: {
    encrypted: true,
    verified: false,
    authorizationError: 'SELF_SIGNED_CERT_IN_CHAIN',
  },
};

const PLAIN: DatabaseTlsCheck = { ok: true, socket: { encrypted: false, verified: false } };

/** `checkDatabaseTls` reports a code, never the error's message (which names the host). */
const FAILED: DatabaseTlsCheck = { ok: false, error: 'ECONNREFUSED' };

describe('readUrlSslParams', () => {
  it('reads sslmode and uselibpqcompat from the URL', () => {
    expect(
      readUrlSslParams('postgres://user:secret@db.example.com:5432/app?sslmode=require'),
    ).toEqual({ sslmode: 'require', uselibpqcompat: null });
    expect(
      readUrlSslParams(
        'postgres://user:secret@db.example.com:5432/app?sslmode=require&uselibpqcompat=true',
      ),
    ).toEqual({ sslmode: 'require', uselibpqcompat: 'true' });
  });

  it('reads nothing from a URL without those parameters, from no URL, or from one that will not parse', () => {
    expect(readUrlSslParams('postgres://user:secret@db.example.com:5432/app')).toEqual({
      sslmode: null,
      uselibpqcompat: null,
    });
    expect(readUrlSslParams(undefined)).toEqual({ sslmode: null, uselibpqcompat: null });
    expect(readUrlSslParams('not a url')).toEqual({ sslmode: null, uselibpqcompat: null });
  });
});

describe('allowlistSslParams', () => {
  it('keeps the values pg knows', () => {
    for (const sslmode of [
      'disable',
      'allow',
      'prefer',
      'require',
      'verify-ca',
      'verify-full',
      'no-verify',
    ]) {
      expect(allowlistSslParams({ sslmode, uselibpqcompat: null }).sslmode).toBe(sslmode);
    }
    expect(allowlistSslParams({ sslmode: null, uselibpqcompat: 'true' })).toEqual({
      sslmode: null,
      uselibpqcompat: 'true',
    });
    expect(allowlistSslParams({ sslmode: null, uselibpqcompat: 'false' }).uselibpqcompat).toBe(
      'false',
    );
  });

  it('reports anything else as unrecognized, rather than passing the value on', () => {
    expect(allowlistSslParams({ sslmode: 'requrie', uselibpqcompat: '1' })).toEqual({
      sslmode: 'unrecognized',
      uselibpqcompat: 'unrecognized',
    });
    // The case a password with an unencoded `?` in it produces
    expect(allowlistSslParams({ sslmode: 'SECRET@host/db', uselibpqcompat: null }).sslmode).toBe(
      'unrecognized',
    );
  });
});

describe('poolerKind', () => {
  it('tells the shared pooler from a project host, case insensitively', () => {
    expect(poolerKind('*.pooler.supabase.com')).toBe('shared');
    expect(poolerKind('AWS-0-EU-WEST-2.POOLER.SUPABASE.COM')).toBe('shared');
    expect(poolerKind('db.abcdefghijklmnop.supabase.co')).toBe('dedicated');
    expect(poolerKind('localhost')).toBe('other');
    expect(poolerKind('db.example.com')).toBe('other');
    // A name that only looks like one of them
    expect(poolerKind('supabase.co.example.com')).toBe('other');
    expect(poolerKind(undefined)).toBe('other');
  });
});

/**
 * Each row was read off pg 8.23.0 itself, by giving `ConnectionParameters` the app's own
 * `ssl: { ca }` option together with the URL, and looking at the `ssl` it resolved:
 * `{ ca }` is configured-ca, `{}` is public-cas, `{ rejectUnauthorized: false }` is unverified,
 * `false` is off, and a throw is invalid.
 */
describe('effectiveSslMode', () => {
  const rows: [SafeSslMode, SafeLibpqCompat, boolean, EffectiveSslMode][] = [
    // No sslmode leaves the app's ssl option alone, even with uselibpqcompat set
    [null, null, true, 'configured-ca'],
    [null, 'true', true, 'configured-ca'],
    // With no CA there is no ssl option to leave alone, and pg falls back to no TLS
    [null, null, false, 'off'],
    // Without libpq compatibility every mode but disable and no-verify drops the configured CA
    ['require', null, true, 'public-cas'],
    ['require', null, false, 'public-cas'],
    ['prefer', null, true, 'public-cas'],
    ['verify-ca', null, true, 'public-cas'],
    ['verify-full', null, true, 'public-cas'],
    ['no-verify', null, true, 'unverified'],
    ['disable', null, true, 'off'],
    // With it, libpq's meanings apply
    ['require', 'true', true, 'unverified'],
    ['prefer', 'true', true, 'unverified'],
    ['verify-ca', 'true', true, 'invalid'],
    ['verify-full', 'true', true, 'public-cas'],
    ['no-verify', 'true', true, 'public-cas'],
    ['disable', 'true', true, 'off'],
    // Only the exact string "true" turns libpq compatibility on, and a mode pg does not know
    // still replaces the app's ssl option, as it falls through both of pg's switches
    ['require', 'false', true, 'public-cas'],
    ['require', 'unrecognized', true, 'public-cas'],
    ['unrecognized', null, true, 'public-cas'],
    ['unrecognized', 'true', true, 'public-cas'],
    // allow is one pg knows and acts on no differently
    ['allow', null, true, 'public-cas'],
  ];

  it.each(rows)(
    'sslmode=%s uselibpqcompat=%s with a CA configured=%s is %s',
    (sslmode, uselibpqcompat, caConfigured, expected) => {
      expect(effectiveSslMode({ sslmode, uselibpqcompat, caConfigured })).toBe(expected);
    },
  );
});

describe('describeConfiguredCa', () => {
  it('reads the subject, expiry and fingerprint of the configured CA', () => {
    const ca = describeConfiguredCa(TEST_CA, LONG_BEFORE_EXPIRY);
    expect(ca).toMatchObject({
      subject: 'Test Root CA',
      issuer: 'Test Root CA',
      expiresOn: '2036-12-07',
      expired: false,
      expiresWithinAYear: false,
    });
    expect(ca?.fingerprint).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });

  it('marks a CA within a year of its expiry, and one that has expired', () => {
    expect(describeConfiguredCa(TEST_CA, WITHIN_A_YEAR_OF_EXPIRY)).toMatchObject({
      expired: false,
      expiresWithinAYear: true,
    });
    expect(describeConfiguredCa(TEST_CA, AFTER_EXPIRY)).toMatchObject({
      expired: true,
      expiresWithinAYear: false,
    });
  });

  it('is undefined when no CA is configured, and reports one that will not parse', () => {
    expect(describeConfiguredCa(undefined, LONG_BEFORE_EXPIRY)).toBeUndefined();
    expect(describeConfiguredCa('   ', LONG_BEFORE_EXPIRY)).toBeUndefined();
    expect(
      describeConfiguredCa('-----BEGIN CERTIFICATE-----\nnope\n', LONG_BEFORE_EXPIRY)?.error,
    ).toBeTruthy();
  });
});

describe('describeDatabaseTls', () => {
  it('a verified connection against a CA with no sslmode in the URL is Verified, with no warnings', () => {
    const status = describeDatabaseTls({
      check: VERIFIED,
      caCertificate: TEST_CA,
      databaseUrl: 'postgres://user:secret@db.example.com:5432/app',
      now: LONG_BEFORE_EXPIRY,
    });
    expect(status.level).toBe('verified');
    expect(status.label).toBe('Verified');
    expect(status.warnings).toEqual([]);
    expect(status.configuration).toMatchObject({
      caConfigured: true,
      sslmode: null,
      uselibpqcompat: null,
      effectiveMode: 'configured-ca',
      caIgnored: false,
    });
    // The socket's report, field by field, with the certificate's subject as a kind of host
    expect(status.connection).toEqual({
      encrypted: true,
      verified: true,
      authorizationError: undefined,
      protocol: 'TLSv1.3',
      cipher: 'TLS_AES_256_GCM_SHA384',
      certificate: {
        pooler: 'other',
        issuerCommonName: 'Example Root 2021 CA',
        validFrom: 'Apr 27 00:00:00 2021 GMT',
        validTo: 'Apr 26 23:59:59 2031 GMT',
      },
    });
  });

  it('warns that sslmode=require with uselibpqcompat leaves the certificate unchecked', () => {
    const status = describeDatabaseTls({
      check: UNVERIFIED,
      caCertificate: TEST_CA,
      databaseUrl:
        'postgres://user:secret@db.example.com:5432/app?sslmode=require&uselibpqcompat=true',
      now: LONG_BEFORE_EXPIRY,
    });
    expect(status.level).toBe('encrypted');
    expect(status.configuration).toMatchObject({
      caConfigured: true,
      sslmode: 'require',
      uselibpqcompat: 'true',
      effectiveMode: 'unverified',
      caIgnored: true,
    });
    expect(status.warnings).toHaveLength(1);
    expect(status.warnings[0]).toContain('sslmode=require');
    expect(status.warnings[0]).toContain('not checked at all');
  });

  it('warns that sslmode=require on its own verifies against the public CAs instead', () => {
    const status = describeDatabaseTls({
      check: VERIFIED,
      caCertificate: TEST_CA,
      databaseUrl: 'postgres://user:secret@db.example.com:5432/app?sslmode=require',
      now: LONG_BEFORE_EXPIRY,
    });
    expect(status.configuration).toMatchObject({
      effectiveMode: 'public-cas',
      caIgnored: true,
    });
    expect(status.warnings).toHaveLength(1);
    expect(status.warnings[0]).toContain("Node's public CAs");
    expect(status.warnings[0]).toContain('private CA');
    // The old copy, which claimed any sslmode left the connection unverified
    expect(status.warnings[0]).not.toContain('not checked at all');
  });

  it('warns that sslmode=disable turns TLS off, with no CA configured', () => {
    const status = describeDatabaseTls({
      check: PLAIN,
      databaseUrl: 'postgres://user:secret@db.example.com:5432/app?sslmode=disable',
      now: LONG_BEFORE_EXPIRY,
    });
    expect(status.configuration).toMatchObject({ effectiveMode: 'off', caIgnored: false });
    expect(status.warnings).toEqual([
      'The database URL sets sslmode=disable. TLS is turned off, so traffic between this server and the database is in the clear.',
    ]);
  });

  it('warns that pg refuses verify-ca with uselibpqcompat and no sslrootcert', () => {
    const status = describeDatabaseTls({
      check: { ok: false, error: 'ECONNREFUSED' },
      caCertificate: TEST_CA,
      databaseUrl:
        'postgres://user:secret@db.example.com:5432/app?sslmode=verify-ca&uselibpqcompat=true',
      now: LONG_BEFORE_EXPIRY,
    });
    expect(status.configuration.effectiveMode).toBe('invalid');
    expect(status.warnings[0]).toContain('refuses sslmode=verify-ca');
  });

  it('warns once the configured CA is within a year of expiry, and again when it has expired', () => {
    const soon = describeDatabaseTls({
      check: VERIFIED,
      caCertificate: TEST_CA,
      now: WITHIN_A_YEAR_OF_EXPIRY,
    });
    expect(soon.warnings).toEqual([
      'The configured CA certificate expires on 2036-12-07, within a year. Plan its replacement.',
    ]);

    const expired = describeDatabaseTls({
      check: VERIFIED,
      caCertificate: TEST_CA,
      now: AFTER_EXPIRY,
    });
    expect(expired.warnings).toEqual(['The configured CA certificate expired on 2036-12-07.']);
  });

  it('a connection without TLS is Not encrypted, and no CA with no sslmode warns nobody', () => {
    const status = describeDatabaseTls({
      check: PLAIN,
      databaseUrl: 'postgres://user:secret@localhost:5432/app',
      now: LONG_BEFORE_EXPIRY,
    });
    expect(status.level).toBe('not-encrypted');
    expect(status.label).toBe('Not encrypted');
    expect(status.configuration.caConfigured).toBe(false);
    expect(status.configuration.effectiveMode).toBe('off');
    // How local development runs: the status says it already, so there is nothing to warn about
    expect(status.warnings).toEqual([]);
  });

  it('a failed check keeps its error and reports no connection', () => {
    const status = describeDatabaseTls({ check: FAILED, now: LONG_BEFORE_EXPIRY });
    expect(status.level).toBe('failed');
    expect(status.label).toBe('Check failed');
    expect(status.connection).toBeNull();
    expect(status.error).toBe('ECONNREFUSED');
  });

  it('never carries the database URL, its host or its password', () => {
    const databaseUrl = 'postgres://postgres:hunter2@db.example.com:5432/app?sslmode=require';
    const status = describeDatabaseTls({
      check: UNVERIFIED,
      caCertificate: TEST_CA,
      databaseUrl,
      now: LONG_BEFORE_EXPIRY,
    });
    const serialized = JSON.stringify(status);
    expect(serialized).not.toContain('hunter2');
    expect(serialized).not.toContain('postgres://');
    expect(serialized).not.toContain('db.example.com');
  });

  /**
   * A password pasted unencoded can carry a `?`, which starts the URL's query: `new URL` then
   * reads the rest of the password, and the host after it, as the value of `sslmode`. Here the
   * password starts with digits, so the authority before the `?` is a valid host and port and the
   * URL parses. Only allowlisted values leave this module, so none of that is serialized or named
   * in a warning.
   */
  it('never carries an sslmode it does not know, such as a password with a ? in it', () => {
    const status = describeDatabaseTls({
      check: VERIFIED,
      databaseUrl: 'postgresql://postgres.ref:1234?sslmode=SECRET@db.internal.example.com/app',
      now: LONG_BEFORE_EXPIRY,
    });
    expect(status.configuration.sslmode).toBe('unrecognized');
    const serialized = JSON.stringify(status);
    expect(serialized).not.toContain('SECRET');
    expect(serialized).not.toContain('db.internal.example.com');
    expect(status.warnings[0]).toContain('an sslmode pg does not know');
  });

  it('reads nothing at all from a URL a password breaks beyond parsing', () => {
    // `u:pa` is an invalid port, so `new URL` refuses the whole string
    const status = describeDatabaseTls({
      check: VERIFIED,
      databaseUrl: 'postgresql://u:pa?sslmode=SECRET@host/db',
      now: LONG_BEFORE_EXPIRY,
    });
    expect(status.configuration.sslmode).toBeNull();
    expect(JSON.stringify(status)).not.toContain('SECRET');
  });

  it('says which kind of Supabase host the certificate named, never the name', () => {
    const status = describeDatabaseTls({
      check: {
        ok: true,
        socket: {
          encrypted: true,
          verified: true,
          certificate: {
            subjectCommonName: 'db.abcdefghijklmnop.supabase.co',
            issuerCommonName: 'Supabase Root 2021 CA',
          },
        },
      },
      now: LONG_BEFORE_EXPIRY,
    });
    expect(status.connection?.certificate?.pooler).toBe('dedicated');
    expect(JSON.stringify(status)).not.toContain('abcdefghijklmnop');
  });

  /**
   * `checkDatabaseTls` sends a code and never a message, because pg and net name the host or the
   * address they failed on. This is the second half of that guarantee: whatever reaches the
   * status is shown to a person.
   */
  it('a failed check carries no host, even when the failure is about one', () => {
    const status = describeDatabaseTls({
      check: { ok: false, error: 'ENOTFOUND' },
      databaseUrl: 'postgres://postgres:hunter2@db.internal.example.com:5432/app',
      now: LONG_BEFORE_EXPIRY,
    });
    const serialized = JSON.stringify(status);
    expect(status.error).toBe('ENOTFOUND');
    expect(serialized).not.toContain('db.internal.example.com');
    expect(serialized).not.toContain('hunter2');
    expect(serialized).not.toContain('5432');
  });
});
