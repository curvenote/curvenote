import type { Route } from './+types/route';
import {
  DisableNotAllowedError,
  LastAdminError,
  getRoles,
  mayDisableUser,
  withAppPlatformAdminContext,
  withValidFormData,
} from '@curvenote/scms-server';
import { data } from 'react-router';
import {
  PageFrame,
  getBrandingFromMetaMatches,
  joinPageTitle,
  TrackEvent,
} from '@curvenote/scms-core';
import {
  approveAndNotifyUser,
  dbCountUsers,
  dbGetUsers,
  dbRejectUser,
  dbToggleUserDisabled,
  runPlatformUserAnalytics,
} from './db.server';
import { handleAssignRole, handleRemoveRole } from './actionHelpers.server';
import { PlatformUserList } from './PlatformUserList';
import { z } from 'zod';
import { zfd } from 'zod-form-data';

// Zod schema for form validation
const PlatformUserActionSchema = zfd.formData({
  intent: z.enum(['toggle-disabled', 'approve-user', 'reject-user', 'assign-role', 'remove-role']),
  userId: zfd.text(z.string()),
  disabled: zfd.text(z.string().transform((val) => val === 'true')).optional(),
  roleId: zfd.text(z.string()).optional(),
  userRoleId: zfd.text(z.string()).optional(),
});

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppPlatformAdminContext(args, { redirectTo: '/app' });
  const [total, items, availableRoles] = await Promise.all([
    dbCountUsers(),
    dbGetUsers(),
    getRoles(),
  ]);

  return {
    scopes: ctx.scopes,
    total,
    items,
    availableRoles,
  };
}

/**
 * The answer for a refused disable or reject: 403 without system:users:manage, 409 for the last
 * active admin; null for any other error.
 */
function disableRefusal(error: unknown) {
  if (error instanceof DisableNotAllowedError) {
    return data({ error: { type: 'general', message: error.message } }, { status: 403 });
  }
  if (error instanceof LastAdminError) {
    return data({ error: { type: 'general', message: error.message } }, { status: 409 });
  }
  return null;
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppPlatformAdminContext(args, { redirectTo: '/app' });
  const formData = await args.request.formData();

  return withValidFormData(PlatformUserActionSchema, formData, async (payload) => {
    switch (payload.intent) {
      case 'approve-user': {
        await approveAndNotifyUser(ctx, payload.userId);
        await runPlatformUserAnalytics(ctx, payload.userId, async () => {
          await ctx.trackEvent(TrackEvent.USER_APPROVED, {
            targetUserId: payload.userId,
          });
          await ctx.analytics.flush();
        });
        return { success: true };
      }
      case 'reject-user': {
        // Rejecting disables the user, so the same guards apply, inside the transaction
        let user: Awaited<ReturnType<typeof dbRejectUser>>;
        try {
          user = await dbRejectUser(payload.userId, ctx.user.id, (target) =>
            mayDisableUser(ctx.user, target, ctx.$config),
          );
        } catch (error) {
          const refusal = disableRefusal(error);
          if (refusal) return refusal;
          throw error;
        }
        await runPlatformUserAnalytics(ctx, payload.userId, async () => {
          await ctx.trackEvent(TrackEvent.USER_REJECTED, {
            targetUserId: payload.userId,
            targetUserEmail: user?.email,
            targetUserDisplayName: user?.display_name,
          });
          await ctx.analytics.flush();
        });
        return { success: true, user };
      }
      case 'toggle-disabled': {
        if (payload.disabled === undefined) {
          throw new Error('disabled field is required for toggle-disabled intent');
        }
        // Only system:users:manage disables an admin or the service account,
        // decided inside the transaction that writes, on the row as locked there
        let user: Awaited<ReturnType<typeof dbToggleUserDisabled>>;
        try {
          user = await dbToggleUserDisabled(
            payload.userId,
            payload.disabled,
            ctx.user.id,
            (target) => mayDisableUser(ctx.user, target, ctx.$config),
          );
        } catch (error) {
          const refusal = disableRefusal(error);
          if (refusal) return refusal;
          throw error;
        }
        await runPlatformUserAnalytics(ctx, payload.userId, async () => {
          await ctx.trackEvent(
            payload.disabled ? TrackEvent.USER_DISABLED : TrackEvent.USER_ENABLED,
            {
              targetUserId: payload.userId,
              targetUserEmail: user?.email,
              targetUserDisplayName: user?.display_name,
            },
          );
          await ctx.analytics.flush();
        });
        return { success: true, user };
      }
      case 'assign-role': {
        const result = await handleAssignRole(ctx, formData);
        const success =
          typeof result === 'object' &&
          result != null &&
          'success' in result &&
          (result as any).success === true;
        if (success) {
          await runPlatformUserAnalytics(ctx, payload.userId, async () => {
            await ctx.analytics.flush();
          });
        }
        return result;
      }
      case 'remove-role': {
        const result = await handleRemoveRole(ctx, formData);
        const success =
          typeof result === 'object' &&
          result != null &&
          'success' in result &&
          (result as any).success === true;
        if (success) {
          await runPlatformUserAnalytics(ctx, payload.userId, async () => {
            await ctx.analytics.flush();
          });
        }
        return result;
      }
      default: {
        throw new Error('Invalid intent');
      }
    }
  });
}

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Users', 'Platform Administration', branding.title) }];
};

export default function PlatformUsers({ loaderData }: Route.ComponentProps) {
  const { total, items, availableRoles } = loaderData;

  return (
    <PageFrame title="Users">
      <div className="mb-4 font-light text-left text-gray-600 dark:text-gray-400">
        Total Users: {total}
      </div>

      <PlatformUserList users={items} availableRoles={availableRoles} />
    </PageFrame>
  );
}
