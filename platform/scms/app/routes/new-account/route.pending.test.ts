/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { withContext, completeAgreementStep } = vi.hoisted(() => ({
  withContext: vi.fn(),
  completeAgreementStep: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({ withContext }));
vi.mock('@curvenote/scms-core', () => ({
  primitives: {},
  ui: {},
  useDeploymentConfig: vi.fn(),
  formatAuthProviderDisplayName: vi.fn(),
}));
vi.mock('./actionHelpers.server', () => ({
  completeAgreementStep,
  completeDataCollectionStep: vi.fn(),
  revertDataCollectionStep: vi.fn(),
  updateLinkProvidersStep: vi.fn(),
  updateSkipLinkProvidersStep: vi.fn(),
  completeSignup: vi.fn(),
  setNextStep: vi.fn(),
  checkAccountsLinkedStatus: vi.fn(),
}));

import { action } from './route.pending';

function agreementRequest() {
  const body = new FormData();
  body.set('intent', 'complete-agreement');
  return {
    request: new Request('http://localhost/new-account/pending', { method: 'POST', body }),
    params: {},
    context: {},
  } as any;
}

function contextFor(user: { pending: boolean; ready_for_approval?: boolean }) {
  return { user: { id: 'user-1', ...user }, $config: { app: { signup: { steps: [] } } } };
}

async function thrownRedirect(promise: Promise<unknown>) {
  const thrown = await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(thrown).toBeInstanceOf(Response);
  return (thrown as Response).headers.get('Location');
}

describe('new-account/pending action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('records a step for a user who is still signing up', async () => {
    withContext.mockResolvedValue(contextFor({ pending: true }));
    await action(agreementRequest());
    expect(completeAgreementStep).toHaveBeenCalledOnce();
  });

  it('sends a user who finished signing up to /app and records nothing', async () => {
    withContext.mockResolvedValue(contextFor({ pending: false }));
    expect(await thrownRedirect(action(agreementRequest()))).toBe('/app');
    expect(completeAgreementStep).not.toHaveBeenCalled();
  });

  it('sends a user awaiting approval to /awaiting-approval and records nothing', async () => {
    withContext.mockResolvedValue(contextFor({ pending: true, ready_for_approval: true }));
    expect(await thrownRedirect(action(agreementRequest()))).toBe('/awaiting-approval');
    expect(completeAgreementStep).not.toHaveBeenCalled();
  });
});
