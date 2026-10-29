import { data } from 'react-router';
import { zfd } from 'zod-form-data';
import { z } from 'zod';
import type { SiteRole } from '@curvenote/scms-db';
import type { GeneralError } from '@curvenote/scms-core';
import type { SiteContextWithUser } from '@curvenote/scms-server';
import { sites } from '@curvenote/scms-server';
import { dbGetUserByEmail } from './db.server.js';

// Schema for the action form data including intent
export const ActionFormDataSchema = zfd
  .formData({
    intent: zfd.text(z.union([z.literal('grant'), z.literal('revoke')])),
    // Accept either email or userId for backward compatibility and new search functionality
    email: zfd.text(z.email({ message: 'invalid email address' }).optional().or(z.literal(''))),
    userId: zfd.text(z.string().min(1).optional().or(z.literal(''))),
    role: zfd.text(z.union([z.literal('ADMIN'), z.literal('SUBMITTER'), z.literal('MEMBER')])),
  })
  .refine(
    (item) => {
      const hasUserId = item.userId && item.userId.trim().length > 0;
      const hasEmail = item.email && item.email.trim().length > 0;
      return hasUserId || hasEmail;
    },
    {
      message: 'Either email or userId must be provided',
      path: ['email'], // This will show the error on the email field
    },
  )
  .transform((item) => ({
    intent: item.intent,
    // Normalize empty strings to undefined
    email: item.email?.trim() || undefined,
    userId: item.userId?.trim() || undefined,
    role: item.role,
  }));

// Type for validated role update payload (without intent - intent is validated in route.tsx)
export type ParsedFormData = {
  email?: string;
  userId?: string;
  role: 'ADMIN' | 'SUBMITTER' | 'MEMBER';
};

async function resolveUserId(payload: ParsedFormData) {
  if (payload.userId) {
    return payload.userId;
  }
  const user = payload.email ? await dbGetUserByEmail(payload.email) : null;
  return user?.id;
}

function toActionData(change: sites.users.SiteRoleChange) {
  if (change.ok) {
    return { info: change.info };
  }
  return data(
    { error: { type: 'general', message: change.message } satisfies GeneralError },
    { status: change.status },
  );
}

function userNotFound(payload: ParsedFormData) {
  const field = payload.userId ? 'userId' : 'email';
  return toActionData({ ok: false, status: 404, message: `no user found for provided ${field}` });
}

/**
 * Grant a site role to the user identified by `userId` or `email`.
 *
 * **⚠️ IMPORTANT: Authorization is assumed to be done by the caller** (scopes
 * via `withAppSiteContext()`, role hierarchy via `canModifySiteRole()`).
 */
export async function $actionGrantUserRole(ctx: SiteContextWithUser, payload: ParsedFormData) {
  const userId = await resolveUserId(payload);
  if (!userId) {
    return userNotFound(payload);
  }
  return toActionData(
    await sites.users.grantSiteUserRole(ctx, { userId, role: payload.role as SiteRole }),
  );
}

/**
 * Revoke a site role from the user identified by `userId` or `email`.
 *
 * **⚠️ IMPORTANT: Authorization is assumed to be done by the caller** (scopes
 * via `withAppSiteContext()`, role hierarchy via `canModifySiteRole()`).
 */
export async function $actionRevokeUserRole(ctx: SiteContextWithUser, payload: ParsedFormData) {
  const userId = await resolveUserId(payload);
  if (!userId) {
    return userNotFound(payload);
  }
  return toActionData(
    await sites.users.revokeSiteUserRole(ctx, { userId, role: payload.role as SiteRole }),
  );
}
