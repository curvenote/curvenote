import type { Route } from './+types/route';
import { useEffect, useRef, type ReactNode } from 'react';
import { data, Link, replace, useFetcher, type ShouldRevalidateFunctionArgs } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import {
  requireScopes,
  withAppContext,
  withValidFormData,
  type SecureContext,
} from '@curvenote/scms-server';
import { LoadingSpinner, MainWrapper, PageFrame, scopes } from '@curvenote/scms-core';
import {
  listDraftsInProgress,
  startFromScratch,
  type StartIntent,
} from './startFromScratch.server';
import { deleteAllDraftsInProgress, deleteDraftInProgress } from './deleteDrafts.server';
import { ResumeSiteDraft } from './ResumeSiteDraft';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppContext(args, { redirect: true });
  // work:create, held by USER and SERVICE; startFromScratch makes its own checks
  requireScopes(ctx.user, [scopes.work.create]);
  const drafts = await listDraftsInProgress(ctx, args.params.siteName);
  return { hasDraftsInProgress: drafts.length > 0 };
}

const DIALOG_INTENTS = ['get-drafts', 'delete-draft', 'delete-all-drafts'] as const;

const StartSchema = zfd.formData({
  intent: zfd.text(z.enum(['start', 'start-new', ...DIALOG_INTENTS])),
  workId: zfd.text(z.string().optional()),
});

type StartPayload = z.infer<typeof StartSchema>;

function generalError(message: string, status: number) {
  return data({ error: { type: 'general' as const, message } }, { status });
}

async function deleteDraft(ctx: SecureContext, siteName: string, workId?: string) {
  if (!workId) {
    return generalError('Work ID is required to delete a draft', 400);
  }
  const deleted = await deleteDraftInProgress(ctx, siteName, workId);
  if (!deleted.ok) {
    return generalError(deleted.message, deleted.status);
  }
  return { success: true };
}

async function startDraft(ctx: SecureContext, siteName: string, intent: StartIntent) {
  const started = await startFromScratch(ctx, siteName, intent);
  if (!started.ok) {
    return generalError(started.message, started.status);
  }
  return replace(started.path);
}

async function handleStartIntent(ctx: SecureContext, siteName: string, payload: StartPayload) {
  const { intent, workId } = payload;
  if (intent === 'get-drafts') {
    const drafts = await listDraftsInProgress(ctx, siteName);
    return { drafts };
  }
  if (intent === 'delete-draft') {
    return deleteDraft(ctx, siteName, workId);
  }
  if (intent === 'delete-all-drafts') {
    const deleted = await deleteAllDraftsInProgress(ctx, siteName);
    return { success: true, ...deleted };
  }
  return startDraft(ctx, siteName, intent);
}

async function answerStartIntent(ctx: SecureContext, siteName: string, payload: StartPayload) {
  try {
    return await handleStartIntent(ctx, siteName, payload);
  } catch (error) {
    if (error instanceof Response) {
      throw error;
    }
    console.error('Failed to handle a site submission start:', error);
    return generalError('Something went wrong. Try again in a moment.', 500);
  }
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppContext(args);
  requireScopes(ctx.user, [scopes.work.create]);
  const form = await args.request.formData();
  return withValidFormData(
    StartSchema,
    form,
    (payload) => answerStartIntent(ctx, args.params.siteName, payload),
    { errorFields: { type: 'general' } },
  );
}

type StartFrameProps = { children: ReactNode };

function StartFrame({ children }: StartFrameProps) {
  return (
    <MainWrapper>
      <PageFrame className="flex flex-col justify-center items-center mx-auto max-w-3xl h-screen">
        <div className="flex flex-col gap-6 justify-center items-center text-center">
          {children}
        </div>
      </PageFrame>
    </MainWrapper>
  );
}

function StartingFromScratch() {
  const fetcher = useFetcher<typeof action>();
  const posted = useRef(false);

  useEffect(() => {
    if (posted.current) {
      return;
    }
    posted.current = true;
    fetcher.submit({ intent: 'start' }, { method: 'post' });
  }, [fetcher]);

  const error = fetcher.data && 'error' in fetcher.data ? fetcher.data.error : undefined;
  if (error) {
    return (
      <StartFrame>
        <p className="text-lg font-medium text-foreground">{error.message}</p>
        <Link to="/app/works" className="text-sm underline">
          Back to My Works
        </Link>
      </StartFrame>
    );
  }
  return (
    <StartFrame>
      <LoadingSpinner size={40} color="text-blue-600" thickness={4} />
      <p className="text-lg font-medium text-muted-foreground">Preparing</p>
      <p className="text-sm text-muted-foreground">
        You should be taken to the upload form in a moment.
      </p>
    </StartFrame>
  );
}

export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  const intent = formData?.get('intent');
  if (DIALOG_INTENTS.some((dialogIntent) => dialogIntent === intent)) {
    return false;
  }
  return defaultShouldRevalidate;
}

export default function StartSiteSubmission({ loaderData, params }: Route.ComponentProps) {
  if (!loaderData.hasDraftsInProgress) {
    return <StartingFromScratch />;
  }
  return <ResumeSiteDraft siteName={params.siteName} />;
}
