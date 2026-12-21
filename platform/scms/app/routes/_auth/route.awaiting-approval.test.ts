/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { withContext } = vi.hoisted(() => ({ withContext: vi.fn() }));

vi.mock('@curvenote/scms-server', () => ({ withContext }));
vi.mock('@curvenote/scms-core', () => ({
  useDeploymentConfig: vi.fn(),
  getBrandingFromMetaMatches: vi.fn(),
  joinPageTitle: vi.fn(),
  ui: {},
}));

import { loader } from './route.awaiting-approval';

function loaderArgs() {
  return {
    request: new Request('http://localhost/awaiting-approval'),
    params: {},
    context: {},
  } as any;
}

function contextFor(user?: { pending: boolean; ready_for_approval?: boolean }) {
  return {
    user: user && {
      id: 'user-1',
      email: 'user@example.com',
      display_name: 'Test User',
      data: {},
      ...user,
    },
  };
}

async function thrownRedirect(promise: Promise<unknown>) {
  const thrown = await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(thrown).toBeInstanceOf(Response);
  return (thrown as Response).headers.get('Location');
}

describe('awaiting-approval loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends a signed-out user to /login', async () => {
    withContext.mockResolvedValue(contextFor());
    expect(await thrownRedirect(loader(loaderArgs()))).toBe('/login');
  });

  it('sends an active user to /app', async () => {
    withContext.mockResolvedValue(contextFor({ pending: false, ready_for_approval: false }));
    expect(await thrownRedirect(loader(loaderArgs()))).toBe('/app');
  });

  it('sends a user still completing signup to /new-account/pending', async () => {
    withContext.mockResolvedValue(contextFor({ pending: true, ready_for_approval: false }));
    expect(await thrownRedirect(loader(loaderArgs()))).toBe('/new-account/pending');
  });

  it('shows the waiting page to a pending user ready for approval', async () => {
    withContext.mockResolvedValue(contextFor({ pending: true, ready_for_approval: true }));
    const result = (await loader(loaderArgs())) as any;
    expect(result.user.id).toBe('user-1');
  });

  it('keeps a non-pending user ready for approval on the waiting page', async () => {
    withContext.mockResolvedValue(contextFor({ pending: false, ready_for_approval: true }));
    const result = (await loader(loaderArgs())) as any;
    expect(result.user.id).toBe('user-1');
  });
});
