/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import type { ClientExtensionCheckService } from './types.js';
import type { ServiceRunEntry } from './checkServiceRunSummaries.js';
import { checkSummaryRows, getCheckRows } from './checkRows.js';

function service(id: string, name: string) {
  return { id, name } as ClientExtensionCheckService;
}

function entry(kind: string): ServiceRunEntry {
  return {
    run: {
      id: `run-${kind}`,
      work_version_id: 'wv_v3',
      kind,
      date_created: '2026-10-07T20:10:00.000Z',
      date_modified: '2026-10-07T20:10:00.000Z',
      data: null,
      created_by_id: null,
    },
    workVersionId: 'wv_v3',
    versionNumber: 3,
    versionDateCreated: '2026-10-07T19:58:00.000Z',
  };
}

describe('getCheckRows', () => {
  it('lists every registered service, with no entry when it has not run on the version', () => {
    const rows = getCheckRows([service('integrity', 'Integrity'), service('refs', 'References')], {
      integrity: entry('integrity'),
    });

    expect(rows.map((row) => [row.id, row.entry?.run.kind ?? null])).toEqual([
      ['integrity', 'integrity'],
      ['refs', null],
    ]);
  });

  it('adds runs of unregistered kinds after the services, named by their kind', () => {
    const rows = getCheckRows([service('integrity', 'Integrity')], {
      integrity: entry('integrity'),
      'legacy-kind': entry('legacy-kind'),
    });

    expect(rows.map((row) => [row.id, row.name, row.service?.id ?? null])).toEqual([
      ['integrity', 'Integrity', 'integrity'],
      ['legacy-kind', 'legacy-kind', null],
    ]);
  });
});

describe('checkSummaryRows', () => {
  const v3 = { id: 'wv_v3', date_created: '2026-10-07T19:58:00.000Z' };

  it('lists the checks that ran on the version, registered or not, and leaves out the rest', () => {
    const rows = checkSummaryRows(
      v3,
      [entry('integrity').run, entry('legacy-kind').run],
      [service('integrity', 'Integrity'), service('refs', 'References')],
    );

    expect(rows.map((row) => [row.id, row.entry?.versionNumber])).toEqual([
      ['integrity', 1],
      ['legacy-kind', 1],
    ]);
  });

  it('leaves out a run that a retry superseded', () => {
    const superseded = { ...entry('integrity').run, retried: true };

    expect(checkSummaryRows(v3, [superseded], [service('integrity', 'Integrity')])).toEqual([]);
  });
});
