import type { Route } from './+types/route';
import { data, useSearchParams, useFetcher } from 'react-router';
import {
  withValidFormData,
  dbUpsertPendingLinkedAccount,
  withAppScopedContext,
  dbEnsurePrimaryEmail,
  requestEmailCode,
  signOutOtherSessions,
  verifyEmailCode,
  emailLinkRefusal,
  proofNeeded,
  refusalMessage,
  CONFIRMED_ELSEWHERE,
  confirmedElsewhere,
  SIGN_IN_AGAIN,
  signInTooOldForFirstAddress,
  liveCode,
  ENTER_CODE,
} from '@curvenote/scms-server';
import {
  PageFrame,
  ui,
  useDeploymentConfig,
  getBrandingFromMetaMatches,
  joinPageTitle,
  TrackEvent,
  useHydrated,
  formatAuthProviderDisplayName,
  scopes,
} from '@curvenote/scms-core';
import {
  dbDeleteLinkedAccount,
  dbGetLinkedAccountsByUserId,
  dbSetEmailSignIn,
  dbSetPrimaryProvider,
} from './db.server';
import { LinkAccount } from './LinkAccount';
import { EmailSignInCard } from './EmailSignInCard';
import type { GeneralError } from '@curvenote/scms-core';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { zfd } from 'zod-form-data';
import { z } from 'zod';
import { UnlinkAccount } from './UnlinkAccount';
import { linkProblem, primaryProblem, unlinkProblem } from './providers';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.settings.linkedAccounts.read], {
    redirect: true,
  });
  // Each confirmed email address signs in, so each is listed.
  const accounts = await dbGetLinkedAccountsByUserId(ctx.user!.id);
  const url = new URL(args.request.url);
  const linked = url.searchParams.get('linked');
  const linkError = url.searchParams.get('error');
  const provider = url.searchParams.get('provider');
  const message = url.searchParams.get('message');
  const linkToast = linked
    ? { type: 'success' as const, provider: linked }
    : linkError
      ? {
          type: 'error' as const,
          message:
            message ?? `Could not link${provider ? ` ${provider}` : ''} account. Please try again.`,
          provider: provider ?? undefined,
        }
      : undefined;
  return {
    accounts,
    primaryProvider: ctx.user!.primaryProvider,
    userEmail: ctx.user!.email,
    linkToast,
  };
}

const LinkAccountSchema = zfd.formData({
  provider: zfd.text(z.string()),
  intent: zfd.text(z.enum(['link', 'unlink'])),
});

const LinkResultSchema = zfd.formData({
  intent: zfd.text(z.literal('link-result')),
  provider: zfd.text(z.string()),
  kind: zfd.text(z.enum(['success', 'error'])).optional(),
  message: zfd.text(z.string()).optional(),
});

const MakePrimarySchema = zfd.formData({
  intent: zfd.text(z.literal('make-primary')),
  provider: zfd.text(z.string()),
});

