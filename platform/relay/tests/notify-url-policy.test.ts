import { describe, it, expect, vi, beforeEach } from 'vitest';

const config: { notifyUrlAllowlist?: string[] } = {};

vi.mock('../app/relay-config.js', () => ({
  relayConfig: () => config,
}));

const { logNotifyUrlAllowlistProblem, validateNotifyUrl } =
  await import('../app/notify-url-policy.js');

describe('validateNotifyUrl', () => {
  beforeEach(() => {
    delete config.notifyUrlAllowlist;
  });

  it('relay refuses notify_url when no allowlist is configured', () => {
    expect(
      validateNotifyUrl('https://scms.example.test/v1/hooks/text-integrity/notify/run-1'),
    ).toEqual({
      ok: false,
      reason: 'notify_url allowlist is not configured',
    });
  });

  it('refuses when the allowlist is an empty list', () => {
    config.notifyUrlAllowlist = [];
    expect(
      validateNotifyUrl('https://scms.example.test/v1/hooks/text-integrity/notify/run-1'),
    ).toEqual({
      ok: false,
      reason: 'notify_url allowlist is not configured',
    });
  });

  it('refuses when no allowlist entry is a usable http(s) URL', () => {
    config.notifyUrlAllowlist = ['not a url', 'ftp://scms.example.test/'];
    expect(validateNotifyUrl('https://scms.example.test/v1/hooks/x').ok).toBe(false);
  });

  it('accepts a URL under a listed base URL', () => {
    config.notifyUrlAllowlist = ['https://scms.example.test/v1/hooks/text-integrity/notify'];
    const result = validateNotifyUrl(
      'https://scms.example.test/v1/hooks/text-integrity/notify/run-1',
    );
    expect(result.ok).toBe(true);
  });

  it('refuses a URL not on the list', () => {
    config.notifyUrlAllowlist = ['https://scms.example.test/v1/hooks/text-integrity/notify'];
    expect(
      validateNotifyUrl('https://evil.example.test/v1/hooks/text-integrity/notify/run-1'),
    ).toEqual({
      ok: false,
      reason: 'notify_url is not in the configured allowlist',
    });
  });

  it('path-prefix rules are unchanged: segment boundary, port and protocol must match', () => {
    config.notifyUrlAllowlist = ['https://scms.example.test/v1/hooks/text-integrity/notify/'];
    expect(validateNotifyUrl('https://scms.example.test/v1/hooks/text-integrity/notify').ok).toBe(
      true,
    );
    expect(
      validateNotifyUrl('https://scms.example.test/v1/hooks/text-integrity/notifyx/run-1').ok,
    ).toBe(false);
    expect(validateNotifyUrl('http://scms.example.test/v1/hooks/text-integrity/notify/1').ok).toBe(
      false,
    );
    expect(
      validateNotifyUrl('https://scms.example.test:8443/v1/hooks/text-integrity/notify/1').ok,
    ).toBe(false);
  });

  it('an origin-only entry allows any path on that origin', () => {
    config.notifyUrlAllowlist = ['http://localhost:3031'];
    expect(validateNotifyUrl('http://localhost:3031/v1/hooks/text-integrity/notify/1').ok).toBe(
      true,
    );
    expect(validateNotifyUrl('http://localhost:3032/v1/hooks/text-integrity/notify/1').ok).toBe(
      false,
    );
  });

  it('still refuses a non-http(s) or malformed notify_url before the allowlist', () => {
    config.notifyUrlAllowlist = ['https://scms.example.test'];
    expect(validateNotifyUrl('file:///etc/passwd')).toEqual({
      ok: false,
      reason: 'notify_url must use http or https',
    });
    expect(validateNotifyUrl('/relative')).toEqual({
      ok: false,
      reason: 'notify_url must be a valid absolute URL',
    });
  });
});

describe('notifyUrlAllowlist startup check', () => {
  it('0.6-6: logs one error when notifyUrlAllowlist is missing or empty', () => {
    for (const cfg of [{}, { notifyUrlAllowlist: [] }]) {
      const errors: unknown[][] = [];
      const ok = logNotifyUrlAllowlistProblem(cfg, (...args) => errors.push(args));
      expect(ok).toBe(false);
      expect(errors).toHaveLength(1);
      expect(String(errors[0][0])).toContain('notifyUrlAllowlist is not configured');
    }
  });

  it('logs nothing when the allowlist has an entry', () => {
    const errors: unknown[][] = [];
    const ok = logNotifyUrlAllowlistProblem(
      { notifyUrlAllowlist: ['https://scms.example.test/v1/hooks'] },
      (...args) => errors.push(args),
    );
    expect(ok).toBe(true);
    expect(errors).toHaveLength(0);
  });
});
