import { expect, test } from 'bun:test';
import { counterpart, isPeerIntegration, pingPath } from '../src/contract.js';

test('the receiver answers pings at its own integration path', () => {
  expect(pingPath('submission-receiver')).toBe('/v1/peer/submission-receiver/ping');
});

test('a receiver checks its callers as senders, and the other way round', () => {
  expect(counterpart('submission-receiver')).toBe('submission-sender');
  expect(counterpart('submission-sender')).toBe('submission-receiver');
});

test('only the two integration names are integrations', () => {
  expect(isPeerIntegration('submission-sender')).toBe(true);
  expect(isPeerIntegration('jobs')).toBe(false);
});