const EmailSignInSchema = zfd.formData({
  intent: zfd.text(z.enum(['email-send', 'email-confirm'])),
  email: zfd.text(z.string().trim().toLowerCase().email('Enter an email address.')),
  code: zfd.text(z.string().optional()),
});

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.settings.linkedAccounts.manage]);
  const formData = await args.request.formData();

  const formIntent = formData.get('intent');
  if (formIntent === 'email-send' || formIntent === 'email-confirm') {
    return withValidFormData(
      EmailSignInSchema,
      formData,
      async ({ intent, email, code }) => {
        if (!ctx.$config.auth?.email?.allowLinking) {
          return data(
            { error: { type: 'general', message: 'Email sign-in is off.' } },
            { status: 400 },
          );
        }
        // Adding a way in needs a fresh proof of an address already confirmed on the account,
        // as My Account asks for: a stolen session can't turn on sign-in for its own address.
        if (await proofNeeded(ctx)) {
          return data(
            {
              error: {
                type: 'general',
                message: 'Add another address in My Account, where you confirm it’s you first.',
              },
            },
            { status: 400 },
          );
        }
        // No confirmed address to prove with: only a recent sign-in may turn one on.
        if (intent === 'email-send' && (await signInTooOldForFirstAddress(ctx))) {
          return data(
            { error: { type: 'general', message: SIGN_IN_AGAIN }, signInAgain: true },
            { status: 400 },
          );
        }
        // The same blocked-domain and single-sign-on rules as signing in: don't turn on email
        // sign-in that would always be refused.
        const barrier = emailLinkRefusal(
          email,
          ctx.user.linkedAccounts ?? [],
          ctx.$config.auth.email,
        );
        if (barrier) {
          return data(
            {
              error: { type: 'general', message: refusalMessage(barrier.reason, barrier.provider) },
            },
            { status: 400 },
          );
        }
        if (intent === 'email-send') {
          if (!(await requestEmailCode(ctx, email))) {
            return data(
              {
                error: {
                  type: 'general',
                  message: 'A code was sent to this address a moment ago. Try again in a minute.',
                },
              },
              { status: 400 },
            );
          }
          const live = await liveCode(email);
          return { sent: true, email, resendAt: live?.resendAt };
        }
        if (!code?.trim()) {
          return data({ error: { type: 'general', message: ENTER_CODE } }, { status: 400 });
        }
        if (!(await verifyEmailCode(email, code))) {
          return data(
            {
              error: {
                type: 'general',
                message: 'That code didn’t work. Check it and try again.',
              },
            },
            { status: 400 },
          );
        }
        if (await confirmedElsewhere(ctx.user.id, email)) {
          return data(
            {
              error: {
                type: 'general',
                message: CONFIRMED_ELSEWHERE,
              },
            },
            { status: 400 },
          );
        }
        try {
          await dbSetEmailSignIn(ctx.user.id, email);
        } catch (e: any) {
          // Another account confirmed it a moment ago (one confirmed holder per address).
          if (e?.code !== 'P2002') throw e;
          return data(
            {
              error: {
                type: 'general',
                message: CONFIRMED_ELSEWHERE,
              },
            },
            { status: 400 },
          );
        }
        await dbEnsurePrimaryEmail(ctx.user.id);
        await ctx.trackEvent(TrackEvent.USER_LINKED, { provider: 'email' });
        await ctx.analytics.flush();
        return data(
          { ok: true, provider: 'email' },
          { headers: await signOutOtherSessions(args.request, ctx.user.id) },
        );
      },
      { errorFields: { type: 'general' } },
    );
  }

  if (formIntent === 'link-result') {
    return withValidFormData(LinkResultSchema, formData, async ({ provider, kind, message }) => {
      if (kind === 'error') {
        return {
          error: { status: 400, message: message ?? 'Could not link account.' },
          provider,
        };
      }
      return { ok: true, provider };
    });
  }

  if (formIntent === 'make-primary') {
    return withValidFormData(
      MakePrimarySchema,
      formData,
      async ({ provider }) => {
        const accounts = await dbGetLinkedAccountsByUserId(ctx.user.id);
        const problem = primaryProblem(provider, ctx.user.primaryProvider, accounts);
        if (problem) {
          return data({ error: { type: 'general', message: problem }, provider }, { status: 400 });
        }
        await dbSetPrimaryProvider(ctx.user.id, provider);
        return { ok: true, intent: 'make-primary' as const, provider };
      },
      { errorFields: { type: 'general', intent: 'make-primary' } },
    );
  }

  return withValidFormData(
    LinkAccountSchema,
    formData,
    async ({ provider, intent }) => {
      const providerNames = Object.keys(ctx.$config.auth ?? {});
      if (!providerNames.includes(provider)) {
        return data(
          { error: { status: 400, message: 'Invalid provider' }, provider },
          { status: 400 },
        );
      }

      if (intent === 'link') {
        const problem = linkProblem(provider);
        if (problem) {
          return data({ error: { status: 400, message: problem }, provider }, { status: 400 });
        }
        const account = await dbUpsertPendingLinkedAccount(ctx.user!.id, provider);

        await ctx.trackEvent(TrackEvent.USER_LINKED, {
          provider,
        });

        await ctx.analytics.flush();

        return { account };
      } else if (intent === 'unlink') {
        const linked = (await dbGetLinkedAccountsByUserId(ctx.user.id)).filter((a) => !a.pending);
        const problem = unlinkProblem(provider, ctx.user.primaryProvider, linked.length);
        if (problem) {
          return data({ error: { status: 400, message: problem }, provider }, { status: 400 });
        }
        await dbDeleteLinkedAccount(ctx.user.id, provider);

        await ctx.trackEvent(TrackEvent.USER_UNLINKED, {
          provider,
        });

        await ctx.analytics.flush();

        return { ok: true, provider };
      }

      return data({ error: { status: 400, message: 'Invalid intent' }, provider }, { status: 400 });
    },
    { errorFields: { type: 'general', intent: 'link-account' } },
  );
}

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Linked Accounts', branding.title) }];
};

