// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  peerRouteContext: vi.fn(),
  loadReceivingSite: vi.fn(),
  createScmsReceiver: vi.fn(),
}));

vi.mock('../routeContext.server.js', () => ({ peerRouteContext: mocks.peerRouteContext }));
vi.mock('./site.server.js', () => ({ loadReceivingSite: mocks.loadReceivingSite }));
vi.mock('./receiver.server.js', () => ({ createScmsReceiver: mocks.createScmsReceiver }));

const { answerReceiverRequest } = await import('./route.server.js');

const URL = 'https://scms.example/v1/peer/submission-receiver/submissions';
const ctx = { $config: {} };
const site = { name: 'test-recv', workflow: {} };

describe('answerReceiverRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.peerRouteContext.mockResolvedValue(ctx);
    mocks.loadReceivingSite.mockResolvedValue(site);
  });

  test('with no receiving site it answers 404 and builds no receiver', async () => {
    mocks.loadReceivingSite.mockResolvedValue(null);
    const response = await answerReceiverRequest(new Request(URL, { method: 'POST' }));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'not-found' });
    expect(mocks.createScmsReceiver).not.toHaveBeenCalled();
  });

  test('without signing keys it answers 503 not-configured', async () => {
    mocks.createScmsReceiver.mockReturnValue(null);
    const response = await answerReceiverRequest(new Request(URL, { method: 'POST' }));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: 'not-configured' });
  });

  test("the receiving site's receiver answers the request", async () => {
    const answer = Response.json({ bId: 'b_1', status: 'received' }, { status: 202 });
    const handle = vi.fn(async () => answer);
    mocks.createScmsReceiver.mockReturnValue({ handle });
    const request = new Request(URL, { method: 'POST' });
    const response = await answerReceiverRequest(request);
    expect(response).toBe(answer);
    expect(mocks.createScmsReceiver).toHaveBeenCalledWith(ctx, site);
    expect(handle).toHaveBeenCalledWith(request);
  });
});
