import { work as workScope } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../prisma.server.js';
import { userHasWorkScope } from '../../scopes.helpers.server.js';

type Viewer = Parameters<typeof userHasWorkScope>[0];

/** Why a work is visible: the viewer can read it in the app, or it is published publicly. */
export type WorkVisibility = 'read' | 'published';

/**
 * Which of these works the viewer can see, for showing things that point at them (such as a
 * relation on another work's timeline). A placeholder rule, kept in one place so it can change:
 * a work is visible to someone with `work:read` on it, or to anyone once one of its versions is
 * published on a public site that isn't external, as the relations API and the DOI resolver count it.
 * @returns the visible works, each with why: only a `read` work opens in the app
 */
export async function dbWorksVisibleToUser(
  viewer: Viewer,
  workIds: string[],
): Promise<Map<string, WorkVisibility>> {
  const visible = new Map<string, WorkVisibility>();
  const rest: string[] = [];
  for (const id of new Set(workIds)) {
    if (userHasWorkScope(viewer, workScope.id.read, id)) visible.set(id, 'read');
    else rest.push(id);
  }
  if (rest.length === 0) return visible;

  const prisma = await getPrismaClient();
  const published = await prisma.workVersion.findMany({
    where: {
      work_id: { in: rest },
      submissionVersions: {
        some: { status: 'PUBLISHED', submission: { site: { private: false, external: false } } },
      },
    },
    select: { work_id: true },
    distinct: ['work_id'],
  });
  for (const { work_id } of published) visible.set(work_id, 'published');
  return visible;
}
