/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import type { ClientExtensionCheckService } from '@curvenote/scms-core';
import type { ServiceRunEntry } from './checkServiceRunSummaries';
import { getCheckRows } from './checkRows';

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
