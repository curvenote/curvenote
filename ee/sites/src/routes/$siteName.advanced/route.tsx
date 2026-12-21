import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { data } from 'react-router';
import {
  getPrismaClient,
  userHasScope,
  withAppSiteContext,
  validateFormData,
} from '@curvenote/scms-server';
import type { Prisma } from '@curvenote/scms-db';
import {
  SystemAdminBadge,
  PageFrame,
  ui,
  site as siteScopes,
  scopes,
  getBrandingFromMetaMatches,
  joinPageTitle,
  error404,
} from '@curvenote/scms-core';
import {
  actionSaveSiteRestriction,
  actionUpdateSiteByJson,
  actionUpdateSiteSettings,
  actionSetFontLicenseVerified,
} from './actionHelper.server.js';
import { actionSetDoiCustomPrefixEnabled } from './doiFlag.server.js';
import { DoiCustomPrefixForm } from './DoiCustomPrefixForm.js';
import { SubmissionSettingsForm } from './SubmissionSettingsForm.js';
import { SiteMetadataForm } from './SiteMetadataForm.js';
import { FontLicenseForm } from './FontLicenseForm.js';
import type { FontLicense, SiteThemeConfig } from '../../themeConfig/types.js';
import { SiteSettingsForm } from './SiteSettingsForm.js';
import type { SiteDTO } from '@curvenote/common';
import { getSiteWithAppData } from '../../backend/db.server.js';
import { dbCountSiteLiveRegistrations } from '../../backend/doi/db.server.js';
import type { SiteWithAppData } from '../../backend/db.server.js';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { useSiteCrumbs } from '../../sitesCrumb.js';
import { Input } from '@curvenote/design/input';

interface LoaderData {
  site: SiteDTO;
  siteWithAppData: SiteWithAppData;
  metadata: Prisma.JsonObject;
  liveDoiCount: number;
  canOverrideDoiLock: boolean;
  /** system:sites:doi-prefix:manage: the own-prefix switch and the admin badge. */
  canManageDoiPrefix: boolean;
  canManageCompute: boolean;
}

export async function loader(args: LoaderFunctionArgs): Promise<LoaderData> {
  const ctx = await withAppSiteContext(args, [siteScopes.update], {
    redirectTo: '/app',
    redirect: true,
  });

  // Get site with app-specific data (not exposed via public API)
  const siteWithAppData = await getSiteWithAppData(ctx.site.name);
  if (!siteWithAppData) throw error404('Site not found');

  const metadata = typeof ctx.site.metadata === 'object' ? ctx.site.metadata : {};

  // Filter out fields that are duplicated in the site table
  const {
    id, // eslint-disable-line @typescript-eslint/no-unused-vars
    name, // eslint-disable-line @typescript-eslint/no-unused-vars
    title, // eslint-disable-line @typescript-eslint/no-unused-vars
    description, // eslint-disable-line @typescript-eslint/no-unused-vars
    private: privateField, // eslint-disable-line @typescript-eslint/no-unused-vars
    ...filteredMetadata
  } = metadata as Prisma.JsonObject;

  const liveDoiCount = ctx.site.private
    ? 0
    : await dbCountSiteLiveRegistrations(await getPrismaClient(), ctx.site.id);

  return {
    site: ctx.siteDTO,
    siteWithAppData,
    metadata: filteredMetadata,
    liveDoiCount,
    canOverrideDoiLock: userHasScope(ctx.user, scopes.system.doi.overrideLock),
    // Every site admin opens this page; only this scope switches the own-prefix flag. A site
    // admin without it sees neither the own-prefix form nor the system admin badge here, and the
    // form's action asks the same scope
    canManageDoiPrefix: userHasScope(ctx.user, scopes.system.sites.doiPrefix.manage),
    // Compute is an add-on: only this scope switches it on or off for a site
    canManageCompute: userHasScope(ctx.user, scopes.system.computeHubs.manage),
  };
}

const FormActionSchema = zfd.formData({
  formAction: z.enum([
    'update-site',
    'restrict',
    'update-site-settings',
    'set-doi-custom-prefix',
    'font-license',
  ]),
});

export async function action(args: ActionFunctionArgs) {
  const ctx = await withAppSiteContext(args, [siteScopes.update]);

  const formData = await ctx.request.formData();

  // Validate formAction
  let payload: { formAction: string };
  try {
    payload = validateFormData(FormActionSchema, formData);
  } catch (error: any) {
    return data({ error: error.message ?? 'Invalid form action' }, { status: 400 });
  }

  const { formAction } = payload;

  if (formAction === 'update-site') {
    return actionUpdateSiteByJson(ctx, formData);
  } else if (formAction === 'restrict') {
    return actionSaveSiteRestriction(ctx, formData);
  } else if (formAction === 'update-site-settings') {
    return actionUpdateSiteSettings(ctx, formData);
  } else if (formAction === 'set-doi-custom-prefix') {
    return actionSetDoiCustomPrefixEnabled(ctx, formData);
  } else if (formAction === 'font-license') {
    return actionSetFontLicenseVerified(ctx, formData);
  }

  return data({ error: 'Invalid form action' }, { status: 400 });
}

export const meta: MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Site Settings', branding.title) }];
};

export default function Settings({ loaderData }: { loaderData: LoaderData }) {
  const {
    site,
    siteWithAppData,
    metadata,
    liveDoiCount,
    canOverrideDoiLock,
    canManageDoiPrefix,
    canManageCompute,
  } = loaderData;
  const breadcrumbs = useSiteCrumbs(site, 'Site Settings');

  return (
    <PageFrame
      breadcrumbs={breadcrumbs}
      title="Site Settings"
      subtitle={`Manage the settings for ${site.title}`}
    >
      <div className="flex flex-col space-y-5">
        {canManageDoiPrefix && <SystemAdminBadge />}
        <ui.Card className="px-6 py-4 gap-4">
          <h2>Site Information</h2>
          <p className="text-sm font-light">These fields cannot be changed.</p>
          <div className="space-y-4">
            <div>
              <label className="block mb-2 text-sm font-medium">Site ID</label>
              <Input className="max-w-sm font-mono" disabled value={site.id} />
            </div>
            <div>
              <label className="block mb-2 text-sm font-medium">Site Name</label>
              <Input className="max-w-sm" disabled value={site.name} />
            </div>
          </div>
        </ui.Card>
        <SiteSettingsForm
          site={site}
          siteWithAppData={siteWithAppData}
          liveDoiCount={liveDoiCount}
          canOverrideDoiLock={canOverrideDoiLock}
          canManageCompute={canManageCompute}
        />
        {canManageDoiPrefix && <DoiCustomPrefixForm siteWithAppData={siteWithAppData} />}
        <SubmissionSettingsForm site={site} />
        <FontLicenseForm
          license={metadata.font_license as FontLicense | undefined}
          fonts={(metadata.theme_config as SiteThemeConfig | undefined)?.fonts}
        />
        <SiteMetadataForm site={site} metadata={metadata} />
      </div>
    </PageFrame>
  );
}
