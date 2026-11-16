// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import { PassThrough } from 'node:stream';
import { Suspense, type ReactNode } from 'react';
// eslint-disable-next-line import/no-extraneous-dependencies
import { renderToPipeableStream } from 'react-dom/server';
import { DeploymentProvider, type ClientDeploymentConfig } from '@curvenote/scms-core';
import type * as ReactRouter from 'react-router';
import { KnownJobTypes } from '@curvenote/scms-core';
import { WebVersionCreatedTimelineItem } from './WebVersionCreatedTimelineItem';
import type { LinkedJobsByWorkVersionId } from '../types';

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useFetcher: () => ({
      state: 'idle' as const,
      data: undefined,
      submit: () => {},
    }),
    useRevalidator: () => ({
      state: 'idle' as const,
      revalidate: () => {},
    }),
  };
});

const deploymentConfig = {
  workVersionPreviewUrl: 'https://preview.example',
} as ClientDeploymentConfig;

function renderHtml(node: ReactNode): Promise<string> {
  return new Promise((resolve, reject) => {
    let html = '';
    let settled = false;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(html);
    };

    const { pipe } = renderToPipeableStream(<Suspense fallback={null}>{node}</Suspense>, {
      onAllReady() {
        const sink = new PassThrough();
        sink.setEncoding('utf8');
        sink.on('data', (chunk: string) => {
          html += chunk;
        });
        sink.on('end', () => finish());
        sink.on('error', (error) => finish(error));
        pipe(sink);
      },
      onShellError(error) {
        finish(error);
      },
      onError(error) {
        finish(error);
      },
    });
  });
}

describe('WebVersionCreatedTimelineItem', () => {
  it('shows View when linked jobs reject but the MyST site and preview token are ready', async () => {
    const linkedJobs = Promise.reject(new Error('linked jobs failed'));
    void linkedJobs.catch(() => {});

    const html = await renderHtml(
      <DeploymentProvider config={deploymentConfig}>
        <WebVersionCreatedTimelineItem
          dateCreated="2026-09-23T10:00:00.000Z"
          dateModified="2026-09-23T10:05:00.000Z"
          workVersionId="wv-1"
          basePath="/app/works/work-1/details"
          previewSignature="tok"
          available
          showConversionJobs
          canRetry
          linkedJobsByWorkVersionIdPromise={linkedJobs}
        />
      </DeploymentProvider>,
    );

    expect(html).toContain('View');
    expect(html).toContain('https://preview.example/previews/wv-1?preview=tok');
    expect(html).toContain('Web Version Ready');
  });

  const failedJob: LinkedJobsByWorkVersionId = {
    'wv-1': [
      {
        id: 'job-1',
        status: 'FAILED',
        job_type: KnownJobTypes.CONVERTER_TASK,
        date_created: '2026-09-24T10:00:00.000Z',
        date_modified: '2026-09-24T10:01:00.000Z',
        isWebConversion: true,
        webError: 'Conversion broke',
      },
    ],
  };

  function renderWithJobs(opts: {
    available: boolean;
    showConversionJobs: boolean;
    canRetry?: boolean;
  }) {
    return renderHtml(
      <DeploymentProvider config={deploymentConfig}>
        <WebVersionCreatedTimelineItem
          dateCreated="2026-09-23T10:00:00.000Z"
          dateModified="2026-09-23T10:05:00.000Z"
          workVersionId="wv-1"
          basePath="/app/works/work-1/details"
          previewSignature={opts.available ? 'tok' : undefined}
          available={opts.available}
          showConversionJobs={opts.showConversionJobs}
          canRetry={opts.canRetry ?? true}
          linkedJobsByWorkVersionIdPromise={Promise.resolve(failedJob)}
        />
      </DeploymentProvider>,
    );
  }

  it('shows a failed conversion with Retry when conversion jobs are shown', async () => {
    const html = await renderWithJobs({ available: false, showConversionJobs: true });

    expect(html).toContain('failed');
    expect(html).toContain('Retry');
  });

  it("shows a failed conversion without Retry to a user who can't update the work", async () => {
    const html = await renderWithJobs({
      available: false,
      showConversionJobs: true,
      canRetry: false,
    });

    expect(html).toContain('failed');
    expect(html).not.toContain('Retry');
  });

  it('hides a failed conversion when only previewing and the site is not ready', async () => {
    const html = await renderWithJobs({ available: false, showConversionJobs: false });

    expect(html).not.toContain('Web Version');
    expect(html).not.toContain('Retry');
  });

  it('shows the ready site, not the failed retry, when only previewing', async () => {
    const html = await renderWithJobs({ available: true, showConversionJobs: false });

    expect(html).toContain('Web Version Ready');
    expect(html).toContain('https://preview.example/previews/wv-1?preview=tok');
    expect(html).not.toContain('Retry');
  });
});
