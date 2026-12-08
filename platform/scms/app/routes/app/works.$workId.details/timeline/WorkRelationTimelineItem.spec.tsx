// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { PassThrough } from 'node:stream';
import { Suspense, type ReactNode } from 'react';
// eslint-disable-next-line import/no-extraneous-dependencies
import { renderToPipeableStream } from 'react-dom/server';
import { WorkRelationTimelineItem } from './WorkRelationTimelineItem';
import type { WorkRelationTimelineRow } from '../../works.$workId/relations.server';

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

function relationWithIdentifier(
  identifierType: string,
  identifier: string,
): WorkRelationTimelineRow {
  return {
    id: 'rel-1',
    type: 'references',
    date_created: '2026-11-30T10:00:00.000Z',
    end: 'from',
    workVersionId: 'wv-1',
    other: {
      workId: null,
      title: null,
      identifier,
      identifierType,
      versionNumber: null,
      latestVersionNumber: null,
      canOpen: false,
    },
    created_by: { display_name: 'ETL' },
  };
}

describe('WorkRelationTimelineItem', () => {
  it('links an http uri identifier to itself', async () => {
    const html = await renderHtml(
      <WorkRelationTimelineItem
        relation={relationWithIdentifier('uri', 'https://example.org/a')}
      />,
    );
    expect(html).toContain('href="https://example.org/a"');
  });

  it('renders a javascript: uri identifier as text, never as href', async () => {
    const html = await renderHtml(
      <WorkRelationTimelineItem
        relation={relationWithIdentifier('uri', 'javascript:alert(document.domain)')}
      />,
    );
    expect(html).not.toContain('href');
    expect(html).toContain('javascript:alert(document.domain)');
  });

  it('links a doi identifier to doi.org', async () => {
    const html = await renderHtml(
      <WorkRelationTimelineItem relation={relationWithIdentifier('doi', '10.1234/a')} />,
    );
    expect(html).toContain('href="https://doi.org/10.1234/a"');
  });
});
