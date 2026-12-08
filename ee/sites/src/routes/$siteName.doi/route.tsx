import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
  ShouldRevalidateFunctionArgs,
} from 'react-router';
import { redirect } from 'react-router';
import type { SiteDTO } from '@curvenote/common';
import {
  DOI_CONTENT_TYPE,
  PageFrame,
  SITE_DOI_CONFIG_MODE,
  getBrandingFromMetaMatches,
  joinPageTitle,
  scopes,
  ui,
} from '@curvenote/scms-core';
import { getPrismaClient, userHasScope, withAppSiteContext } from '@curvenote/scms-server';
import { crossrefCredentialsFromConfig } from '../../backend/crossref/client.server.js';
import { getSiteWithAppData } from '../../backend/db.server.js';
import { dbGetDoiConfig, dbGetRoleBoundBy, toDTO } from '../../backend/doi/db.server.js';
import { dbGetJournal, dbJournalRegistrationState } from '../../backend/doi/journal.db.server.js';
import { dbGetSubmissionKindId, dbListKindMappings } from '../../backend/doi/kinds.db.server.js';
import type { EligibleKindDTO, SiteDoiConfigDTO, SiteJournalDTO } from '../../backend/doi/types.js';
import { runDoiIntent } from './actionHelper.server.js';
import { DoiRegistrationCard } from './DoiRegistrationCard.js';
import { DoiEligibleKindsCard } from './DoiEligibleKindsCard.js';
import { DoiSiteTypeCard } from './DoiSiteTypeCard.js';
import { DoiVersioningPolicyCard } from './DoiVersioningPolicyCard.js';
import { DoiSetup } from './DoiSetup.js';
import { DoiRoleAdminCard } from './DoiRoleAdminCard.js';
import { DoiAdvancedActionsCard } from './DoiAdvancedActionsCard.js';
import { DoiSetupNotice } from './DoiSetupNotice.js';
import { doiSetupNotice, isDoiSetUp } from './setupNotice.js';
import { resetConfirmDescription } from './doi.utils.js';
import { useJustSetUp } from './useJustSetUp.js';
import { useSiteCrumbs } from '../../sitesCrumb.js';

export interface LoaderData {
  site: SiteDTO;
  config: SiteDoiConfigDTO | null;
  doiCustomPrefixEnabled: boolean;
  /** system:doi:roles:manage: link, unlink and reset a Curvenote-linked role. */
  canManageDoiRoles: boolean;
  /**
   * The public half of api.crossref (never the password): Curvenote's prefix and the depositor
   * a customer grants access to. null when api.crossref is missing from the deployment's config.
   */
  crossref: { prefix: string; depositorEmail: string } | null;
  roleBoundBy?: { name: string; date: string };
  /** Empty until the site has a DOI setup: the card only shows then. */
  kinds: EligibleKindDTO[];
  journal: SiteJournalDTO | null;
  /** Title, DOI and ISSNs are read-only once the Site has live Journal Article registrations. */
  journalLocked: boolean;
  fromSubmission: { url: string; kindId: string } | null;
}

/** Site admins only: members hold site:doi:read, which does not open this screen. */
const REQUIRED_SCOPES = [scopes.site.doi.configure];

export async function loader(args: LoaderFunctionArgs): Promise<LoaderData> {
  const ctx = await withAppSiteContext(args, REQUIRED_SCOPES, {
    redirectTo: '/app',
    redirect: true,
  });
  // withAppSiteContext only checks site scopes; app:sites:doi:feature is the per-user preview
  // flag (granted through a Role, e.g. doi-preview) that actually gates this screen. ADMIN holds
  // it in its explicit list (and passes through system:admin while the helpers are in bypass mode).
  if (!userHasScope(ctx.user, scopes.app.sites.doi.feature)) {
    throw redirect('/app');
  }
  const prisma = await getPrismaClient();
  const [siteWithAppData, row] = await Promise.all([
    getSiteWithAppData(ctx.site.name),
    dbGetDoiConfig(prisma, ctx.site.id),
  ]);
  // The loader never calls Crossref: it only needs values from config.
  let crossref: LoaderData['crossref'] = null;
  try {
    const { prefix, depositorEmail } = crossrefCredentialsFromConfig(ctx.$config);
    crossref = { prefix, depositorEmail };
  } catch (error: any) {
    console.error('[doi]', error?.message);
  }
  const hasBoundRole = row?.mode === SITE_DOI_CONFIG_MODE.CUSTOM_PREFIX && Boolean(row.role);
  const [journal, registrationState] = row
    ? await Promise.all([
        dbGetJournal(prisma, ctx.site.id),
        dbJournalRegistrationState(prisma, ctx.site.id),
      ])
    : [null, null];
  const journalLocked = registrationState === 'locked';
  const submissionId = new URL(args.request.url).searchParams.get('submission');
  const fromKindId = submissionId
    ? await dbGetSubmissionKindId(prisma, { siteId: ctx.site.id, submissionId })
    : null;
  return {
    site: ctx.siteDTO,
    config: row ? toDTO(row) : null,
    doiCustomPrefixEnabled: siteWithAppData?.data?.doiCustomPrefixEnabled ?? false,
    canManageDoiRoles: userHasScope(ctx.user, scopes.system.doi.roles.manage),
    crossref,
    roleBoundBy: hasBoundRole ? await dbGetRoleBoundBy(prisma, ctx.site.id) : undefined,
    kinds: row ? await dbListKindMappings(prisma, ctx.site.id) : [],
    journal,
    journalLocked,
    fromSubmission:
      submissionId && fromKindId
        ? { url: `/app/sites/${ctx.site.name}/submissions/${submissionId}`, kindId: fromKindId }
        : null,
  };
}

