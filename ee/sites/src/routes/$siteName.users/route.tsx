import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { SiteRole } from '@curvenote/scms-db';
import type { sites } from '@curvenote/scms-server';
import {
  withAppSiteContext,
  userHasSiteScopes,
  userHasSiteScope,
  withValidFormData,
} from '@curvenote/scms-server';
import {
  PageFrame,
  site as siteScopes,
  userTokens,
  getBrandingFromMetaMatches,
  joinPageTitle,
} from '@curvenote/scms-core';
import { dbGetSiteUsers, dtoSiteUsers } from './db.server.js';
import { SiteUsersFormSchema, actionSiteUsers } from './actionHelpers.server.js';
import {
  dbGetSiteServiceAccount,
  dbListTokensForUser,
  formatDefaultServiceAccountDisplayName,
} from '../../backend/serviceAccount/db.server.js';
import {
  primarySiteRole,
  type GrantableSiteRole,
  type ServiceAccountRole,
} from '../../siteRoles.js';
import { useSiteCrumbs } from '../../sitesCrumb.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@curvenote/design/tabs';
import { UsersTab, type SiteUserRow } from './UsersTab.js';
import {
  ServiceAccountTab,
  type ServiceAccountData,
  type ServiceAccountPermissions,
} from './ServiceAccountTab.js';

interface LoaderData {
  users: SiteUserRow[];
  site: ReturnType<typeof sites.formatSiteDTO>;
  canUpdateRoles: boolean;
  canModifyAdminRoles: boolean;
  canViewServiceAccount: boolean;
  serviceAccount: ServiceAccountData | null;
  serviceAccountPermissions: ServiceAccountPermissions;
  defaultServiceAccountName: string;
  apiUrl: string;
}

export const meta: MetaFunction<typeof loader> = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [
    {
      title: joinPageTitle(
        'Users & Access',
        (loaderData as LoaderData)?.site?.title,
        branding.title,
      ),
    },
  ];
};

export async function loader(args: LoaderFunctionArgs): Promise<LoaderData | { error: string }> {
  const ctx = await withAppSiteContext(args, [siteScopes.users.list], {
    redirectTo: '/app',
    redirect: true,
  });
  const has = (scope: string) => userHasSiteScope(ctx.user, scope, ctx.site.id);

  const canUpdateRoles = userHasSiteScopes(
    ctx.user,
    [siteScopes.users.update, siteScopes.users.delete],
    ctx.site.id,
  );
  const canModifyAdminRoles = canUpdateRoles && has(siteScopes.users.admin);

  // `list` shows the tab, `read` loads the account and its tokens, and the rest show or hide each
  // control. The service account's own route checks every one of them again.
  const serviceAccountPermissions: ServiceAccountPermissions = {
    canRead: has(siteScopes.serviceAccount.read),
    canCreate: has(siteScopes.serviceAccount.create),
    canDelete: has(siteScopes.serviceAccount.delete),
    canCreateTokens: has(siteScopes.serviceAccount.tokens.create),
    canDeleteTokens: has(siteScopes.serviceAccount.tokens.delete),
  };

  const dbo = await dbGetSiteUsers(ctx.site.name);
  if (!dbo) return { error: 'Failed to get site users' };
  const users: SiteUserRow[] = dtoSiteUsers(dbo)
    .map((user) => {
      const role = primarySiteRole(user.site_roles) as GrantableSiteRole | undefined;
      const isAdmin = user.site_roles.includes(SiteRole.ADMIN);
      return {
        id: user.id,
        name: user.display_name || user.email || 'Unknown user',
        email: user.email,
        role,
        otherRoles: user.site_roles.filter((r) => r !== role).length,
        joined: user.joined,
        // The server refuses anything else too; this only hides what would be refused.
        canChange: user.id !== ctx.user.id && canUpdateRoles && (!isAdmin || canModifyAdminRoles),
      };
    })
    // By name, so a row stays put when its role changes.
    .sort((a, b) => a.name.localeCompare(b.name));

  let serviceAccount: ServiceAccountData | null = null;
  if (serviceAccountPermissions.canRead) {
    const serviceUser = await dbGetSiteServiceAccount(ctx.site.id);
    const tokens = serviceUser ? await dbListTokensForUser(serviceUser.id) : [];
    serviceAccount = {
      user: serviceUser
        ? {
            id: serviceUser.id,
            display_name: serviceUser.display_name,
            role: (serviceUser.site_roles[0]?.role ?? null) as ServiceAccountRole | null,
            date_created: serviceUser.date_created,
          }
        : null,
      tokens: tokens.map((t) => userTokens.toToken(t)),
    };
  }

  return {
    users,
    site: ctx.siteDTO,
    canUpdateRoles,
    canModifyAdminRoles,
    canViewServiceAccount: has(siteScopes.serviceAccount.list),
    serviceAccount,
    serviceAccountPermissions,
    defaultServiceAccountName: formatDefaultServiceAccountDisplayName(ctx.site.title),
    apiUrl: `${new URL(args.request.url).host}/v1`,
  };
}

/** Giving, changing and taking away people's roles. The service account has its own route. */
export async function action(args: ActionFunctionArgs) {
  // Without the scopes this is a hard 403: the screen hides these controls from anyone without them.
  const ctx = await withAppSiteContext(args, [siteScopes.users.update, siteScopes.users.delete], {
    redirect: false,
  });
  return withValidFormData(
    SiteUsersFormSchema,
    await args.request.formData(),
    (form) => actionSiteUsers(ctx, form),
    { errorFields: { type: 'general' } },
  );
}

/**
 * The service account's token, once made, is only in the create dialog's fetcher: reloading the
 * page's data then would be harmless, but skip it as Settings › API tokens does.
 */
export default function Users({ loaderData }: { loaderData: LoaderData }) {
  const { site, canViewServiceAccount } = loaderData;
  const breadcrumbs = useSiteCrumbs(site, 'Users & Access');

  const users = (
    <UsersTab
      site={site.title}
      users={loaderData.users}
      canUpdateRoles={loaderData.canUpdateRoles}
      canModifyAdminRoles={loaderData.canModifyAdminRoles}
    />
  );

  return (
    <PageFrame
      breadcrumbs={breadcrumbs}
      title="Users & Access"
      description={`Manage users, access and service accounts for ${site.title}.`}
    >
      {canViewServiceAccount ? (
        <Tabs defaultValue="users" className="gap-4">
          <TabsList>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="service-accounts">Service accounts</TabsTrigger>
          </TabsList>
          <TabsContent value="users">{users}</TabsContent>
          <TabsContent value="service-accounts">
            <ServiceAccountTab
              site={site.title}
              action={`/app/sites/${site.name}/users/service-account`}
              serviceAccount={loaderData.serviceAccount}
              permissions={loaderData.serviceAccountPermissions}
              defaultName={loaderData.defaultServiceAccountName}
              apiUrl={loaderData.apiUrl}
            />
          </TabsContent>
        </Tabs>
      ) : (
        users
      )}
    </PageFrame>
  );
}
