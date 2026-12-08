import { expect, test } from 'bun:test';
import { retryDelay, trySend } from '../src/send.js';

test('retryDelay gives the wait after each attempt', () => {
  expect(retryDelay(1)).toBe(1_000);
  expect(retryDelay(4)).toBe(120_000);
});

test('retryDelay is null after the fifth attempt or before any', () => {
  expect(retryDelay(5)).toBeNull();
  expect(retryDelay(0)).toBeNull();
  expect(retryDelay(-1)).toBeNull();
});

test('trySend returns the transport response', async () => {
  const response = new Response('ok');
  const result = await trySend(async () => response, new Request('https://a.example'));
  expect(result).toBe(response);
});

test('trySend returns null when the transport throws', async () => {
  const result = await trySend(async () => {
    throw new Error('down');
  }, new Request('https://a.example'));
  expect(result).toBeNull();
});
