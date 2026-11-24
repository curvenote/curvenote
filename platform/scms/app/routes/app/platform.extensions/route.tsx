import type { Route } from './+types/route';
import {
  withAppPlatformAdminContext,
  withValidFormData,
  getPrismaClient,
} from '@curvenote/scms-server';
import {
  PageFrame,
  PageViewsLayout,
  REPLACES_SECTION_MENU,
  shouldRevalidatePageView,
  useDeploymentConfig,
  sanitizeExtensionAdminConfig,
  usePageView,
  type PageView,
} from '@curvenote/scms-core';
import { Globe } from 'lucide-react';
import { extensions } from '../../../extensions/client';
import { extensions as serverExtensions } from '../../../extensions/server';
import { data } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { ExtensionAdminTabContent } from './ExtensionAdminTabContent';
import { ExternalSitesTab } from './ExternalSitesTab';
import { INSTALL_SITE_INTENT } from './ExtensionSitesPanel';
import { installExtensionSite, loadExtensionSites } from './extensionSites.server';

const EXTERNAL_SITES_TAB = 'external-sites';

export const handle = REPLACES_SECTION_MENU;
export const shouldRevalidate = shouldRevalidatePageView;

const extensionActionSchema = zfd.formData({
  intent: zfd.text(z.string().min(1, 'Intent is required')),
});

const installSiteSchema = zfd.formData({
  siteName: zfd.text(z.string().min(1, 'Site name is required')),
});

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppPlatformAdminContext(args, { redirectTo: '/app' });
  const prisma = await getPrismaClient();
  const sites = await prisma.site.findMany({
    where: { external: true },
    orderBy: { name: 'asc' },
    include: {
      domains: true,
      submissionKinds: true,
      collections: true,
    },
  });

  const extensionAdminConfigs: Record<string, Record<string, unknown> | undefined> = {};
  const rawExtensions = ctx.$config.app?.extensions as
    Record<string, Record<string, unknown>> | undefined;
  if (rawExtensions) {
    for (const [id, config] of Object.entries(rawExtensions)) {
      if (!config || typeof config !== 'object') continue;
      const ext = serverExtensions.find((e) => e.id.toLowerCase() === id.toLowerCase());
      const rawConfig = ext?.getExtensionConfiguration
        ? await ext.getExtensionConfiguration(ctx)
        : config;
      let safe: Record<string, unknown> | undefined;
      if (rawConfig != null && ext?.getSafeAdminConfig) {
        safe = ext.getSafeAdminConfig(rawConfig);
      }
      extensionAdminConfigs[id] =
        safe !== undefined ? sanitizeExtensionAdminConfig(safe) : undefined;
    }
  }

  const extensionSites = await loadExtensionSites(ctx, serverExtensions);

  return { sites, extensionAdminConfigs, extensionSites };
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppPlatformAdminContext(args, { redirectTo: '/app' });

  const formData = await args.request.formData();
  const parsed = extensionActionSchema.safeParse(formData);
  if (!parsed.success) {
    const message =
      parsed.error.issues.map((issue: { message: string }) => issue.message).join('; ') ||
      'Invalid form data';
    return data({ error: { type: 'general', message } }, { status: 400 });
  }
  const { intent } = parsed.data;

  if (intent === INSTALL_SITE_INTENT) {
    return withValidFormData(
      installSiteSchema,
      formData,
      ({ siteName }) => installExtensionSite(ctx, serverExtensions, siteName),
      { errorFields: { type: 'general' } },
    );
  }

  const actionHandlers = serverExtensions.flatMap(
    (e) => e.getExtensionAdminActionHandlers?.() ?? [],
  );
  const actionHandler = actionHandlers.find((h) => h.name === intent);
  if (actionHandler) {
    return actionHandler.handler(ctx, formData);
  }
  return data({ error: { type: 'general', message: 'Unknown intent' } }, { status: 400 });
}

function getExtensionTabLabel(extensionId: string): string {
  const clientExt = extensions.find((e) => e.id.toLowerCase() === extensionId.toLowerCase());
  return clientExt?.name ?? extensionId;
}

export default function ExtensionsPage({ loaderData }: Route.ComponentProps) {
  const { sites, extensionAdminConfigs, extensionSites } = loaderData;

  const deploymentConfig = useDeploymentConfig();
  const extensionsConfig = deploymentConfig.extensions ?? {};
  const extensionEntries = Object.entries(extensionsConfig);
  // Each configured extension, then External Sites, each a view in the page's own menu
  // (`?tab=<extension>`); an extension's id gives its icon.
  const views: PageView[] = [
    ...extensionEntries.map(([extensionId]) => ({
      id: extensionId,
      label: getExtensionTabLabel(extensionId),
      icon: extensionId,
    })),
    { id: EXTERNAL_SITES_TAB, label: 'External Sites', icon: <Globe /> },
  ];
  const view = usePageView(views);
  const extension = extensionsConfig[view];

  return (
    <PageViewsLayout
      title="Extensions"
      icon="platform.extensions"
      baseUrl="/app/platform/extensions"
      back={{ label: 'Platform', url: '/app/platform' }}
      views={views}
      current={view}
      extensions={extensions}
    >
      <PageFrame
        title="Extensions"
        subtitle="Manage extension configuration and external publishing sites"
      >
        <div className="space-y-2">
          {view !== EXTERNAL_SITES_TAB && extension ? (
            <ExtensionAdminTabContent
              key={view}
              extensionId={view}
              extension={extension}
              safeConfig={extensionAdminConfigs?.[view]}
              clientExtensions={extensions}
              sites={extensionSites[view]}
            />
          ) : (
            <ExternalSitesTab sites={sites} />
          )}
        </div>
      </PageFrame>
    </PageViewsLayout>
  );
}
