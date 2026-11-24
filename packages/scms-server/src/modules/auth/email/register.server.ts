/* eslint-disable @typescript-eslint/no-namespace */
import type { Authenticator } from 'remix-auth';
import { Strategy } from 'remix-auth/strategy';
import { TrackEvent } from '@curvenote/scms-core/server';
import { getSetProviderCookie } from '../../../cookies.server.js';
import type { AuthenticatedUserWithProviderCookie } from '../../../session.server.js';
import { $sendSlackNotification, SlackEventType } from '../../../backend/services/slack.server.js';
import {
  AnalyticsContext,
  addSegmentAnalytics,
} from '../../../backend/services/analytics/segment.server.js';
import {
  dbCreateUserWithPrimaryLinkedAccount,
  dbGetUserById,
  dbUpdateUser,
} from '../common.server.js';
import { decideSignIn, lookupAddress, refusalMessage } from './accounts.server.js';
import { consumeCode, consumeNonce, normalizeEmail } from './codes.server.js';
import { mayTryCode, recordWrongCode } from './throttle.server.js';
import { readLinkToken } from './tokens.server.js';
import { dbEnsurePrimaryEmail } from './verification.server.js';
import { dbAddConfirmedEmailAddress } from './addresses.server.js';

/** A sign-in that didn't happen, with what to tell the person. */
export class EmailSignInError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailSignInError';
  }
}

export namespace EmailCodeStrategy {
  export interface VerifyOptions {
    /** The address, proved by a code or a link. */
    email: string;
    request: Request;
  }
}

/**
 * Finishes an email sign-in from a form post: `intent=code` with `email` and `code`, or
 * `intent=link` with the sealed `token` from the email. Asking for a code isn't
 * authentication, so the route handles that itself (`requestEmailSignIn`).
 */
class EmailCodeStrategy<User> extends Strategy<User, EmailCodeStrategy.VerifyOptions> {
  name = 'email';

  constructor(
    private secret: string,
    verify: Strategy.VerifyFunction<User, EmailCodeStrategy.VerifyOptions>,
  ) {
    super(verify);
  }

  async authenticate(request: Request): Promise<User> {
    const form = await request.formData();
    const intent = form.get('intent');
    if (intent === 'code') {
      const email = normalizeEmail(String(form.get('email') ?? ''));
      const code = String(form.get('code') ?? '');
      // A client that has entered too many wrong codes, across addresses, fails like a wrong code.
      if (!email || !(await mayTryCode(request))) {
        throw new EmailSignInError(
          'That code didn’t work. Check it and try again, or ask for a new one.',
        );
      }
      if (!(await consumeCode(email, code))) {
        await recordWrongCode(request);
        throw new EmailSignInError(
          'That code didn’t work. Check it and try again, or ask for a new one.',
        );
      }
      return this.verify({ email, request });
    }
    if (intent === 'link') {
      const read = readLinkToken(String(form.get('token') ?? ''), this.secret);
      if (!read.ok) {
        throw new EmailSignInError(
          read.reason === 'expired'
            ? 'This sign-in link has expired. Ask for a new one.'
            : 'This sign-in link isn’t valid. Ask for a new one.',
        );
      }
      const email = normalizeEmail(read.claims.email);
      if (!(await consumeNonce(email, read.claims.nonce))) {
        throw new EmailSignInError('This sign-in link has been used. Ask for a new one.');
      }
      return this.verify({ email, request });
    }
    throw new EmailSignInError('Ask for a code to sign in.');
  }
}

export function registerEmailStrategy(
  config: AppConfig,
  auth: Authenticator<AuthenticatedUserWithProviderCookie>,
) {
  auth.use(
    new EmailCodeStrategy<AuthenticatedUserWithProviderCookie>(
      config.api.authCookieSecret,
      async ({ email, request }) => {
        const options = { ...config.auth?.email, allowLogin: !!config.auth?.email?.allowLogin };
        const analytics = new AnalyticsContext();
        addSegmentAnalytics(analytics, config.api?.segment);

        const decision = decideSignIn(email, await lookupAddress(email), options);
        if (decision.kind === 'refuse') {
          console.warn(`EMAIL provider - sign-in refused (${decision.reason})`);
          throw new EmailSignInError(refusalMessage(decision.reason, decision.provider));
        }

        const profile = { id: email, email };
        // The address can be confirmed on one account at most (a unique index): if another
        // account confirmed it a moment ago, refuse rather than fail.
        const takenElsewhere = (e: any) =>
          e?.code === 'P2002'
            ? new EmailSignInError('This address already signs in to another account.')
            : e;
        let userId: string;
        if (decision.kind === 'provision') {
          const created = await dbCreateUserWithPrimaryLinkedAccount({
            email,
            primaryProvider: 'email',
            profile,
          }).catch((e) => {
            throw takenElsewhere(e);
          });
          userId = created.id;
          console.log(`EMAIL provider - provisioned new user (${created.id})`);
          await $sendSlackNotification(
            {
              eventType: SlackEventType.USER_CREATED,
              message: 'New user provisioned via email',
              user: created,
              metadata: { provider: 'email' },
            },
            config.api?.slack,
          );
          await analytics.identifyEvent(created);
          await analytics.trackEvent(
            TrackEvent.USER_SIGNED_UP,
            created.id,
            { provider: 'email', method: 'email-code' },
            request,
          );
        } else {
          userId = decision.user.id;
          if (decision.link) {
            // A Google- or Okta-verified address: email sign-in is on for it from now on.
            await dbAddConfirmedEmailAddress(userId, email).catch((e) => {
              throw takenElsewhere(e);
            });
            console.log(`EMAIL provider - linked from a verified address (${userId})`);
          }
        }

        await dbEnsurePrimaryEmail(userId);
        const dbUser = await dbGetUserById(userId);
        if (!dbUser) throw new EmailSignInError('This account can’t sign in right now.');
        if (dbUser.primaryProvider == null) {
          await dbUpdateUser(dbUser.id, { primaryProvider: 'email' });
        }
        if (decision.kind === 'sign-in') {
          await analytics.identifyEvent(dbUser);
          await analytics.trackEvent(
            TrackEvent.USER_LOGGED_IN,
            dbUser.id,
            { provider: 'email', method: 'email-code', linked: decision.link },
            request,
          );
        }
        await analytics.flush();

        return {
          userId: dbUser.id,
          primaryProvider: dbUser.primaryProvider ?? 'email',
          provider: 'email',
          pending: dbUser.pending,
          ready_for_approval: dbUser.ready_for_approval,
          providerSetCookie: getSetProviderCookie(config.api.authCookieSecret, 'email', {
            profile,
          }),
        };
      },
    ),
  );
}
