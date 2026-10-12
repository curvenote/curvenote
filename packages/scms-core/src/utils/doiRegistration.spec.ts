// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import {
  DOI_DEPOSIT_STATUS,
  DOI_REGISTRATION_STATUS,
  LIVE_DOI_BLOCKS_UNPUBLISH_SHORT,
  LIVE_DOI_REGISTRATION_STATUSES,
  hasOtherPublishedVersion,
  liveDoiBlocksUnpublish,
  resolveSiteWorkDoi,
} from './doiRegistration.js';

describe('DOI registration constants', () => {
  test('registration status matches the values documented on DoiRegistration.status', () => {
    expect(Object.values(DOI_REGISTRATION_STATUS)).toEqual([
      'DRAFT',
      'SUBMITTING',
      'REGISTERED',
      'FAILED',
    ]);
  });

  test('deposit status matches the values documented on DoiDeposit.status', () => {
    expect(Object.values(DOI_DEPOSIT_STATUS)).toEqual(['PENDING', 'QUEUED', 'SUCCEEDED', 'FAILED']);
  });
});

describe('resolveSiteWorkDoi', () => {
  test('the registered submission DOI wins over both work DOIs', () => {
    expect(
      resolveSiteWorkDoi({
        submission: '10.62329/cn-a',
        workVersion: '10.5555/work-a',
        work: '10.5555/work-b',
      }),
    ).toBe('10.62329/cn-a');
  });

  test('falls back to the work version DOI, then the work DOI', () => {
    expect(
      resolveSiteWorkDoi({ submission: null, workVersion: '10.5555/work-a', work: '10.5555/b' }),
    ).toBe('10.5555/work-a');
    expect(resolveSiteWorkDoi({ submission: null, workVersion: null, work: '10.5555/b' })).toBe(
      '10.5555/b',
    );
  });

  test('normalises the absence of every source to undefined', () => {
    expect(resolveSiteWorkDoi({ submission: null, workVersion: null, work: null })).toBeUndefined();
    expect(resolveSiteWorkDoi({ submission: null, workVersion: null })).toBeUndefined();
  });
});

describe('live DOI registrations', () => {
  test('a DOI is live while it is registered or being registered', () => {
    expect([...LIVE_DOI_REGISTRATION_STATUSES].sort()).toEqual(['REGISTERED', 'SUBMITTING']);
  });

  test('the refusal names the DOI that would stop resolving', () => {
    expect(liveDoiBlocksUnpublish('10.62329/abc12')).toContain('the DOI 10.62329/abc12');
  });

  test('block messages are plain ASCII so an HTTP status text carries them intact', () => {
    for (const message of [
      liveDoiBlocksUnpublish('10.62329/abc12'),
      LIVE_DOI_BLOCKS_UNPUBLISH_SHORT,
    ]) {
      expect(message).toMatch(/^[\x20-\x7E]+$/);
    }
  });
});

describe('hasOtherPublishedVersion', () => {
  const v2 = { id: 'v2', status: 'PUBLISHED', transition: null };

  test('another published version keeps the DOI resolving', () => {
    expect(
      hasOtherPublishedVersion([v2, { id: 'v1', status: 'PUBLISHED', transition: null }], 'v2'),
    ).toBe(true);
  });

  test('the version being taken offline does not count', () => {
    expect(hasOtherPublishedVersion([v2, { id: 'v1', status: 'UNPUBLISHED' }], 'v2')).toBe(false);
  });

  test('a published version already being taken offline does not count', () => {
    const v1Unpublishing = {
      id: 'v1',
      status: 'PUBLISHED',
      transition: { targetStateName: 'UNPUBLISHED' },
    };

    expect(hasOtherPublishedVersion([v2, v1Unpublishing], 'v2')).toBe(false);
  });
});
