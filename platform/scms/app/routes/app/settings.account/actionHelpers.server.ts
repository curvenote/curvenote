import { data } from 'react-router';
import { zfd } from 'zod-form-data';
import { z } from 'zod';
import {
  unsubscribe,
  userHasScope,
  withValidFormData,
  type SecureContext,
} from '@curvenote/scms-server';
import { TrackEvent, scopes } from '@curvenote/scms-core';
import { dbUpdateProfile, dbUsernameTaken } from './db.server';
import { NAME_MAX, usernameProblem } from './profile';

const ProfileSchema = zfd.formData({
  displayName: zfd.text(z.string().trim().min(1).max(NAME_MAX)),
  username: zfd.text(z.string().trim().toLowerCase()).optional(),
});

/** What's wrong with a new username, the format or someone else having it, or null. */
export async function usernameRefusal(ctx: SecureContext, username: string) {
  const problem = usernameProblem(username, ctx.user.username);
  if (problem) return problem;
  if (username === ctx.user.username) return null;
  if (await dbUsernameTaken(username, ctx.user.id)) return 'That username is taken.';
  return null;
}

/** Saves the display name and, when it's sent, the username. */
export async function actionUpdateProfile(ctx: SecureContext, formData: FormData) {
  if (!userHasScope(ctx.user, scopes.app.settings.account.update)) {
    return forbidden();
  }
  return withValidFormData(
    ProfileSchema,
    formData,
    async ({ displayName, username }) => {
      if (username !== undefined) {
        const refusal = await usernameRefusal(ctx, username);
        if (refusal) return badRequest(refusal);
      }
      const changedUsername = username !== undefined && username !== ctx.user.username;
      await dbUpdateProfile(ctx.user.id, {
        displayName,
        username: changedUsername ? username : undefined,
      });
      return { ok: true as const, intent: 'profile' as const, displayName };
    },
    { errorFields: { type: 'general' } },
  );
}

const NotificationsSchema = zfd.formData({
  notifications: zfd.text(z.enum(['on', 'off'])),
});

/**
 * Email me notifications: the setting the Email Preferences page had. "Off" puts the address on
 * the unsubscribe list, as before; emails about the account and its security still go.
 */
export async function actionUpdateNotifications(ctx: SecureContext, formData: FormData) {
  if (!userHasScope(ctx.user, scopes.app.settings.emails.update)) {
    return forbidden();
  }
  if (!ctx.user.email) {
    return data(
      { error: { type: 'general' as const, message: 'Your account has no email address' } },
      { status: 400 },
    );
  }
  const email = ctx.user.email;
  return withValidFormData(
    NotificationsSchema,
    formData,
    async ({ notifications }) => {
      const unsubscribed = notifications === 'off';
      await unsubscribe.dbToggleUnsubscribe(email, unsubscribed);
      await ctx.trackEvent(TrackEvent.USER_EMAIL_PREFERENCES_UPDATED, {
        unsubscribe: unsubscribed,
      });
      await ctx.analytics.flush();
      return { ok: true as const, intent: 'notifications' as const, on: !unsubscribed };
    },
    { errorFields: { type: 'general' } },
  );
}

function badRequest(message: string) {
  return data({ error: { type: 'general' as const, message } }, { status: 400 });
}

function forbidden() {
  return data(
    { error: { type: 'general' as const, message: 'You can’t change this setting' } },
    { status: 403 },
  );
}
