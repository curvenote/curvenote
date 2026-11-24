import type { Route } from './+types/route';
import { useEffect, useRef, type ReactNode } from 'react';
import { data, Link, replace, useFetcher } from 'react-router';
import { requireScopes, withAppContext } from '@curvenote/scms-server';
import { LoadingSpinner, MainWrapper, PageFrame, scopes } from '@curvenote/scms-core';
import { startFromScratch } from './startFromScratch.server';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppContext(args, { redirect: true });
  // work:create, held by USER and SERVICE; startFromScratch makes its own checks
  requireScopes(ctx.user, [scopes.work.create]);
  return null;
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppContext(args);
  requireScopes(ctx.user, [scopes.work.create]);
  const form = await args.request.formData();
  if (form.get('intent') !== 'start') {
    return data({ error: 'Invalid intent' }, { status: 400 });
  }
  const started = await startFromScratch(ctx, args.params.siteName);
  if (!started.ok) {
    return data({ error: started.message }, { status: started.status });
  }
  return replace(started.path);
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

export default function StartSiteSubmission() {
  const fetcher = useFetcher<typeof action>();
  const posted = useRef(false);

  useEffect(() => {
    if (posted.current) {
      return;
    }
    posted.current = true;
    fetcher.submit({ intent: 'start' }, { method: 'post' });
  }, [fetcher]);

  const error = fetcher.data?.error;
  if (error) {
    return (
      <StartFrame>
        <p className="text-lg font-medium text-foreground">{error}</p>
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
