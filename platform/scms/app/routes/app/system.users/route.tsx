import type { Route } from './+types/route';
import {
  LastAdminError,
  requireScopes,
  withAppSystemContext,
  withValidFormData,
} from '@curvenote/scms-server';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { PageFrame, getBrandingFromMetaMatches, joinPageTitle, system } from '@curvenote/scms-core';
import { data, Link } from 'react-router';
import { dbCountSystemUsers, dbGetSystemUsers, dbUpdateUserSystemRole } from './db.server';
import { SystemUserList } from './SystemUserList';

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppSystemContext(args, [system.users.read], { redirectTo: '/app' });
  const [total, items] = await Promise.all([dbCountSystemUsers(), dbGetSystemUsers()]);
  return {
    scopes: ctx.scopes,
    total,
    items,
    currentUserId: ctx.user.id,
  };
}

/** updateSystemRole's fields: both are needed. */
const UpdateSystemRoleSchema = zfd.formData({
  userId: zfd.text(z.string()),
  systemRole: zfd.text(z.string()),
});

/** The scope each intent asks for; an unknown intent keeps its 400. */
const INTENT_SCOPES = new Map<string, string>([['updateSystemRole', system.users.manage]]);

export async function action(args: Route.ActionArgs) {
  // System admin only, like the system layout: an action runs without its parent's loader
  const ctx = await withAppSystemContext(args, [], { redirectTo: '/app' });

  const formData = await args.request.formData();
  const intent = formData.get('intent') as string;
  const userId = formData.get('userId') as string;

  // Each intent's own scope, before the try: a refusal is not an error to report
  const scope = INTENT_SCOPES.get(intent);
  if (scope) requireScopes(ctx.user, [scope], { redirectTo: '/app' });

  try {
    switch (intent) {
      case 'updateSystemRole': {
        // No user or role is the caller's mistake, a 400 before any write
        const valid = await withValidFormData(
          UpdateSystemRoleSchema,
          formData,
          async (payload) => ({ valid: true as const, ...payload }),
          { errorFields: { type: 'general' } },
        );
        if (!('valid' in valid)) return valid;
        const { systemRole } = valid;

        // Prevent users from changing their own system role
        if (userId === ctx.user.id) {
          return data({ error: 'You cannot change your own system role' }, { status: 400 });
        }

        const updatedUser = await dbUpdateUserSystemRole(ctx.user.id, userId, systemRole);
        return { success: true, user: updatedUser };
      }
      default: {
        return data({ error: 'Invalid intent' }, { status: 400 });
      }
    }
  } catch (error: any) {
    // The last active admin keeps the role
    if (error instanceof LastAdminError) {
      return data({ error: { type: 'general', message: error.message } }, { status: 409 });
    }
    console.log('error', error);
    return data({ error: error.message }, { status: 500 });
  }
}

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('System Users', 'System Administration', branding.title) }];
};

export default function SystemUsers({ loaderData }: Route.ComponentProps) {
  const { total, items, currentUserId } = loaderData;

  return (
    <PageFrame
      title="Users"
      description={
        <span>
          Use this page to manage users' system roles, use the{' '}
          <Link to="/app/platform/users">platform/users</Link> screen for all other functions.
        </span>
      }
    >
      <div className="mb-4 font-light text-left text-gray-600 dark:text-gray-400">
        Total Users: {total}
      </div>

      <SystemUserList users={items} currentUserId={currentUserId} />
    </PageFrame>
  );
}