export async function action(args: ActionFunctionArgs) {
  const ctx = await withAppSiteContext(args, REQUIRED_SCOPES);
  return runDoiIntent(ctx, await ctx.request.formData());
}

export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  const intent = formData?.get('intent');
  if (intent === 'search-journal' || intent === 'generate-journal-doi') {
    return false;
  }
  return defaultShouldRevalidate;
}

export const meta: MetaFunction<typeof loader> = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('DOI Registration', loaderData?.site?.title, branding.title) }];
};

export default function DoiRegistration({ loaderData }: { loaderData: LoaderData }) {
  const {
    site,
    config,
    doiCustomPrefixEnabled,
    canManageDoiRoles,
    crossref,
    roleBoundBy,
    kinds,
    journal,
    journalLocked,
    fromSubmission,
  } = loaderData;
  const breadcrumbs = useSiteCrumbs(site, 'DOI Registration');
  const siteTitle = site.title || site.name;
  const status = config?.status ?? null;
  const justSetUp = useJustSetUp(isDoiSetUp(status, kinds));
  const notice = doiSetupNotice({
    status,
    kinds,
    backUrl: fromSubmission?.url ?? null,
    justSetUp,
  });
  const journalKinds = kinds
    .filter((kind) => kind.doiContentType === DOI_CONTENT_TYPE.JOURNAL_ARTICLE)
    .map((kind) => kind.title);
  const resetDescription = resetConfirmDescription({
    siteTitle: site.title,
    journalTitle: journal?.title,
    journalKinds,
  });
  return (
    <PageFrame
      breadcrumbs={breadcrumbs}
      title="DOI Registration"
      subtitle={
        config
          ? 'Configure how this Site registers DOIs.'
          : `Set up DOIs for ${siteTitle}. You only do this once; it applies to every eligible article on the site.`
      }
    >
      <div className="flex flex-col space-y-5">
        {!crossref && (
          <ui.SimpleAlert
            type="error"
            message="DOI registration is not configured on this deployment. Ask a Curvenote engineer to set api.crossref."
          />
        )}
        {crossref && <DoiSetupNotice notice={notice} siteTitle={siteTitle} />}
        {crossref && !config && (
          <DoiSetup
            customPrefixEnabled={doiCustomPrefixEnabled}
            curvenotePrefix={crossref.prefix}
          />
        )}
        {crossref && config && (
          <>
            <DoiRegistrationCard
              config={config}
              customPrefixEnabled={doiCustomPrefixEnabled}
              depositorEmail={crossref.depositorEmail}
              canManageDoiRoles={canManageDoiRoles}
              roleBoundBy={roleBoundBy}
              journalTitle={journal?.title}
              resetDescription={resetDescription}
            />
            <DoiSiteTypeCard
              journal={journal}
              locked={journalLocked}
              onCurvenotePrefix={config.mode === SITE_DOI_CONFIG_MODE.CURVENOTE_PREFIX}
              prefix={config.prefix}
              siteTitle={siteTitle}
              journalKinds={journalKinds}
            />
            <DoiEligibleKindsCard
              kinds={kinds}
              kindsUrl={`/app/sites/${site.name}/kinds`}
              journalTitle={journal?.title ?? null}
              articleKindId={fromSubmission?.kindId ?? null}
            />
            <DoiVersioningPolicyCard />
            {canManageDoiRoles && config.mode === SITE_DOI_CONFIG_MODE.CUSTOM_PREFIX && (
              <DoiRoleAdminCard config={config} />
            )}
            {canManageDoiRoles && (
              <DoiAdvancedActionsCard
                config={config}
                siteTitle={site.title}
                resetDescription={resetDescription}
              />
            )}
          </>
        )}
      </div>
    </PageFrame>
  );
}
