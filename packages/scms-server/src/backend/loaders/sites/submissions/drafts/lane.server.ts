import type { Prisma } from '@curvenote/scms-db';
import type { FormDraft } from './access.server.js';

type DraftLane = 'new-work' | 'new-version' | 'confirmed';

export function draftLane(
  draft: Pick<FormDraft, 'workVersionDraft' | 'workConfirmedVersions'>,
): DraftLane {
  if (!draft.workVersionDraft) {
    return 'confirmed';
  }
  if (draft.workConfirmedVersions > 0) {
    return 'new-version';
  }
  return 'new-work';
}

export const workVersionLaneSelect = {
  draft: true,
  work: { select: { _count: { select: { versions: { where: { draft: false } } } } } },
} as const satisfies Prisma.WorkVersionSelect;

type LaneRow = { draft: boolean; work: { _count: { versions: number } } };

export function workVersionLane(workVersion: LaneRow): DraftLane {
  return draftLane({
    workVersionDraft: workVersion.draft,
    workConfirmedVersions: workVersion.work._count.versions,
  });
}

export const newWorkLaneWhere = {
  draft: true,
  work: { versions: { none: { draft: false } } },
} as const satisfies Prisma.WorkVersionWhereInput;
