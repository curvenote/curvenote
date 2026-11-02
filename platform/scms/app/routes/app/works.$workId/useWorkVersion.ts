import { useRouteLoaderData } from 'react-router';
import { buildWorkVersionNumberByIdMap } from '@curvenote/scms-core';
import type { loader as workLayoutLoader } from './route';
import type { WorkVersionForDetailsClient } from './types';

type WorkVersionLookup = {
  workVersion?: WorkVersionForDetailsClient;
  versionNumber?: number;
  workVersionNumberById: Record<string, number>;
};

export function useWorkVersion(workVersionId: string): WorkVersionLookup {
  const layout = useRouteLoaderData<typeof workLayoutLoader>('routes/app/works.$workId/route');
  const versions = layout?.versions ?? [];
  const workVersionNumberById = buildWorkVersionNumberByIdMap(
    versions.filter((version) => !version.draft),
  );
  return {
    workVersion: versions.find((version) => version.id === workVersionId),
    versionNumber: workVersionNumberById[workVersionId],
    workVersionNumberById,
  };
}
