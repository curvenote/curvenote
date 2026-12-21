import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
  ShouldRevalidateFunctionArgs,
} from 'react-router';
import { data } from 'react-router';
import { compute, userHasSiteScope, withAppSiteContext } from '@curvenote/scms-server';
import {
  PageFrame,
  getBrandingFromMetaMatches,
  joinPageTitle,
  scopes,
  type ComputeHubDTO,
} from '@curvenote/scms-core';
import type { SiteDTO, SiteThemeConfig } from '@curvenote/common';
import { useSiteCrumbs } from '../../sitesCrumb.js';
import {
  actionCheckHealth,
  actionSaveKindCompute,
  actionSaveSiteCompute,
  siteHasCompute,
} from './actionHelpers.server.js';
import type { ComputeSettings } from './compute.js';
import {
  kindComputeSettings,
  kindOverrides,
  readComputeLevels,
  serverSettings,
  siteComputeSettings,
} from './compute.js';
import { ComputeUpsell } from './ComputeUpsell.js';
import { upsellUser } from './upsellUser.js';
import { HUB_INHERIT, HUB_KEEP, HUB_NONE } from './formState.js';
import { HubsTable, type SiteHub, type UnregisteredUse } from './HubsTable.js';
import type { UnregisteredServer } from './HubSelect.js';
import { KindOverrides } from './KindOverrides.js';
import { SiteComputeForm } from './SiteComputeForm.js';

interface ComputeData {
  site: SiteDTO;
  computeEnabled: true;
  /** The hubs a system admin has added to the site, which it and its kinds choose from */
  hubs: ComputeHubDTO[];
  /** What every article gets, the site's hub included */
  settings: ComputeSettings;
  /** The site's hub: a hub id, `none` or `keep` */
  hub: string;
  unregistered?: UnregisteredServer;
  kinds: {
    name: string;
    title: string | null;
    overrides: ComputeSettings;
    effective: ComputeSettings;
    /** The kind's hub: a hub id, `inherit` or `keep` */
    hub: string;
    unregistered?: UnregisteredServer;
  }[];
  canUpdate: boolean;
}

/** A site that compute hasn't been added to only gets the upsell. */
type LoaderData =
  | ComputeData
  | {
      site: SiteDTO;
      computeEnabled: false;
      user: { name: string; role: string };
    };

/** The server in these settings, when the theme config holds one that no hub put there. */
function unregisteredServer(settings: ComputeSettings): UnregisteredServer | undefined {
  const server = serverSettings(settings);
  if (server.dedicatedHub?.url) return { kind: 'JUPYTERHUB', url: server.dedicatedHub.url };
  if (server.binderUrlOverride) return { kind: 'BINDERHUB', url: server.binderUrlOverride };
  return undefined;
}

export async function loader(args: LoaderFunctionArgs): Promise<LoaderData> {
  const ctx = await withAppSiteContext(args, [scopes.site.compute.read], {
    redirectTo: '/app',
    redirect: true,
  });
  if (!siteHasCompute(ctx.site)) {
    return {
      site: ctx.siteDTO,
      computeEnabled: false,
      user: upsellUser(ctx.user, ctx.site.id),
    };
  }

  const [hubs, links] = await Promise.all([
    compute.dbListSiteComputeHubAccess(ctx.site.id),
    compute.dbListSiteComputeHubs(ctx.site.id),
  ]);
  const metadata = (ctx.site.metadata ?? {}) as { theme_config?: SiteThemeConfig };
  // What the theme config holds, and what the site API sends once the hubs are patched in
  const stored = readComputeLevels(metadata.theme_config);
  const levels = readComputeLevels(compute.patchComputeHubs(metadata.theme_config, links));
  const siteLink = links.find((link) => !link.kind_id);
  const siteUnregistered = siteLink ? undefined : unregisteredServer(siteComputeSettings(stored));

  return {
    site: ctx.siteDTO,
    computeEnabled: true,
    hubs: hubs.map((hub) => compute.formatComputeHubDTO(hub)),
    settings: siteComputeSettings(levels),
    hub: siteLink?.compute_hub.id ?? (siteUnregistered ? HUB_KEEP : HUB_NONE),
    unregistered: siteUnregistered,
    kinds: (ctx.site.submissionKinds ?? []).map((kind) => {
      const link = links.find((l) => l.kind_id === kind.id);
      const unregistered = link ? undefined : unregisteredServer(kindOverrides(stored, kind.name));
      return {
        name: kind.name,
        title: (kind.content as { title?: string } | null)?.title ?? null,
        overrides: kindOverrides(levels, kind.name),
        effective: kindComputeSettings(levels, kind.name),
        hub: link?.compute_hub.id ?? (unregistered ? HUB_KEEP : HUB_INHERIT),
        unregistered,
      };
    }),
    canUpdate: userHasSiteScope(ctx.user, scopes.site.compute.update, ctx.site.id),
  };
}

