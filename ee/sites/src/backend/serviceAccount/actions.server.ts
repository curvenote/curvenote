import { data } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import type { SiteRole } from '@curvenote/scms-db';
import { site as siteScopes, userTokens } from '@curvenote/scms-core';
import {
  createUserToken,
  userHasSiteScope,
  withValidFormData,
  type SiteContextWithUser,
} from '@curvenote/scms-server';
import {
  dbCreateSiteServiceAccount,
  dbCreateTokenForUser,
  dbDeleteSiteServiceAccount,
  dbDeleteTokensForUser,
  dbGetSiteServiceAccount,
  dbListTokensForUser,
} from './db.server.js';
import {
  notifySiteServiceAccountCreated,
  notifySiteServiceAccountDeleted,
  notifySiteServiceAccountTokenCreated,
  notifySiteServiceAccountTokenDeleted,
} from './notify.server.js';
import { SERVICE_ACCOUNT_ROLES } from '../../siteRoles.js';

const errorFields = { type: 'general' };

/** Every failure, whatever the intent, in the shape the screen's toasts read. */
export function failure(message: string, status: number) {
  return data({ error: { type: 'general', message } }, { status });
}

const CreateAccountSchema = zfd.formData({
  role: zfd.text(z.enum(SERVICE_ACCOUNT_ROLES, 'Choose Admin or Submitter.')),
});

/**
 * The service account's actions, one per `formAction`. Each checks its own
 * `site.serviceAccount.*` scope (not the users scopes), then validates its form.
 *
 * - `create-account` and `delete-account` make and remove the account.
 * - `create` and `delete` make and remove its tokens, with the same fields and answers as
 *   Settings › API tokens, so the shared token table and dialog post here unchanged.
 */
export async function actionServiceAccount(ctx: SiteContextWithUser, formData: FormData) {
  const formAction = formData.get('formAction');
  const can = (scope: string) => userHasSiteScope(ctx.user, scope, ctx.site.id);

  if (formAction === 'create-account') {
    if (!can(siteScopes.serviceAccount.create)) {
      return failure('You can’t create a service account on this site.', 403);
    }
    return withValidFormData(
      CreateAccountSchema,
      formData,
      async ({ role }) => {
        if (await dbGetSiteServiceAccount(ctx.site.id)) {
          throw new Error('This site already has a service account.');
        }
        const user = await dbCreateSiteServiceAccount(
          { id: ctx.site.id, name: ctx.site.name, title: ctx.site.title },
          role as SiteRole,
        );
        await notifySiteServiceAccountCreated(ctx, {
          serviceUserId: user.id,
          role: role as SiteRole,
        });
        return { ok: true as const, userId: user.id };
      },
      { errorFields },
    );
  }

  if (formAction === 'delete-account') {
    if (!can(siteScopes.serviceAccount.delete)) {
      return failure('You can’t delete this site’s service account.', 403);
    }
    const serviceUser = await dbGetSiteServiceAccount(ctx.site.id);
    if (!serviceUser) return failure('This site has no service account.', 404);
    await dbDeleteSiteServiceAccount(ctx.site.id, serviceUser.id);
    await notifySiteServiceAccountDeleted(ctx, { serviceUserId: serviceUser.id });
    return { ok: true as const };
  }

  if (formAction === 'create') {
    if (!can(siteScopes.serviceAccount.tokens.create)) {
      return failure('You can’t create tokens for this site’s service account.', 403);
    }
    const serviceUser = await dbGetSiteServiceAccount(ctx.site.id);
    if (!serviceUser) return failure('This site has no service account.', 404);
    return withValidFormData(
      userTokens.CreateTokenSchema,
      formData,
      async ({ description, expiry }) => {
        const taken = await dbListTokensForUser(serviceUser.id);
        const name = userTokens.normalizeName(description);
        if (taken.some((t) => userTokens.normalizeName(t.description) === name)) {
          throw new Error('The service account already has a token with this name.');
        }
        const expires = userTokens.expiresAt(expiry);
        const dateExpires = expires?.toISOString();
        const token = await dbCreateTokenForUser(serviceUser.id, description, dateExpires);
        const signedToken = createUserToken(
          serviceUser,
          token.id,
          ctx.$config.api.userTokenAudience,
          ctx.$config.api.userTokenIssuer,
          description,
          ctx.$config.api.tokenConfigUrl,
          ctx.$config.api.jwtSigningSecret,
          expires ? expires.getTime() / 1000 : undefined,
        );
        await notifySiteServiceAccountTokenCreated(ctx, {
          serviceUserId: serviceUser.id,
          tokenId: token.id,
          description,
          expiry,
          expiresAt: dateExpires,
        });
        return { token: signedToken, ...userTokens.toToken(token) };
      },
      { errorFields },
    );
  }

  if (formAction === 'delete') {
    if (!can(siteScopes.serviceAccount.tokens.delete)) {
      return failure('You can’t revoke this site’s service account tokens.', 403);
    }
    const serviceUser = await dbGetSiteServiceAccount(ctx.site.id);
    if (!serviceUser) return failure('This site has no service account.', 404);
    return withValidFormData(
      userTokens.DeleteTokensSchema,
      formData,
      async ({ tokenId: tokenIds }) => {
        const { count } = await dbDeleteTokensForUser(serviceUser.id, tokenIds);
        if (count > 0) {
          for (const tokenId of tokenIds) {
            await notifySiteServiceAccountTokenDeleted(ctx, {
              serviceUserId: serviceUser.id,
              tokenId,
            });
          }
        }
        return { count };
      },
      { errorFields },
    );
  }

  return failure('Unknown form action.', 400);
}
