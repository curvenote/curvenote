// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { draftLane, workVersionLane } from './lane.server.js';

describe('draftLane', () => {
  test('a draft work version of a work with no confirmed version is a new work', () => {
    expect(draftLane({ workVersionDraft: true, workConfirmedVersions: 0 })).toBe('new-work');
  });

  test('a draft work version of a work with a confirmed version is a new version', () => {
    expect(draftLane({ workVersionDraft: true, workConfirmedVersions: 1 })).toBe('new-version');
  });

  test('a confirmed work version is confirmed', () => {
    expect(draftLane({ workVersionDraft: false, workConfirmedVersions: 1 })).toBe('confirmed');
  });
});

describe('workVersionLane', () => {
  test('reads the lane of a work version read with its finished-version count', () => {
    const workVersion = { draft: true, work: { _count: { versions: 1 } } };
    expect(workVersionLane(workVersion)).toBe('new-version');
  });
});
