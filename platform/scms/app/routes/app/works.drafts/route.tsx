import type { Route } from './+types/route';
import { withAppScopedContext } from '@curvenote/scms-server';
import {
  scopes,
  MainWrapper,
  PageFrame,
  FrameHeader,
  getBrandingFromMetaMatches,
  joinPageTitle,
  resolveDraftResumePath,
  workCreateOptionsForResume,
  ui,
} from '@curvenote/scms-core';
import type { LoaderFunctionArgs } from 'react-router';
import { Link, useFetcher } from 'react-router';
import { useEffect, useState } from 'react';
import { dbGetDraftWorks } from './db.server';
import type { DraftWorkItem } from './db.server';
import { FileEdit } from 'lucide-react';
import { extensions } from '../../../extensions/client';
import { extensions as serverExtensions } from '../../../extensions/server';
import { Spinner } from '@curvenote/design/spinner';

const DETAILS_WITH_DRAFTS = '?drafts=true';

export const loader = async (args: LoaderFunctionArgs) => {
  const ctx = await withAppScopedContext(args, [scopes.work.list], { redirect: true });
  const resumeOptions = workCreateOptionsForResume(extensions);
  const skip = Math.max(0, Number(new URL(args.request.url).searchParams.get('skip')) || 0);
  try {
    const { items: works, nextSkip } = await dbGetDraftWorks(ctx.user.id, { skip });
    const items = await Promise.all(
      works.map(async (work) => {
        const version = work.versions[0];
        const isWorkVersionDraft = work.draftKind === 'work_version_draft';
        const href =
          isWorkVersionDraft && version
            ? await resolveDraftResumePath({
                workId: work.id,
                workVersionId: version.id,
                metadata: version.metadata,
                options: resumeOptions,
                serverExtensions,
                ctx,
                from: 'drafts',
              })
            : `/app/works/${work.id}/details${DETAILS_WITH_DRAFTS}`;
        return { ...work, href };
      }),
    );
    return { items, nextSkip };
  } catch {
    return { items: [], nextSkip: undefined };
  }
};

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Draft Works', branding.title) }];
};

function DraftWorkRow({ work }: { work: DraftWorkItem & { href: string } }) {
  const version = work.versions[0];
  const title = version?.title ?? 'Untitled Work';
  const isWorkVersionDraft = work.draftKind === 'work_version_draft';
  const { href } = work;

  return (
    <div className="flex gap-4 justify-between items-center px-4 py-3 border-b last:border-b-0">
      <div className="flex-1 min-w-0">
        <Link to={href} className="font-medium text-link hover:underline">
          {title}
        </Link>
        <div className="mt-0.5 text-sm text-muted-foreground">
          {isWorkVersionDraft ? (
            <span>Draft work version — resume upload</span>
          ) : (
            <span>Incomplete submission — 1 submission (INCOMPLETE)</span>
          )}
        </div>
      </div>
      <ui.Button variant="outline" size="sm" className="shrink-0" asChild>
        <Link to={href}>{isWorkVersionDraft ? 'Resume' : 'View'}</Link>
      </ui.Button>
    </div>
  );
}

function useDraftWorkBatches(loaderData: Route.ComponentProps['loaderData']) {
  const fetcher = useFetcher<typeof loader>();
  const [items, setItems] = useState(loaderData.items);
  const [nextSkip, setNextSkip] = useState(loaderData.nextSkip);

  useEffect(() => {
    setItems(loaderData.items);
    setNextSkip(loaderData.nextSkip);
  }, [loaderData]);

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const batch = fetcher.data;
    setItems((current) => [...current, ...batch.items]);
    setNextSkip(batch.nextSkip);
  }, [fetcher.state, fetcher.data]);

  const loadMore = () => {
    if (nextSkip) fetcher.load(`/app/works/drafts?skip=${nextSkip}`);
  };
  return { items, hasMore: !!nextSkip, loadMore, loading: fetcher.state !== 'idle' };
}

export default function DraftWorksPage({ loaderData }: Route.ComponentProps) {
  const { items, hasMore, loadMore, loading } = useDraftWorkBatches(loaderData);

  return (
    <MainWrapper>
      <PageFrame
        title="Draft Works"
        header={
          <FrameHeader
            title="Draft Works"
            subtitle="Works excluded from My Works: draft work versions and works with only an incomplete submission."
          />
        }
        hasSecondaryNav={false}
      >
        {items.length === 0 ? (
          <div className="flex flex-col gap-2 justify-center items-center py-12 text-muted-foreground">
            <FileEdit className="w-10 h-10" />
            <p>No draft works.</p>
            <Link to="/app/works" className="text-link hover:underline">
              Back to My Works
            </Link>
          </div>
        ) : (
          <ui.Card className="gap-0 py-0">
            {items.map((work) => (
              <DraftWorkRow key={work.id} work={work} />
            ))}
            {hasMore && (
              <div className="flex justify-center px-4 py-3 border-b">
                <ui.Button variant="outline" size="sm" onClick={loadMore} disabled={loading}>
                  {loading && <Spinner data-icon="inline-start" />}
                  {loading ? 'Loading drafts' : 'Load more'}
                </ui.Button>
              </div>
            )}
            <div className="px-4 py-3 border-t bg-muted">
              <Link to="/app/works" className="text-sm text-link hover:underline">
                ← Back to My Works
              </Link>
            </div>
          </ui.Card>
        )}
      </PageFrame>
    </MainWrapper>
  );
}
