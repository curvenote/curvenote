// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const posthog = vi.hoisted(() => ({
  captureImmediate: vi.fn(),
  constructed: vi.fn(),
  waitUntil: vi.fn(),
}));

vi.mock('@vercel/functions', () => ({ waitUntil: posthog.waitUntil }));

vi.mock('posthog-node', () => ({
  PostHog: class {
    constructor(...args: unknown[]) {
      posthog.constructed(...args);
    }
    captureImmediate = posthog.captureImmediate;
  },
}));

import { captureServerEvent } from './posthog.server.js';

const config = (posthogConfig?: Record<string, unknown>) =>
  ({ analytics: posthogConfig ? { posthog: posthogConfig } : undefined }) as any;

beforeEach(() => {
  vi.clearAllMocks();
  posthog.captureImmediate.mockResolvedValue(undefined);
});

describe('captureServerEvent', () => {
  it('does nothing without a project token', async () => {
    await captureServerEvent(config(), { distinctId: 'u1', event: 'e' });
    await captureServerEvent(config({ apiHost: 'https://x' }), { distinctId: 'u1', event: 'e' });
    expect(posthog.captureImmediate).not.toHaveBeenCalled();
  });

  it('sends the event with app and environment from config', async () => {
    await captureServerEvent(
      config({
        projectToken: 'phc_test',
        apiHost: 'https://pluto.example',
        apiName: 'scms-api',
        environment: 'staging',
      }),
      { distinctId: 'u1', event: 'doi_registration_attempted', properties: { deposit_id: 'd1' } },
    );
    expect(posthog.captureImmediate).toHaveBeenCalledWith({
      distinctId: 'u1',
      event: 'doi_registration_attempted',
      properties: { deposit_id: 'd1', app: 'scms-api', environment: 'staging' },
    });
  });

  it('defaults app to scms-api and omits environment when unset', async () => {
    await captureServerEvent(config({ projectToken: 'phc_test' }), {
      distinctId: 'u1',
      event: 'e',
    });
    expect(posthog.captureImmediate).toHaveBeenCalledWith({
      distinctId: 'u1',
      event: 'e',
      properties: { app: 'scms-api' },
    });
  });

  it('hands the send to waitUntil and returns at once in background mode', async () => {
    let finish!: () => void;
    posthog.captureImmediate.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await captureServerEvent(
      config({ projectToken: 'phc_test' }),
      { distinctId: 'u1', event: 'e' },
      { background: true },
    );
    expect(posthog.waitUntil).toHaveBeenCalledTimes(1);
    finish();
    await posthog.waitUntil.mock.calls[0][0];
  });

  it('does not throw when PostHog fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    posthog.captureImmediate.mockRejectedValue(new Error('network down'));
    await expect(
      captureServerEvent(config({ projectToken: 'phc_test' }), { distinctId: 'u1', event: 'e' }),
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('does not wait for a PostHog that never answers', async () => {
    vi.useFakeTimers();
    posthog.captureImmediate.mockReturnValue(new Promise(() => {}));
    const done = captureServerEvent(config({ projectToken: 'phc_test' }), {
      distinctId: 'u1',
      event: 'e',
    });
    await vi.advanceTimersByTimeAsync(3500);
    await expect(done).resolves.toBeUndefined();
    vi.useRealTimers();
  });
});
