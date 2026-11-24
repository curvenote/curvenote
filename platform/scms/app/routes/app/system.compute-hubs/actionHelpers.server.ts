import { data } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { ActivityType } from '@curvenote/scms-db';
import { compute, withValidFormData } from '@curvenote/scms-server';

const errorFields = { errorFields: { type: 'general' } };

const HttpsUrl = z
  .string()
  .trim()
  .max(2000)
  .url('Enter a full URL, starting with https://')
  .refine((url) => url.startsWith('https://'), 'Use an https URL');
const Optional = z.string().trim().max(500).optional();

export const ComputeHubSchema = zfd.formData({
  kind: zfd.text(z.enum(['BINDERHUB', 'JUPYTERHUB'])),
  url: zfd.text(HttpsUrl),
  title: zfd.text(z.string({ error: 'Give the hub a name' }).trim().min(1).max(200)),
  description: zfd.text(Optional),
  icon: zfd.text(HttpsUrl.optional()),
  client_proxy_url: zfd.text(HttpsUrl.optional()),
  git_puller_target_path: zfd.text(Optional),
});

const IdSchema = zfd.formData({ id: zfd.text(z.string().max(100)) });
const SiteAccessSchema = zfd.formData({
  id: zfd.text(z.string().max(100)),
  siteId: zfd.text(z.string({ error: 'Choose a site' }).max(100)),
});

const CheckHealthSchema = zfd.formData({
  hubId: zfd.text(z.string().max(100).optional()),
  kind: zfd.text(z.enum(['BINDERHUB', 'JUPYTERHUB']).optional()),
  url: zfd.text(z.string().max(2000).optional()),
});

/** What a hub of this kind keeps: icon, proxy and git-puller only mean something to a JupyterHub. */
export function hubInput(payload: z.infer<typeof ComputeHubSchema>): compute.ComputeHubInput {
  const jupyterhub = payload.kind === 'JUPYTERHUB';
  return {
    kind: payload.kind,
    url: payload.url,
    title: payload.title,
    description: payload.description ?? null,
    icon: jupyterhub ? (payload.icon ?? null) : null,
    client_proxy_url: jupyterhub ? (payload.client_proxy_url ?? null) : null,
    git_puller_target_path: jupyterhub ? (payload.git_puller_target_path ?? null) : null,
  };
}

function isUniqueViolation(error: unknown) {
  return (error as { code?: string } | null)?.code === 'P2002';
}

const alreadyRegistered = () =>
  data(
    {
      error: {
        type: 'general',
        message: 'A hub of that kind with that URL is registered already.',
      },
    },
    { status: 409 },
  );

export async function actionCreateHub(userId: string, formData: FormData) {
  return withValidFormData(
    ComputeHubSchema,
    formData,
    async (payload) => {
      try {
        const hub = await compute.dbCreateComputeHub(hubInput(payload));
        await compute.dbLogComputeHubActivity(userId, ActivityType.COMPUTE_HUB_CREATED, hub);
        return { success: true as const, message: `${hub.title} is registered` };
      } catch (error) {
        if (isUniqueViolation(error)) return alreadyRegistered();
        throw error;
      }
    },
    errorFields,
  );
}

export async function actionUpdateHub(userId: string, formData: FormData) {
  const id = IdSchema.safeParse(formData);
  if (!id.success || !(await compute.dbGetComputeHub(id.data.id))) {
    return data({ error: { type: 'general', message: 'Hub not found' } }, { status: 404 });
  }
  return withValidFormData(
    ComputeHubSchema,
    formData,
    async (payload) => {
      try {
        const hub = await compute.dbUpdateComputeHub(id.data.id, hubInput(payload));
        await compute.dbLogComputeHubActivity(userId, ActivityType.COMPUTE_HUB_UPDATED, hub);
        return { success: true as const, message: `${hub.title} is saved` };
      } catch (error) {
        if (isUniqueViolation(error)) return alreadyRegistered();
        throw error;
      }
    },
    errorFields,
  );
}

export async function actionDeleteHub(userId: string, formData: FormData) {
  const id = IdSchema.safeParse(formData);
  const hub = id.success ? await compute.dbGetComputeHub(id.data.id) : null;
  if (!hub) return data({ error: { type: 'general', message: 'Hub not found' } }, { status: 404 });
  if (!(await compute.dbDeleteComputeHub(hub.id))) {
    return data(
      {
        error: {
          type: 'general',
          message: `${hub.title} is on sites still, so it can’t be removed.`,
        },
      },
      { status: 409 },
    );
  }
  await compute.dbLogComputeHubActivity(userId, ActivityType.COMPUTE_HUB_DELETED, hub);
  return { success: true as const, message: `${hub.title} is removed` };
}

/** Checks a registered hub, or a hub before it is registered. Only system admins reach this. */
export async function actionCheckHealth(formData: FormData) {
  return withValidFormData(
    CheckHealthSchema,
    formData,
    async ({ hubId, kind, url }) => {
      if (hubId) {
        const hub = await compute.dbGetComputeHub(hubId);
        if (!hub)
          return data({ error: { type: 'general', message: 'Hub not found' } }, { status: 404 });
        return { health: await compute.checkComputeHub({ kind: hub.kind, url: hub.url }) };
      }
      if (!kind || !url) {
        return data(
          { error: { type: 'general', message: 'Enter the hub’s URL' } },
          { status: 400 },
        );
      }
      return { health: await compute.checkComputeHub({ kind, url }) };
    },
    errorFields,
  );
}

const hubNotFound = () =>
  data({ error: { type: 'general', message: 'Hub not found' } }, { status: 404 });

/** Attaches a hub to a site, so the site's admins can choose it on its Compute page. */
export async function actionAddSite(userId: string, formData: FormData) {
  return withValidFormData(
    SiteAccessSchema,
    formData,
    async ({ id, siteId }) => {
      const hub = await compute.dbGetComputeHub(id);
      if (!hub) return hubNotFound();
      const site = (await compute.dbListSitesForComputeHubs()).find((s) => s.id === siteId);
      if (!site)
        return data({ error: { type: 'general', message: 'Site not found' } }, { status: 404 });
      try {
        await compute.dbAddSiteComputeHub(site.id, hub.id);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        return data(
          { error: { type: 'general', message: `${hub.title} is on ${site.title} already.` } },
          { status: 409 },
        );
      }
      await compute.dbLogComputeHubActivity(
        userId,
        ActivityType.SITE_COMPUTE_HUB_ADDED,
        hub,
        site.id,
      );
      return { success: true as const, message: `${hub.title} is added to ${site.title}` };
    },
    errorFields,
  );
}

/** Detaches a hub from a site; the site and its kinds stop using it. */
export async function actionRemoveSite(userId: string, formData: FormData) {
  return withValidFormData(
    SiteAccessSchema,
    formData,
    async ({ id, siteId }) => {
      const hub = await compute.dbGetComputeHub(id);
      if (!hub) return hubNotFound();
      await compute.dbRemoveSiteComputeHub(siteId, hub.id);
      await compute.dbLogComputeHubActivity(
        userId,
        ActivityType.SITE_COMPUTE_HUB_REMOVED,
        hub,
        siteId,
      );
      return { success: true as const, message: `${hub.title} is removed from the site` };
    },
    errorFields,
  );
}