export async function action(args: ActionFunctionArgs) {
  const ctx = await withAppSiteContext(args, [scopes.site.compute.read]);
  if (!siteHasCompute(ctx.site)) {
    return data(
      { error: { type: 'general', message: 'Compute is not available for this site' } },
      { status: 404 },
    );
  }
  const formData = await args.request.formData();
  const intent = formData.get('intent');

  if (intent === 'check-health') return actionCheckHealth(ctx, formData);

  if (!userHasSiteScope(ctx.user, scopes.site.compute.update, ctx.site.id)) {
    return data(
      { error: { type: 'general', message: 'You can’t change this site’s compute settings.' } },
      { status: 403 },
    );
  }
  if (intent === 'save-site') return actionSaveSiteCompute(ctx, formData);
  if (intent === 'save-kind') return actionSaveKindCompute(ctx, formData);
  return data({ error: { type: 'general', message: 'Invalid intent' } }, { status: 400 });
}

/** A health check changes nothing, so it doesn't reload the page's settings. */
export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formData?.get('intent') === 'check-health') return false;
  return defaultShouldRevalidate;
}

export const meta: MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Compute', branding.title) }];
};

/** Every hub on the site, with what uses it. */
function siteHubs(loaderData: ComputeData): SiteHub[] {
  return loaderData.hubs.map((hub) => ({
    hub,
    usedBy: [
      ...(loaderData.hub === hub.id ? ['The site'] : []),
      ...loaderData.kinds
        .filter((kind) => kind.hub === hub.id)
        .map((kind) => kind.title || kind.name),
    ],
  }));
}

export default function Compute({ loaderData }: { loaderData: LoaderData }) {
  const breadcrumbs = useSiteCrumbs(loaderData.site, 'Compute');
  const subtitle = `Where and how readers run the code in ${loaderData.site.title}’s submissions`;
  if (!loaderData.computeEnabled) {
    return (
      <PageFrame breadcrumbs={breadcrumbs} title="Compute" subtitle={subtitle}>
        <ComputeUpsell site={loaderData.site} user={loaderData.user} />
      </PageFrame>
    );
  }
  return <ComputePage loaderData={loaderData} breadcrumbs={breadcrumbs} subtitle={subtitle} />;
}

function ComputePage({
  loaderData,
  breadcrumbs,
  subtitle,
}: {
  loaderData: ComputeData;
  breadcrumbs: ReturnType<typeof useSiteCrumbs>;
  subtitle: string;
}) {
  const { site, hubs, settings, hub, unregistered, kinds, canUpdate } = loaderData;
  const unregisteredInUse: UnregisteredUse[] = [
    ...(unregistered ? [{ server: unregistered, usedBy: 'The site' }] : []),
    ...kinds.flatMap((kind) =>
      kind.unregistered ? [{ server: kind.unregistered, usedBy: kind.title || kind.name }] : [],
    ),
  ];
  // With no hub to run on, the site has no compute to set up
  const hasCompute = hubs.length > 0 || unregisteredInUse.length > 0;

  return (
    <PageFrame
      breadcrumbs={breadcrumbs}
      title="Compute"
      subtitle={subtitle}
      containerClassName="space-y-8"
    >
      <HubsTable site={site} hubs={siteHubs(loaderData)} unregistered={unregisteredInUse} />
      {hasCompute && (
        <>
          <SiteComputeForm
            settings={settings}
            hub={hub}
            hubs={hubs}
            unregistered={unregistered}
            canUpdate={canUpdate}
          />
          <KindOverrides
            kinds={kinds}
            site={settings}
            siteHub={hub}
            hubs={hubs}
            canUpdate={canUpdate}
          />
        </>
      )}
    </PageFrame>
  );
}
