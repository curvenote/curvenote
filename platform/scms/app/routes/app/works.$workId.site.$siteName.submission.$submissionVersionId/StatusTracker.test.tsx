/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatDate } from '@curvenote/scms-core';
import { StatusTracker } from './StatusTracker';

const date = '2026-11-25T09:00:00.000Z';

describe('StatusTracker', () => {
  it('puts the sub-status before the date of the current stop', () => {
    const html = renderToStaticMarkup(
      <StatusTracker
        stops={[
          {
            key: 'screening',
            label: 'Screening',
            state: 'current',
            date,
            subStatus: 'In progress',
          },
        ]}
      />,
    );

    expect(html).toContain(`In progress · Since ${formatDate(date)}`);
  });

  it('shows only the date when a stop has no sub-status', () => {
    const html = renderToStaticMarkup(
      <StatusTracker stops={[{ key: 'submitted', label: 'Submitted', state: 'done', date }]} />,
    );

    expect(html).toContain(`>${formatDate(date)}<`);
  });

  it('shows only the name of a stop not reached yet', () => {
    const html = renderToStaticMarkup(
      <StatusTracker stops={[{ key: 'posted', label: 'Posted', state: 'upcoming' }]} />,
    );

    expect(html.replace(/<[^>]+>/g, '')).toBe('Posted');
  });
});
