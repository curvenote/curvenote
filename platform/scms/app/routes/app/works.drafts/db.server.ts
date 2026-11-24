import { getPrismaClient, cdnWorkVersionSelect, dbListDraftWorkIds } from '@curvenote/scms-server';
import type { Prisma } from '@curvenote/scms-db';

/** Draft works per batch on the Drafts page; "Load more" fetches the next batch. */
export const DRAFT_WORKS_PAGE_SIZE = 25;

const draftWorkInclude = {
  submissions: {
    include: {
      site: true,
      slugs: true,
      collection: true,
      activity: {
        include: {
          activity_by: true,
        },
        orderBy: {
          date_created: 'desc',
        },
        take: 1,
      },
      versions: {
        include: {
          submission: {
            include: {
              site: true,
              collection: true,
            },
          },
          work_version: { select: cdnWorkVersionSelect },
        },
        orderBy: {
          date_created: 'desc',
        },
      },
    },
  },
  versions: {
    orderBy: {
      date_created: 'desc',
    },
  },
} satisfies Prisma.WorkInclude;

type DraftWorkDBO = Prisma.WorkGetPayload<{ include: typeof draftWorkInclude }>;

function toDraftWork(work: DraftWorkDBO) {
  const allVersionsAreDraft = work.versions.every((v) => v.draft);

  const draftKind = allVersionsAreDraft
    ? ('work_version_draft' as const)
    : ('submission_draft' as const);

  return {
    ...work,
    draftKind,
  };
}

/**
 * One batch of the works the Drafts page lists, newest first: the works My Works hides
 * (`draftWorkSql` in `@curvenote/scms-server` is the rule for both pages). `skip` is how many the
 * page already shows. Submissions are returned with all versions (including unfinished ones) so the
 * UI can show draft submission state.
 */
export async function dbGetDraftWorks(
  userId: string,
  { skip = 0, take = DRAFT_WORKS_PAGE_SIZE }: { skip?: number; take?: number } = {},
) {
  const ids = await dbListDraftWorkIds(userId, { skip, take: take + 1 });
  const hasMore = ids.length > take;
  const pageIds = ids.slice(0, take);
  const prisma = await getPrismaClient();
  const works = await prisma.work.findMany({
    where: { id: { in: pageIds } },
    include: draftWorkInclude,
  });
  const byId = new Map(works.map((work) => [work.id, work]));
  const items = pageIds.flatMap((id) => {
    const work = byId.get(id);
    return work ? [toDraftWork(work)] : [];
  });
  return { items, nextSkip: hasMore ? skip + take : undefined };
}

export type DraftWorkItem = ReturnType<typeof toDraftWork>;
