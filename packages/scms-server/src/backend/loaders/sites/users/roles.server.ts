import type { SiteRole } from '@curvenote/scms-db';
import {
  KnownResendEvents,
  TrackEvent,
  addedByLabel,
  siteRoleEmailSubject,
} from '@curvenote/scms-core/server';
import type { SiteContextWithUser } from '../../../context.site.server.js';
import { SlackEventType } from '../../../services/slack.server.js';
import { dbAddSiteUserRole, dbGetUserWithSiteRoles, dbRemoveSiteUserRole } from './db.server.js';

export type SiteUserRolePayload = { userId: string; role: SiteRole };

export type SiteRoleFailure = { ok: false; status: number; message: string };

export type SiteRoleChange = { ok: true; info: string } | SiteRoleFailure;

type TargetUser = NonNullable<Awaited<ReturnType<typeof dbGetUserWithSiteRoles>>>;

const OWN_ROLES: SiteRoleFailure = {
  ok: false,
  status: 403,
  message: 'Users cannot modify their own roles',
};

async function withTargetUser(
  ctx: SiteContextWithUser,
  { userId, role }: SiteUserRolePayload,
  update: (user: TargetUser, hasRole: boolean) => Promise<SiteRoleChange>,
): Promise<SiteRoleChange> {
  const user = await dbGetUserWithSiteRoles(userId);
  if (!user) {
    return { ok: false, status: 404, message: 'no user found for provided userId' };
  }
  const hasRole = user.site_roles.some(
    (siteRole) => siteRole.site_id === ctx.site.id && siteRole.role === role,
  );
  return update(user, hasRole);
}

/**
 * Grant a site role to a user, then send the invitation email, Slack
 * notification and analytics event.
 *
 * **⚠️ IMPORTANT: Authorization is assumed to be done by the caller**: the
 * actor's scopes on `ctx.site` and the right to grant `role`.
 */
export async function grantSiteUserRole(
  ctx: SiteContextWithUser,
  payload: SiteUserRolePayload,
): Promise<SiteRoleChange> {
  const { role } = payload;
  return withTargetUser(ctx, payload, async (user, hasRole) => {
    if (ctx.user.id === user.id) {
      return OWN_ROLES;
    }
    if (hasRole) {
      return { ok: true, info: 'user already has the requested role' };
    }
    await dbAddSiteUserRole(ctx.site.id, user.id, role);

    if (user.email) {
      const siteName = ctx.site.title || ctx.site.name;
      const inviterName = ctx.user.display_name || ctx.user.username || undefined;
      const inviterEmail = ctx.user.email ?? undefined;
      await ctx.sendEmail({
        eventType: KnownResendEvents.SITE_INVITATION,
        to: user.email,
        subject: siteRoleEmailSubject(siteName, addedByLabel(inviterName, inviterEmail)),
        templateProps: {
          siteName,
          siteUrl: ctx.asBaseUrl(`/app/sites/${ctx.site.name}`),
          role: role.toLowerCase(),
          inviterName,
          inviterEmail,
          recipientName: user.display_name || undefined,
        },
      });
    }

    await ctx.sendSlackNotification({
      eventType: SlackEventType.SITE_ROLE_GRANTED,
      message: `User role ${role} granted to ${user.display_name}`,
      user: ctx.user,
      metadata: {
        grantedUserId: user.id,
        grantedUserEmail: user.email,
        site: ctx.site.name,
        role,
      },
    });

    await ctx.trackEvent(TrackEvent.SITE_ROLE_GRANTED, {
      grantedUserId: user.id,
      grantedUserEmail: user.email,
      grantedUserDisplayName: user.display_name,
      role,
    });

    await ctx.analytics.flush();

    return { ok: true, info: 'user role granted' };
  });
}

/**
 * Revoke a site role from a user, then send the Slack notification and
 * analytics event.
 *
 * **⚠️ IMPORTANT: Authorization is assumed to be done by the caller**: the
 * actor's scopes on `ctx.site` and the right to modify `role`.
 */
export async function revokeSiteUserRole(
  ctx: SiteContextWithUser,
  payload: SiteUserRolePayload,
): Promise<SiteRoleChange> {
  const { role } = payload;
  return withTargetUser(ctx, payload, async (user, hasRole) => {
    if (!hasRole) {
      return {
        ok: false,
        status: 422,
        message: 'user does not have specified role, cannot revoke it',
      };
    }
    if (ctx.user.id === user.id) {
      return OWN_ROLES;
    }

    await dbRemoveSiteUserRole(ctx.site.id, user.id, role);
    await ctx.sendSlackNotification({
      eventType: SlackEventType.SITE_ROLE_REVOKED,
      message: `User role ${role} revoked from ${user.display_name}`,
      user: ctx.user,
      metadata: {
        revokedUserId: user.id,
        revokedUserEmail: user.email,
        site: ctx.site.name,
        role,
      },
    });

    await ctx.trackEvent(TrackEvent.SITE_ROLE_REVOKED, {
      revokedUserId: user.id,
      revokedUserEmail: user.email,
      revokedUserDisplayName: user.display_name,
      role,
    });

    await ctx.analytics.flush();

    return { ok: true, info: 'user role revoked' };
  });
}
