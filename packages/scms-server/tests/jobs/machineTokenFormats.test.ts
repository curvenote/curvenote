/**
 * `api.machineTokenFormats` says which token each machine flow mints. Every flow reads
 * `legacy` unless set.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobRegistration } from '@curvenote/scms-core';
import {
  cronTokenFormat,
  jobTokenFormat,
  queueMessageFormat,
  resetMachineTokenFormatWarnings,
} from '../../src/backend/jobs/profiles/index.js';
import { testConfig } from '../../src/testing/index.js';

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetMachineTokenFormatWarnings();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  warn.mockRestore();
});

const withFormats = (machineTokenFormats: unknown) =>
  testConfig({ api: { machineTokenFormats } as any });

describe('machine token formats', () => {
  it('defaults are legacy for queue, cron and every job type', () => {
    for (const config of [testConfig(), withFormats({}), withFormats({ jobs: {} })]) {
      expect(queueMessageFormat(config)).toBe('legacy');
      expect(cronTokenFormat(config)).toBe('legacy');
      for (const type of ['CONVERTER_TASK', 'CHECK', 'PUBLISH', 'TEST_WORKER']) {
        expect(jobTokenFormat(config, type)).toBe('legacy');
      }
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('scoped and stamp are read', () => {
    const config = withFormats({
      queue: 'stamp',
      cron: 'scoped',
      jobs: { CONVERTER_TASK: 'scoped', CHECK: 'legacy' },
    });
    expect(queueMessageFormat(config)).toBe('stamp');
    expect(cronTokenFormat(config)).toBe('scoped');
    expect(jobTokenFormat(config, 'CONVERTER_TASK')).toBe('scoped');
    expect(jobTokenFormat(config, 'CHECK')).toBe('legacy');
  });

  it('an extension job type with a profile reads scoped', () => {
    const jobs: JobRegistration[] = [
      {
        jobType: 'TEST_WORKER',
        handler: async () => undefined,
        tokenProfile: {
          jobType: 'TEST_WORKER',
          client: 'test-worker-service',
          ttlSeconds: 600,
          renewable: false,
          details: (job) => [{ type: 'job', id: job.id, actions: ['update'] }],
        },
      },
    ];
    const config = withFormats({ jobs: { TEST_WORKER: 'scoped' } });
    expect(jobTokenFormat(config, 'TEST_WORKER', jobs)).toBe('scoped');
    expect(jobTokenFormat(config, 'TEST_WORKER')).toBe('legacy');
  });

  it('unknown values read as legacy', () => {
    const config = withFormats({
      queue: 'scoped',
      cron: 'stamp',
      jobs: { CONVERTER_TASK: 'yes', CHECK: true },
    });
    expect(queueMessageFormat(config)).toBe('legacy');
    expect(cronTokenFormat(config)).toBe('legacy');
    expect(jobTokenFormat(config, 'CONVERTER_TASK')).toBe('legacy');
    expect(jobTokenFormat(config, 'CHECK')).toBe('legacy');
    expect(queueMessageFormat(withFormats('stamp'))).toBe('legacy');
    expect(jobTokenFormat(withFormats({ jobs: ['scoped'] }), '0')).toBe('legacy');
  });

  it('scoped for a type without a profile reads legacy and warns once', () => {
    const config = withFormats({ jobs: { PUBLISH: 'scoped', LOOPBACK: 'scoped' } });
    expect(jobTokenFormat(config, 'PUBLISH')).toBe('legacy');
    expect(jobTokenFormat(config, 'PUBLISH')).toBe('legacy');
    expect(jobTokenFormat(config, 'LOOPBACK')).toBe('legacy');
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[0].join(' '))).toContain('PUBLISH');
    expect(String(warn.mock.calls[1].join(' '))).toContain('LOOPBACK');
  });
});
