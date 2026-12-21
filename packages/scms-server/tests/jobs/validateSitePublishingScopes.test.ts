/* eslint-disable import/no-extraneous-dependencies */
/**
 * a queued publishing job acts for its invoking user, and an inactive account (disabled,
 * pending or waiting for approval) acts for no one: the job is refused before any scope check.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { caught, makeUser } from '../../src/testing/index.js';
import { validateSitePublishingScopes } from '../../src/backend/jobs/handlers/utils.server.js';

const spies: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  spies.push(vi.spyOn(console, 'warn').mockImplementation(() => undefined));
});
afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

describe('validateSitePublishingScopes for a queued job', () => {
  test.each([
    ['disabled', { disabled: true }],
    ['pending', { pending: true }],
    ['waiting for approval', { ready_for_approval: true }],
  ])('a %s invoker is refused with 401 naming the state', async (state, flags) => {
    const ctx = { $queueJob: { jobId: 'job-1' }, user: makeUser(flags) } as any;
    const thrown = await caught(() => validateSitePublishingScopes(ctx, 'sv-1'));
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(401);
    expect(await (thrown as Response).text()).toContain(`account is ${state}`);
  });
});
