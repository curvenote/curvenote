import type { Route } from './+types/route';
import {
  ADMIN_LOCKOUT_SCOPES,
  NOT_FOR_ADMIN_SCOPES,
  SYSTEM_ROLES,
  getRoles,
  requireScopes,
  systemRoleMayHoldSystemScopes,
  withAppSystemContext,
} from '@curvenote/scms-server';
import {
  PageFrame,
  PageViewsLayout,
  REPLACES_SECTION_MENU,
  shouldRevalidatePageView,
  SectionWithHeading,
  flattenScopeTree,
  system,
  useMenuCrumb,
  usePageView,
  type GeneralError,
  type PageView,
} from '@curvenote/scms-core';
import { RolesList } from './RolesList';
import { AddRoleForm } from './AddRoleForm';
import { GraduationCap, ShieldCheck } from 'lucide-react';
import { data } from 'react-router';
import { handleCreateRole, handleUpdateRole, handleDeleteRole } from './actionHelpers.server';
import {
  handleDeleteSystemRoleScopes,
  handleUpdateSystemRoleScopes,
} from './systemRoleActionHelpers.server';
import { SystemRoleScopeMatrix } from './SystemRoleScopeMatrix';
import { getAllSystemRoleScopes } from './systemRoleScopes.server';
import { extensions } from '../../../extensions/client';

/** Custom and system roles, each a view in the page's own menu (`?tab=system-roles`). */
const ROLE_VIEWS: PageView[] = [
  { id: 'custom-roles', label: 'Custom Roles', icon: <GraduationCap /> },
  { id: 'system-roles', label: 'System Roles', icon: <ShieldCheck /> },
];

export const handle = REPLACES_SECTION_MENU;
export const shouldRevalidate = shouldRevalidatePageView;

export const meta: Route.MetaFunction = () => {
  return [
    { title: 'Role Management - System Administration' },
    { name: 'description', content: 'Manage custom roles and permissions' },
  ];
};

export async function loader(args: Route.LoaderArgs) {
  await withAppSystemContext(args, [system.roles.read]);
  const { extensions: serverExtensions } = await import('../../../extensions/server');
  const [roles, systemRoleScopes] = await Promise.all([getRoles(), getAllSystemRoleScopes()]);
  // Each installed extension's scopes, so the matrix can say which extension registers a scope
  const extensionScopes = serverExtensions
    .map((extension) => ({
      id: extension.id,
      scopes: flattenScopeTree(extension.getScopes?.() ?? {}),
    }))
    .filter((extension) => extension.scopes.length > 0);
  return {
    roles,
    systemRoleScopes,
    extensionScopes,
    notForAdminScopes: Object.keys(NOT_FOR_ADMIN_SCOPES),
    adminLockoutScopes: [...ADMIN_LOCKOUT_SCOPES],
    // The server's own rule, so the matrix offers system:* only where a save accepts it
    systemScopeRoles: SYSTEM_ROLES.filter(systemRoleMayHoldSystemScopes),
  };
}

/** The scope each intent asks for; an unknown intent keeps its 400. */
const INTENT_SCOPES = new Map<string, string>([
  ['create', system.roles.manage],
  ['update', system.roles.manage],
  ['delete', system.roles.manage],
  ['system-role-update', system.systemRoles.manage],
  ['system-role-delete', system.systemRoles.manage],
]);

export async function action(args: Route.ActionArgs) {
  // System admin only, like the system layout: an action runs without its parent's loader
  const ctx = await withAppSystemContext(args, []);

  const formData = await args.request.formData();
  const intent = formData.get('intent');

  if (typeof intent !== 'string' || intent.length === 0) {
    return data(
      { error: { type: 'general', message: 'Intent not set' } as GeneralError },
      { status: 400 },
    );
  }

  // Each intent's own scope, before the try: a refusal is not an error to report
  const scope = INTENT_SCOPES.get(intent);
  if (scope) requireScopes(ctx.user, [scope]);

  try {
    switch (intent) {
      case 'create':
        return handleCreateRole(ctx, formData);
      case 'update':
        return handleUpdateRole(ctx, formData);
      case 'delete':
        return handleDeleteRole(ctx, formData);
      case 'system-role-update':
        return handleUpdateSystemRoleScopes(ctx, formData);
      case 'system-role-delete':
        return handleDeleteSystemRoleScopes(ctx, formData);
      default:
        return data(
          { error: { type: 'general', message: `Invalid intent: ${intent}` } as GeneralError },
          { status: 400 },
        );
    }
  } catch (error) {
    console.error('Action error:', error);
    return data(
      {
        error: {
          type: 'general',
          message: error instanceof Error ? error.message : 'An unexpected error occurred',
        } as GeneralError,
      },
      { status: 500 },
    );
  }
}

export default function RolesPage({ loaderData }: Route.ComponentProps) {
  const {
    roles,
    systemRoleScopes,
    extensionScopes,
    notForAdminScopes,
    systemScopeRoles,
    adminLockoutScopes,
  } = loaderData;

  const view = usePageView(ROLE_VIEWS);
  const systemCrumb = useMenuCrumb('system', { label: 'System', href: '/app/system' });
  const breadcrumbs = [systemCrumb, { label: 'Roles', isCurrentPage: true }];

  return (
    <PageViewsLayout
      title="Roles"
      icon="graduation-cap"
      baseUrl="/app/system/roles"
      back={{ label: 'System Settings', url: '/app/system' }}
      views={ROLE_VIEWS}
      current={view}
      extensions={extensions}
    >
      <PageFrame
        title="Role Management"
        subtitle="Create and manage custom roles with specific permissions"
        breadcrumbs={breadcrumbs}
      >
        {view === 'custom-roles' ? (
          <div className="space-y-2">
            <AddRoleForm />

            <SectionWithHeading heading="Existing Roles" icon={GraduationCap}>
              <RolesList roles={roles} />
            </SectionWithHeading>
          </div>
        ) : (
          <SectionWithHeading heading="System Roles">
            <SystemRoleScopeMatrix
              roles={systemRoleScopes}
              extensions={extensionScopes}
              notForAdmin={notForAdminScopes}
              systemScopeRoles={systemScopeRoles}
              lockoutScopes={adminLockoutScopes}
            />
          </SectionWithHeading>
        )}
      </PageFrame>
    </PageViewsLayout>
  );
}
