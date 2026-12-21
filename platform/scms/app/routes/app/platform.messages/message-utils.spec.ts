// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import type { Message } from '@curvenote/scms-db';
import {
  extractInboundEmailValidationWarning,
  extractMessageEmailData,
  isLikelyHtmlContent,
} from './message-utils';

function message(fields: { type: string; payload?: unknown; results?: unknown; id?: string }) {
  return { id: 'msg-1', payload: null, results: null, ...fields } as unknown as Message;
}

describe('isLikelyHtmlContent', () => {
  test.each([
    ['a document', '<!DOCTYPE html><html><body>Hi</body></html>'],
    ['an html element', '<html lang="en"><body>Hi</body></html>'],
    ['a fragment', '  <div>Hi</div>'],
    ['a self-closing first tag', '<br/>Hi'],
    ['markup after a leading comment', '<!-- preheader -->\n<table><tr><td>Hi</td></tr></table>'],
  ])('is true for %s', (_label, body) => {
    expect(isLikelyHtmlContent(body)).toBe(true);
  });

  test.each([
    ['plain text', 'Hello there'],
    ['text with a tag later on', 'Hello <b>there</b>'],
    ['an empty body', '   '],
    ['a heart', '<3 thanks'],
    ['a spaced bracket', '< div>Hi'],
    ['only a comment', '<!-- nothing else -->'],
  ])('is false for %s', (_label, body) => {
    expect(isLikelyHtmlContent(body)).toBe(false);
  });
});

describe('extractMessageEmailData', () => {
  test('a logged outbound email shows its recipients, sent time and html body', () => {
    const data = extractMessageEmailData(
      message({
        type: 'outbound_email',
        payload: {
          $schema: { type: 'object' },
          to: ['a@example.com', ' b@example.com '],
          from: 'Curvenote <notifications@example.com>',
          subject: '  Your submission  ',
          html: '<p>Hi</p>',
          sentAt: '2026-12-01T10:00:00.000Z',
        },
      }),
    );
    expect(data).toEqual({
      subject: 'Your submission',
      from: 'Curvenote <notifications@example.com>',
      to: 'a@example.com, b@example.com',
      date: '2026-12-01T10:00:00.000Z',
      body: '<p>Hi</p>',
    });
  });

  test('a logged outbound email with a single recipient shows it trimmed', () => {
    const data = extractMessageEmailData(
      message({
        type: 'outbound_email',
        payload: { $schema: { type: 'object' }, to: ' a@example.com ', subject: 'Hi' },
      }),
    );
    expect(data.to).toBe('a@example.com');
  });

  test('an outbound email missing fields uses the caller fallbacks and never shows [object Object]', () => {
    const data = extractMessageEmailData(
      message({ type: 'outbound_email', payload: { subject: { text: 'x' }, to: [] } }),
      { fallbackTo: 'Unknown', fallbackDate: 'Unknown', fallbackBody: 'Unknown' },
    );
    expect(data).toEqual({
      subject: 'No subject',
      from: 'Unknown',
      to: 'Unknown',
      date: 'Unknown',
      body: 'Unknown',
    });
  });

  test('an inbound email with structured results prefers the plain text body', () => {
    const data = extractMessageEmailData(
      message({
        type: 'inbound_email',
        payload: { subject: 'raw subject' },
        results: {
          $schema: { type: 'object' },
          from: 'editor@example.org',
          to: 'inbox@example.com',
          subject: 'Status update',
          receivedAt: '2026-12-02T08:30:00.000Z',
          plain: 'Accepted',
          html: '<p>Accepted</p>',
        },
      }),
    );
    expect(data).toEqual({
      subject: 'Status update',
      from: 'editor@example.org',
      to: 'inbox@example.com',
      date: '2026-12-02T08:30:00.000Z',
      body: 'Accepted',
    });
  });

  test('a legacy inbound email reads headers first, then the envelope, then the payload', () => {
    const data = extractMessageEmailData(
      message({
        type: 'inbound_email',
        payload: {
          subject: 'payload subject',
          from: 'payload@example.org',
          to: 'payload-to@example.com',
          plain: 'Body',
          html: '<p>Body</p>',
          headers: {
            subject: 'header subject',
            from: 'header@example.org',
            to: 'header-to@example.com',
            date: 'Tue, 1 Dec 2026 09:00:00 +0000',
          },
          envelope: { from: 'envelope@example.org', to: ['envelope-to@example.com'] },
        },
      }),
    );
    expect(data).toEqual({
      subject: 'header subject',
      from: 'header@example.org',
      to: 'header-to@example.com',
      date: 'Tue, 1 Dec 2026 09:00:00 +0000',
      body: 'Body',
    });
  });

  test('a legacy inbound email without headers reads the envelope before the payload', () => {
    const data = extractMessageEmailData(
      message({
        type: 'inbound_email',
        payload: {
          from: 'payload@example.org',
          to: 'payload-to@example.com',
          html: '<p>Body</p>',
          envelope: { from: 'envelope@example.org', to: ['envelope-to@example.com'] },
        },
      }),
    );
    expect(data).toMatchObject({
      from: 'envelope@example.org',
      to: 'envelope-to@example.com',
      body: '<p>Body</p>',
    });
  });

  test('another message type without a subject is titled by its id', () => {
    const data = extractMessageEmailData(message({ type: 'webhook', id: 'msg-42', payload: {} }), {
      fallbackBody: 'Unknown',
    });
    expect(data).toMatchObject({ subject: 'msg-42', from: 'Unknown', body: 'Unknown' });
  });
});

describe('extractInboundEmailValidationWarning', () => {
  test('is null for outbound email and for inbound email that passed validation', () => {
    expect(
      extractInboundEmailValidationWarning(
        message({ type: 'outbound_email', results: { isValid: false } }),
      ),
    ).toBeNull();
    expect(
      extractInboundEmailValidationWarning(
        message({
          type: 'inbound_email',
          results: { isValid: true, validation: { isValid: true } },
        }),
      ),
    ).toBeNull();
    expect(extractInboundEmailValidationWarning(message({ type: 'inbound_email' }))).toBeNull();
  });

  test('shows the nested validation reason first', () => {
    expect(
      extractInboundEmailValidationWarning(
        message({
          type: 'inbound_email',
          results: {
            isValid: false,
            reason: 'top-level reason',
            validation: { isValid: false, reason: '  Missing template markers  ' },
          },
        }),
      ),
    ).toEqual({ reason: 'Missing template markers' });
  });

  test('falls back to the top-level reason, then to a generic explanation', () => {
    expect(
      extractInboundEmailValidationWarning(
        message({ type: 'inbound_email', results: { isValid: false, reason: 'Unknown sender' } }),
      ),
    ).toEqual({ reason: 'Unknown sender' });
    expect(
      extractInboundEmailValidationWarning(
        message({ type: 'inbound_email', results: { validation: { isValid: false } } }),
      ),
    ).toEqual({
      reason: 'This message did not pass validation checks. See structured results for details.',
    });
  });
});
