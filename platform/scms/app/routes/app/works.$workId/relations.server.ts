import { works } from '@curvenote/scms-server';
import type { SecureContext } from '@curvenote/scms-server';

type WorkRelationView = Awaited<ReturnType<typeof works.dbGetWorkRelations>>[number];

/** A work's relation as its timeline shows it, read from this work's end. */
export type WorkRelationTimelineRow = WorkRelationView & {
  other: WorkRelationView['other'] & {
    /** Whether the viewer can open the other work in the app, not only see it published. */
    canOpen: boolean;
  };
};

/**
 * The work's relations for its timeline. An edge has no visibility of its own: it shows only to
 * someone who can see the works at both ends (`works.dbWorksVisibleToUser`, a placeholder rule).
 * That includes this work, though anyone on its page can already read it. An identifier end, a
 * DOI for a work we don't host, is public.
 */
export async function loadWorkRelationsForTimeline(
  ctx: SecureContext,
  workId: string,
): Promise<WorkRelationTimelineRow[]> {
  const relations = await works.dbGetWorkRelations(workId);
  if (relations.length === 0) return [];
  const otherWorkIds = relations.flatMap(({ other }) => (other.workId ? [other.workId] : []));
  const visible = await works.dbWorksVisibleToUser(ctx.user, [workId, ...otherWorkIds]);
  if (!visible.has(workId)) return [];
  return relations
    .filter(({ other }) => !other.workId || visible.has(other.workId))
    .map((relation) => ({
      ...relation,
      other: {
        ...relation.other,
        canOpen: !!relation.other.workId && visible.get(relation.other.workId) === 'read',
      },
    }));
}
