import type { Route } from './+types/route';
import { useCallback, useEffect, useRef, useState } from 'react';
import { data, useFetcher } from 'react-router';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import { withAppScopedContext } from '@curvenote/scms-server';
import {
  FrameHeader,
  PageFrame,
  getBrandingFromMetaMatches,
  joinPageTitle,
  scopes,
  ui,
} from '@curvenote/scms-core';
import { dbListUserTokens, dtoUserToken } from './db.server';
import { actionCreateUserToken, actionDeleteUserTokens } from './actionHelpers.server';
import { CreateTokenDialog } from './CreateTokenDialog';
import { TokenTable } from './TokenTable';
import { TokensHelp } from './TokensHelp';
import { errorMessage, statusOf, type Token } from './tokens';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.settings.tokens.read], {
    redirect: true,
  });
  const tokensDBO = await dbListUserTokens(ctx.user!.id);
  const tokens = tokensDBO.map((token) => dtoUserToken(token));
  // The API is on this host: "scms.curvenote.com/v1" in production, "localhost:3031/v1" here.
  const apiUrl = `${new URL(args.request.url).host}/v1`;
  return { tokens, apiUrl };
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.settings.tokens.manage]);
  const formData = await args.request.formData();
  const formAction = formData.get('formAction');

  if (formAction === 'delete') return actionDeleteUserTokens(ctx, formData);
  if (formAction === 'create') return actionCreateUserToken(ctx, formData);

  return data({ error: { type: 'general', message: 'Unknown form action' } }, { status: 400 });
}

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('API tokens', branding.title) }];
};

/**
 * Settings › API tokens: the tokens you've made, newest first, the button that makes another,
 * and how to use one. The secret itself is only ever in the create dialog.
 */
export default function Tokens({ loaderData }: Route.ComponentProps) {
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  // All the expired tokens go in one request. Its fetcher lives here, not in the button, because
  // the button leaves the page with the tokens before the answer comes back.
  const sweeper = useFetcher<typeof action>();
  const sweeping = new Set(sweeper.formData?.getAll('tokenId').map(String));
  const tokens = loaderData.tokens.filter((t) => !sweeping.has(t.id));
  const live = tokens.filter((t) => statusOf(t) !== 'expired');
  const expired = tokens.filter((t) => statusOf(t) === 'expired');

  const deleteExpired = () => {
    const formData = new FormData();
    formData.set('formAction', 'delete');
    for (const t of expired) formData.append('tokenId', t.id);
    sweeper.submit(formData, { method: 'POST' });
  };
  const swept = useRef<typeof sweeper.data>(undefined);
  useEffect(() => {
    const result = sweeper.state === 'idle' ? sweeper.data : undefined;
    if (!result || swept.current === result) return;
    swept.current = result;
    if ('count' in result && result.count > 0) {
      const { count } = result;
      ui.toastSuccess(count === 1 ? '1 expired token deleted' : `${count} expired tokens deleted`);
    } else {
      ui.toastError('Couldn’t delete the expired tokens', {
        description: 'error' in result ? errorMessage(result.error) : undefined,
      });
    }
  }, [sweeper.state, sweeper.data]);

  const onCreated = useCallback((token: Token) => setFresh(token.id), []);

  return (
    <PageFrame
      title="API tokens"
      header={
        <FrameHeader
          title="API tokens"
          description={
            <span className="block text-sm max-w-[40rem]">
              Tokens let the Curvenote CLI, your scripts and CI act as you. Each one can do anything
              your account can, so keep them secret and give them an expiry.
            </span>
          }
          actionAlign="right"
          action={
            live.length > 0 && (
              <ui.Button onClick={() => setCreating(true)}>
                <Plus /> Create token
              </ui.Button>
            )
          }
        />
      }
      containerClassName="space-y-8"
    >
      {live.length === 0 ? (
        <Empty onCreate={() => setCreating(true)} />
      ) : (
        <TokenTable tokens={live} fresh={fresh} />
      )}

      {expired.length > 0 && (
        <section>
          <div className="flex gap-4 justify-between items-center mb-3">
            <h2 className="text-base font-semibold">Expired</h2>
            <ui.Button
              variant="outline"
              size="sm"
              onClick={deleteExpired}
              disabled={sweeper.state !== 'idle'}
              className="group/delete"
            >
              <Trash2 className="transition-colors group-hover/delete:text-destructive group-focus-visible/delete:text-destructive" />{' '}
              Delete expired tokens
            </ui.Button>
          </div>
          <TokenTable tokens={expired} fresh={null} />
        </section>
      )}

      <TokensHelp apiUrl={loaderData.apiUrl} />

      <CreateTokenDialog
        open={creating}
        onOpenChange={setCreating}
        existing={loaderData.tokens.map((t) => t.description)}
        onCreated={onCreated}
      />
    </PageFrame>
  );
}

function Empty({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center border border-dashed border-border">
      <div className="flex justify-center items-center mb-4 border size-11 border-border bg-muted/40">
        <KeyRound className="size-5 text-muted-foreground" />
      </div>
      <h2 className="text-base font-semibold">No tokens yet</h2>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Make one to sign in the Curvenote CLI, run a script or deploy from CI.
      </p>
      <ui.Button className="mt-5" onClick={onCreate}>
        <Plus /> Create token
      </ui.Button>
    </div>
  );
}
