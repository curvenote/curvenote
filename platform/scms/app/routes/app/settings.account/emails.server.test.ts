/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { EMAIL_INTENTS, confirmingOff } from './emails.server';

const on = { app: { emailVerification: { enabled: true } } };
const off = { app: { emailVerification: { enabled: false } } };

describe('confirmingOff', () => {
  it('refuses adding, confirming and proving an address while confirming addresses is off', () => {
    for (const intent of [
      'email-add',
      'verify-email-send',
      'verify-email-confirm',
      'email-prove-send',
      'email-prove',
    ]) {
      expect(confirmingOff(off, intent)).toBe(true);
      expect(confirmingOff({}, intent)).toBe(true);
      expect(confirmingOff(on, intent)).toBe(false);
    }
  });

  it('still lets an address be made primary or removed', () => {
    expect(confirmingOff(off, 'email-make-primary')).toBe(false);
    expect(confirmingOff(off, 'email-remove')).toBe(false);
  });

  it('covers every intent of the section', () => {
    expect(EMAIL_INTENTS.filter((intent) => confirmingOff(off, intent))).toHaveLength(5);
  });
});
