// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withApiBaseUrl, withBaseUrl } from '@curvenote/scms-core/server';

const mocks = vi.hoisted(() => ({
  getConfig: vi.fn(),
  findUnique: vi.fn(),
  onJobTerminal: vi.fn(),
}));

vi.mock('../../../app-config.server.js', () => ({ getConfig: mocks.getConfig }));
vi.mock('../../context.server.js', () => ({
  getUserById: vi.fn(),
  withContext: vi.fn(async ({ request }: { request: Request }) => ({
    request,
    // a queue run reads api.machineTokenFormats.inProcess from the context's config
    $config: { api: {} },
    asBaseUrl: withBaseUrl(request),
    asApiUrl: withApiBaseUrl(request),
  })),
}));
vi.mock('../../prisma.server.js', () => ({
  getPrismaClient: async () => ({ job: { findUnique: mocks.findUnique } }),
}));
vi.mock('../../db.server.js', () => ({ createWorkActivity: vi.fn() }));
vi.mock('../../storage/index.js', () => ({ StorageBackend: class {} }));
vi.mock('../handlers/index.js', () => ({
  getHandlers: (extensionJobs: { jobType: string; handler: unknown }[]) =>
    Object.fromEntries(extensionJobs.map((job) => [job.jobType, job.handler])),
}));
vi.mock('./onJobTerminal.server.js', () => ({ onJobTerminal: mocks.onJobTerminal }));

import { runHandler } from './runHandler.server.js';

type Links = { app: string; api: string };

async function linksBuiltByAQueueJob(): Promise<Links> {
  let links: Links | undefined;
  const handler = vi.fn(async (ctx: any) => {
    links = { app: ctx.asBaseUrl('/app/works/w1'), api: ctx.asApiUrl('/works/w1') };
    return { id: 'job-1', status: 'COMPLETED' };
  });
  await runHandler('job-1', {
    handshakeJob: { jobId: 'job-1', jobType: 'TEST_JOB' },
    extensionJobs: [{ jobType: 'TEST_JOB', handler }],
  });
  if (!links) {
    throw new Error('the handler did not run');
  }
  return links;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  mocks.findUnique.mockResolvedValue({
    id: 'job-1',
    job_type: 'TEST_JOB',
    status: 'QUEUED',
    payload: {},
    invoked_by_id: null,
    activity_type: null,
  });
});

describe('runHandler: the context of a job run from the queue', () => {
  it("builds links on the app's configured address, not on localhost", async () => {
    mocks.getConfig.mockResolvedValue({ app: { adminUrl: 'https://scms.test' } });

    const links = await linksBuiltByAQueueJob();

    expect(links).toEqual({
      app: 'https://scms.test/app/works/w1',
      api: 'https://scms.test/v1/works/w1',
    });
  });

  it('keeps the port of the configured address and ignores its trailing slash', async () => {
    mocks.getConfig.mockResolvedValue({ app: { adminUrl: 'http://localhost:3031/' } });

    const links = await linksBuiltByAQueueJob();

    expect(links.app).toBe('http://localhost:3031/app/works/w1');
  });

  it.each([
    ['is not a URL', { app: { adminUrl: 'not a url' } }],
    ['is missing', {}],
  ])('still runs the job when the configured address %s', async (_case, config) => {
    mocks.getConfig.mockResolvedValue(config);

    const links = await linksBuiltByAQueueJob();

    expect(links.app).toBe('http://localhost/app/works/w1');
    expect(mocks.onJobTerminal).toHaveBeenCalledWith('job-1', 'COMPLETED');
  });
});