function getFetcherErrorMessage(error: GeneralError | string | undefined): string {
  if (!error) return 'An unknown error occurred';
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && error !== null && 'message' in error) return error.message;
  return 'An unknown error occurred';
}

export default function LinkedAccounts({ loaderData }: Route.ComponentProps) {
  const { authProviders } = useDeploymentConfig();
  const [, setSearchParams] = useSearchParams();
  const isHydrated = useHydrated();
  const { accounts, primaryProvider, userEmail, linkToast } = loaderData;
  const unlinkFetcher = useFetcher<{
    ok?: boolean;
    provider?: string;
    error?: GeneralError | string;
  }>();
  const linkFetcher = useFetcher<{
    ok?: boolean;
    provider?: string;
    error?: GeneralError | string;
  }>();
  const lastUnlinkToastKey = useRef<string | null>(null);
  const lastLinkToastKey = useRef<string | null>(null);
  const linkToastSubmitted = useRef<string | null>(null);
  const [pendingUnlinkProvider, setPendingUnlinkProvider] = useState<string | null>(null);

  const linkedProviders = accounts.filter((a) => !a.pending);
  const linkedProviderNames = linkedProviders.map(({ provider }) => provider);
  const linkableOrPendingProviders = authProviders.filter(
    (item) => item.allowLinking && !linkedProviderNames.includes(item.provider),
  );
  // Email sign-in is turned on with a code, not by going through a provider.
  const showEmailSignIn = linkableOrPendingProviders.some((item) => item.provider === 'email');

  // Unlink toasts
  useEffect(() => {
    if (!isHydrated) return;
    if (unlinkFetcher.state !== 'idle' || !unlinkFetcher.data) return;
    const result = unlinkFetcher.data;
    const toastKey = JSON.stringify({
      ok: result.ok,
      provider: result.provider,
      error: typeof result.error === 'string' ? result.error : result.error?.message,
    });
    if (toastKey === lastUnlinkToastKey.current) return;
    lastUnlinkToastKey.current = toastKey;

    if (result.ok && result.provider) {
      ui.toastSuccess(
        `${formatAuthProviderDisplayName(result.provider, authProviders)} account unlinked`,
      );
    } else if (result.error) {
      ui.toastError(getFetcherErrorMessage(result.error));
    }
  }, [unlinkFetcher.state, unlinkFetcher.data, isHydrated, authProviders]);

  useEffect(() => {
    if (unlinkFetcher.state === 'idle') setPendingUnlinkProvider(null);
  }, [unlinkFetcher.state]);

  // Feed OAuth redirect result into linkFetcher so we can use the same toast pattern as unlink.
  useEffect(() => {
    if (!linkToast || linkToastSubmitted.current !== null) return;
    const key = JSON.stringify(linkToast);
    linkToastSubmitted.current = key;
    const payload = new FormData();
    payload.set('intent', 'link-result');
    payload.set('provider', linkToast.provider ?? '');
    payload.set('kind', linkToast.type);
    if (linkToast.type === 'error' && linkToast.message) {
      payload.set('message', linkToast.message);
    }
    linkFetcher.submit(payload, { method: 'post' });
    setSearchParams({}, { replace: true });
  }, [linkToast, linkFetcher, setSearchParams]);

  // Link toasts
  useEffect(() => {
    if (!isHydrated) return;
    if (linkFetcher.state !== 'idle' || !linkFetcher.data) return;
    const result = linkFetcher.data;
    const toastKey = JSON.stringify({
      ok: result.ok,
      provider: result.provider,
      error: typeof result.error === 'string' ? result.error : result.error?.message,
    });
    if (toastKey === lastLinkToastKey.current) return;
    lastLinkToastKey.current = toastKey;

    if (result.ok && result.provider) {
      ui.toastSuccess(
        `${formatAuthProviderDisplayName(result.provider, authProviders)} account linked successfully`,
      );
    } else if (result.error) {
      ui.toastError(getFetcherErrorMessage(result.error));
    }
  }, [linkFetcher.state, linkFetcher.data, isHydrated, authProviders]);

  const nameOf = (provider: string) => formatAuthProviderDisplayName(provider, authProviders);
  const primaryName = primaryProvider ? nameOf(primaryProvider) : null;

  return (
    <PageFrame
      title="Linked Accounts"
      subtitle="Sign in with any account you link here. Linking more than one means you can still get in if you lose one."
      containerClassName="space-y-8"
    >
      {linkedProviders.length > 0 && (
        <ui.Card className="overflow-hidden gap-0 p-0 shadow-xs">
          <SectionHead title="Linked">
            {linkedProviders.length === 1
              ? 'One account. Link another as a way back in.'
              : `${linkedProviders.length} accounts you can sign in with.`}
          </SectionHead>
          <ul className="divide-y">
            {linkedProviders.map((account) => (
              <UnlinkAccount
                key={account.id + account.provider}
                account={account}
                name={nameOf(account.provider)}
                primary={account.provider === primaryProvider}
                locked={unlinkProblem(account.provider, primaryProvider, linkedProviders.length)}
                canMakePrimary={!primaryProblem(account.provider, primaryProvider, accounts)}
                fetcher={unlinkFetcher}
                busy={unlinkFetcher.state !== 'idle' && pendingUnlinkProvider === account.provider}
                onSubmit={() => setPendingUnlinkProvider(account.provider)}
              />
            ))}
          </ul>
        </ui.Card>
      )}

      {linkableOrPendingProviders.length > 0 && (
        <ui.Card className="overflow-hidden gap-0 p-0 shadow-xs">
          <SectionHead title="Add an account">What each one adds when you link it.</SectionHead>
          <ul className="grid gap-px bg-border sm:grid-cols-2">
            {showEmailSignIn && <EmailSignInCard defaultEmail={userEmail} />}
            {linkableOrPendingProviders
              .filter((item) => item.provider !== 'email')
              .map((item) => (
                <LinkAccount key={item.provider} options={item} name={nameOf(item.provider)} />
              ))}
          </ul>
        </ui.Card>
      )}

      {linkedProviders.length === 0 && linkableOrPendingProviders.length === 0 && (
        <p className="text-sm text-muted-foreground">You have not linked any accounts.</p>
      )}

      {linkedProviders.length > 0 && (
        <div className="flex gap-3 items-start py-1 pl-4 border-l-2 border-foreground">
          {/* One line tall, as the text's lines are, so the icon centers on the first line. */}
          <span className="flex items-center h-5 shrink-0">
            <ShieldCheck className="size-4" />
          </span>
          {/* A div, not a p: the app-wide paragraph style would add a margin and move the text. */}
          <div className="text-sm leading-5 text-muted-foreground">
            {linkedProviders.length > 1 ? (
              <>
                <span className="font-medium text-foreground">You have a way back in.</span> If you
                can’t sign in with {primaryName ?? 'your primary sign-in'}, use another linked
                account.
              </>
            ) : (
              <>
                <span className="font-medium text-foreground">You have one way to sign in.</span> If
                you lose access to it, you lose access to your account. Link a second account.
              </>
            )}
          </div>
        </div>
      )}
    </PageFrame>
  );
}

function SectionHead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="px-5 py-4 border-b">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
