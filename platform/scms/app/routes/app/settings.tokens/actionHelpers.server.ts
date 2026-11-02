import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { TrackEvent } from '@curvenote/scms-core';
import {
  createUserToken,
  SlackEventType,
  withValidFormData,
  type SecureContext,
} from '@curvenote/scms-server';
import { dbCreateUserToken, dbDeleteUserTokens, dbListUserTokens, dtoUserToken } from './db.server';
import { EXPIRY_VALUES, NAME_MAX, expiresAt, normalizeName } from './tokens';

const errorFields = { type: 'general' };

export const CreateUserTokenSchema = zfd.formData({
  description: zfd.text(
    z
      .string({ error: 'Give the token a name.' })
      .trim()
      .min(1, 'Give the token a name.')
      .max(NAME_MAX, `Use at most ${NAME_MAX} characters for the name.`),
  ),
  expiry: zfd.text(z.enum(EXPIRY_VALUES, 'Choose an expiration.')),
});

export const DeleteUserTokensSchema = zfd.formData({
  tokenId: zfd.repeatable(z.array(zfd.text()).min(1, 'Choose a token to remove.')),
});

export async function actionCreateUserToken(ctx: SecureContext, formData: FormData) {
  return withValidFormData(
    CreateUserTokenSchema,
    formData,
    async ({ description, expiry }) => {
      const userId = ctx.user.id;
      const taken = await dbListUserTokens(userId);
      if (taken.some((t) => normalizeName(t.description) === normalizeName(description))) {
        throw new Error('You already have a token with this name. Choose a different one.');
      }

      const expires = expiresAt(expiry);
      const dateExpires = expires?.toISOString();
      const token = await dbCreateUserToken(userId, description, dateExpires);
      const signedToken = createUserToken(
        ctx.user,
        token.id,
        ctx.$config.api.userTokenAudience,
        ctx.$config.api.userTokenIssuer,
        description,
        ctx.$config.api.tokenConfigUrl,
        ctx.$config.api.jwtSigningSecret,
        expires ? expires.getTime() / 1000 : undefined,
      );

      // Send Slack notification for token creation
      await ctx.sendSlackNotification({
        eventType: SlackEventType.USER_TOKEN_CREATED,
        message: `User token created by ${ctx.user.display_name || ctx.user.id}`,
        user: ctx.user,
        metadata: {
          tokenId: token.id,
          expiry: expiry,
          ...(dateExpires ? { expiresAt: dateExpires } : {}),
        },
      });

      await ctx.trackEvent(TrackEvent.USER_TOKEN_CREATED, {
        tokenId: token.id,
        description: description,
        expiry: expiry,
        expiresAt: dateExpires,
      });

      await ctx.analytics.flush();

      return { token: signedToken, ...dtoUserToken(token) };
    },
    { errorFields },
  );
}

/** Revokes one token, or deletes several expired ones, in one request. */
export async function actionDeleteUserTokens(ctx: SecureContext, formData: FormData) {
  return withValidFormData(
    DeleteUserTokensSchema,
    formData,
    async ({ tokenId: tokenIds }) => {
      const { count } = await dbDeleteUserTokens(ctx, tokenIds);

      if (count > 0) {
        const by = ctx.user.display_name || ctx.user.id;
        await ctx.sendSlackNotification({
          eventType: SlackEventType.USER_TOKEN_DELETED,
          message:
            count === 1 ? `User token deleted by ${by}` : `${count} user tokens deleted by ${by}`,
          user: ctx.user,
          metadata: { tokenIds },
        });

        for (const tokenId of tokenIds) {
          await ctx.trackEvent(TrackEvent.USER_TOKEN_DELETED, { tokenId });
        }

        await ctx.analytics.flush();
      }

      return { count };
    },
    { errorFields },
  );
}
