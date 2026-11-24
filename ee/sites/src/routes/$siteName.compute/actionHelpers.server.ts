import { data } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { ActivityType, type Prisma } from '@curvenote/scms-db';
import { coerceToObject, TrackEvent } from '@curvenote/scms-core';
import type { SiteContextWithUser } from '@curvenote/scms-server';
import { compute, safeSiteMetadataUpdate, withValidFormData } from '@curvenote/scms-server';
import type { SiteThemeConfig } from '@curvenote/common';
import type { SiteAppData } from '../../backend/db.server.js';
import { logSiteActivity } from '../../themeConfig/siteActivity.server.js';
import {
  applyKindCompute,
  applySiteCompute,
  kindOverrides,
  readComputeLevels,
  serverSettings,
  siteComputeSettings,
  type ComputeSettings,
} from './compute.js';
import { HUB_INHERIT, HUB_KEEP, HUB_NONE } from './formState.js';

/** Compute comes with the site's plan: a system admin switches it on in Site > Advanced. */
export function siteHasCompute(site: { data?: Prisma.JsonValue | null }): boolean {
  return (site.data as SiteAppData | null)?.computeEnabled === true;
}

const errorFields = { errorFields: { type: 'general' } };

/** The settings this page saves to the theme config. The server is saved as a hub instead. */
const ComputeFlagsSchema = z
  .object({
    enable: z.boolean().optional(),
    notebookCompute: z.boolean().optional(),
    figureCompute: z.boolean().optional(),
    launchBinder: z.boolean().optional(),
    mecaBundle: z.boolean().optional(),
    openInServerRoot: z.boolean().optional(),
  })
  .strict();

const HubChoice = z.string().max(100);

const SaveSiteSchema = zfd.formData({
  settings: zfd.json(ComputeFlagsSchema),
  hub: zfd.text(HubChoice),
});
const SaveKindSchema = zfd.formData({
  kindName: zfd.text(z.string().max(200)),
  overrides: zfd.json(ComputeFlagsSchema),
  hub: zfd.text(HubChoice),
});
const CheckHealthSchema = zfd.formData({ hubId: zfd.text(z.string().max(100)) });

const notOnSite = () =>
  data(
    { error: { type: 'general', message: 'That compute hub isn’t on this site.' } },
    { status: 400 },
  );

/** One of the hubs a system admin has added to this site, or undefined. */
async function siteHub(ctx: SiteContextWithUser, hubId: string) {
  return (await compute.dbListSiteComputeHubAccess(ctx.site.id)).find((hub) => hub.id === hubId);
}

async function saveThemeConfig(
  ctx: SiteContextWithUser,
  update: (themeConfig: SiteThemeConfig | undefined) => SiteThemeConfig,
) {
  await safeSiteMetadataUpdate(ctx.site.id, (metadata) => {
    const updated = coerceToObject(metadata);
    updated.theme_config = update(
      updated.theme_config as SiteThemeConfig | undefined,
    ) as Prisma.JsonObject;
    return updated;
  });
}

async function logComputeSaved(ctx: SiteContextWithUser, summary: Record<string, unknown>) {
  await logSiteActivity(ctx, ActivityType.SITE_COMPUTE_UPDATED, summary);
  await ctx.trackEvent(TrackEvent.SITE_COMPUTE_UPDATED, summary);
}

/**
 * Saves the site's settings and hub. Choosing a hub, or none, removes any server from the theme
 * config, as the site API patches the hub in; `keep` leaves an unregistered server there.
 */
export async function actionSaveSiteCompute(ctx: SiteContextWithUser, formData: FormData) {
  return withValidFormData(
    SaveSiteSchema,
    formData,
    async ({ settings, hub }) => {
      const hubId = hub === HUB_NONE || hub === HUB_KEEP ? null : hub;
      if (hubId && !(await siteHub(ctx, hubId))) return notOnSite();

      await saveThemeConfig(ctx, (themeConfig) => {
        const kept =
          hub === HUB_KEEP
            ? serverSettings(siteComputeSettings(readComputeLevels(themeConfig)))
            : {};
        return applySiteCompute(themeConfig, { ...(settings as ComputeSettings), ...kept });
      });
      if (hub !== HUB_KEEP) await compute.dbSetSiteComputeHub(ctx.site.id, null, hubId);

      await logComputeSaved(ctx, {
        scope: 'site',
        hub_id: hubId,
        unregistered_server_kept: hub === HUB_KEEP,
        settings: Object.keys(settings),
      });
      return { info: 'Compute settings saved for the site.' };
    },
    errorFields,
  );
}

/**
 * Saves a kind's overrides and hub. A kind can't use a BinderHub while the site uses a JupyterHub:
 * a theme uses a dedicated hub instead of Binder, and a kind can't unset the site's.
 */
export async function actionSaveKindCompute(ctx: SiteContextWithUser, formData: FormData) {
  return withValidFormData(
    SaveKindSchema,
    formData,
    async ({ kindName, overrides, hub }) => {
      const kind = (ctx.site.submissionKinds ?? []).find((k) => k.name === kindName);
      if (!kind) {
        return data(
          { error: { type: 'general', message: `This site has no kind named ${kindName}.` } },
          { status: 400 },
        );
      }
      const hubId = hub === HUB_INHERIT || hub === HUB_KEEP ? null : hub;
      if (hubId) {
        const chosen = await siteHub(ctx, hubId);
        if (!chosen) return notOnSite();
        if (chosen.kind === 'BINDERHUB') {
          const links = await compute.dbListSiteComputeHubs(ctx.site.id);
          const themeConfig = (coerceToObject(ctx.site.metadata).theme_config ?? undefined) as
            SiteThemeConfig | undefined;
          const site = siteComputeSettings(
            readComputeLevels(compute.patchComputeHubs(themeConfig, links)),
          );
          if (site.dedicatedHub) {
            return data(
              {
                error: {
                  type: 'general',
                  message:
                    'The site uses a dedicated JupyterHub, so a kind can’t switch to a BinderHub.',
                },
              },
              { status: 400 },
            );
          }
        }
      }

      await saveThemeConfig(ctx, (themeConfig) => {
        const kept =
          hub === HUB_KEEP
            ? serverSettings(kindOverrides(readComputeLevels(themeConfig), kind.name))
            : {};
        return applyKindCompute(themeConfig, kind.name, {
          ...(overrides as ComputeSettings),
          ...kept,
        });
      });
      if (hub !== HUB_KEEP) await compute.dbSetSiteComputeHub(ctx.site.id, kind.id, hubId);

      await logComputeSaved(ctx, {
        scope: 'kind',
        kind: kind.name,
        hub_id: hubId,
        unregistered_server_kept: hub === HUB_KEEP,
        settings: Object.keys(overrides),
      });
      return { info: `Compute settings saved for ${kind.name}.` };
    },
    errorFields,
  );
}

/** Checks a hub on this site. Site admins can only check hubs a system admin added to it. */
export async function actionCheckHealth(ctx: SiteContextWithUser, formData: FormData) {
  return withValidFormData(
    CheckHealthSchema,
    formData,
    async ({ hubId }) => {
      const hub = await siteHub(ctx, hubId);
      if (!hub) return notOnSite();
      return { health: await compute.checkComputeHub({ kind: hub.kind, url: hub.url }) };
    },
    errorFields,
  );
}
