import { data } from 'react-router';
import { zfd } from 'zod-form-data';
import { z } from 'zod';
import { SiteRole } from '@curvenote/scms-db';
import { site as siteScopes, type GeneralError } from '@curvenote/scms-core';
import type { SiteContextWithUser } from '@curvenote/scms-server';
import { sites, userHasSiteScope } from '@curvenote/scms-server';
import { GRANTABLE_SITE_ROLES, type GrantableSiteRole } from '../../siteRoles.js';
import { dbCountOtherSiteAdmins, dbGetSiteRolesOf } from './db.server.js';

/**
 * What Users & Access can ask for, for one person or several at once:
 *
 * - `grant`: give them `role` (adding people to the site).
 * - `set`: make `role` their only role on the site (the role dropdown, and Undo).
 * - `remove`: take away every role they have on the site.
 */
export const SiteUsersFormSchema = zfd
  .formData({
    intent: zfd.text(z.enum(['grant', 'set', 'remove'], 'Unknown change.')),
    userId: zfd.repeatable(z.array(zfd.text()).min(1, 'Choose someone.')),
    role: zfd.text(z.enum(GRANTABLE_SITE_ROLES, 'Choose a role.').optional()),
  })
  .refine((form) => form.intent === 'remove' || form.role, {
    message: 'Choose a role.',
    path: ['role'],
  });

export type SiteUsersForm = z.infer<typeof SiteUsersFormSchema>;

export type SiteUsersActionData = { ok: true; count: number } | { error: GeneralError };

export function failure(message: string, status: number) {
  return data({ error: { type: 'general', message } satisfies GeneralError }, { status });
}

/** The roles each person loses and gains, without changing anything yet. */
export function planChanges(
  form: SiteUsersForm,
  current: Map<string, SiteRole[]>,
): { userId: string; grant?: GrantableSiteRole; revoke: SiteRole[] }[] {
  return form.userId.map((userId) => {
    const roles = current.get(userId) ?? [];
    if (form.intent === 'remove') return { userId, revoke: roles };
    const role = form.role!;
    const grant = roles.includes(role) ? undefined : role;
    if (form.intent === 'grant') return { userId, grant, revoke: [] };
    return { userId, grant, revoke: roles.filter((r) => r !== role) };
  });
}

/**
 * Checks the whole request before anything changes, so it applies to everyone or no one:
 * nobody changes their own roles, only those who may manage admins give or take Admin, and the
 * site always keeps a person who is its Admin.
 */
export async function actionSiteUsers(ctx: SiteContextWithUser, form: SiteUsersForm) {
  if (form.userId.includes(ctx.user.id)) {
    return failure('You can’t change your own role. Ask another Admin.', 403);
  }
  const current = await dbGetSiteRolesOf(ctx.site.id, form.userId);
  const changes = planChanges(form, current);

  const touchesAdmin = changes.some(
    (c) => c.grant === SiteRole.ADMIN || c.revoke.includes(SiteRole.ADMIN),
  );
  if (touchesAdmin && !userHasSiteScope(ctx.user, siteScopes.users.admin, ctx.site.id)) {
    return failure('Only an Admin can give or take away the Admin role.', 403);
  }

  const losingAdmin = changes.filter((c) => c.revoke.includes(SiteRole.ADMIN)).map((c) => c.userId);
  if (losingAdmin.length > 0) {
    const remaining = await dbCountOtherSiteAdmins(ctx.site.id, losingAdmin);
    if (remaining === 0) {
      return failure('A site needs at least one Admin. Make someone else an Admin first.', 409);
    }
  }

  let count = 0;
  for (const change of changes) {
    // Grant before revoking, so someone changing role always has one.
    if (change.grant) {
      const result = await sites.users.grantSiteUserRole(ctx, {
        userId: change.userId,
        role: change.grant as SiteRole,
      });
      if (!result.ok) return failure(result.message, result.status);
    }
    for (const role of change.revoke) {
      const result = await sites.users.revokeSiteUserRole(ctx, { userId: change.userId, role });
      if (!result.ok) return failure(result.message, result.status);
    }
    if (change.grant || change.revoke.length) count += 1;
  }
  return { ok: true as const, count };
}
