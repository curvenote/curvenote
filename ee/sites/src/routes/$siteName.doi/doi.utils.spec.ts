// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import {
  exampleDoi,
  methodLabel,
  registrationFooterAction,
  resetConfirmDescription,
  statusPresentation,
} from './doi.utils.js';

describe('statusPresentation', () => {
  test.each([
    ['PENDING_ROLE', 'Waiting for Crossref role', 'orange'],
    ['ACTIVE', 'Active', 'green'],
  ])('%s', (status, label, variant) => {
    expect(statusPresentation(status)).toMatchObject({ label, variant });
  });

  test('falls back to a secondary badge for a status it does not know', () => {
    expect(statusPresentation('SOMETHING_NEW')).toMatchObject({
      label: 'SOMETHING_NEW',
      variant: 'secondary',
    });
  });
});

describe('methodLabel', () => {
  test('names both modes as the design does', () => {
    expect(methodLabel('CURVENOTE_PREFIX')).toBe('Curvenote-managed');
    expect(methodLabel('CUSTOM_PREFIX')).toBe('Organization-managed');
  });
});

describe('exampleDoi', () => {
  test('puts the sample suffix under the prefix', () => {
    expect(exampleDoi('10.62329')).toBe('10.62329/kfmr3846');
  });
});

describe('resetConfirmDescription', () => {
  test('names the journal it removes and the kinds left without one', () => {
    expect(
      resetConfirmDescription({
        siteTitle: 'Curve Space',
        journalTitle: 'Elemental Microscopy',
        journalKinds: ['Article', 'Review'],
      }),
    ).toBe(
      '"Curve Space" goes back to the first-time setup. This removes the DOI setup and the journal "Elemental Microscopy". You can set the journal up again afterwards. Eligible Submission Kinds are kept, but Article, Review will need a journal again. Reset only works while the Site has no DOIs at Crossref or being registered.',
    );
  });

  test('leaves out the journal when the Site has none', () => {
    expect(resetConfirmDescription({ siteTitle: 'Curve Space', journalKinds: [] })).toBe(
      '"Curve Space" goes back to the first-time setup. This removes the DOI setup. Eligible Submission Kinds are kept. Reset only works while the Site has no DOIs at Crossref or being registered.',
    );
  });
});

describe('registrationFooterAction', () => {
  test.each([
    ['CURVENOTE_PREFIX', null, false, 'reset'],
    ['CUSTOM_PREFIX', null, false, 'reset'],
    ['CUSTOM_PREFIX', 'elms', false, 'support'],
    ['CURVENOTE_PREFIX', null, true, null],
    ['CUSTOM_PREFIX', 'elms', true, null],
  ])('%s with role %s, system admin %s: %s', (mode, role, canManageDoiRoles, expected) => {
    expect(registrationFooterAction({ mode, role }, canManageDoiRoles)).toBe(expected);
  });
});
