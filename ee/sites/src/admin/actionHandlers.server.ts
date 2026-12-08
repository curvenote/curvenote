import { z } from 'zod';
import { zfd } from 'zod-form-data';
import type { Context, ExtensionAdminActionHandler } from '@curvenote/scms-core';
import { checkDoiService } from '../backend/doiService/client.server.js';
import { doiServiceFromConfig } from '../backend/doiService/config.server.js';
import {
  SitesRouterError,
  checkDomains,
  createSitesRoute,
  deleteSitesRoute,
  listSitesRoutes,
  updateSitesRoute,
} from '../backend/sitesRouter/db.server.js';
import type { SitesRouterRoute } from '../backend/sitesRouter/validate.js';
import { DOI_SERVICE_TEST_INTENT, type DoiServiceTestResult } from './doiServiceAdmin.js';
import {
  SITES_ROUTER_CREATE_INTENT,
  SITES_ROUTER_DELETE_INTENT,
  SITES_ROUTER_LIST_INTENT,
  SITES_ROUTER_UPDATE_INTENT,
  type SitesRouterListResult,
  type SitesRouterRow,
  type SitesRouterSaveResult,
} from './sitesRouterAdmin.js';

async function testDoiServiceConnection(ctx: Context): Promise<DoiServiceTestResult> {
  let service;
  try {
    service = doiServiceFromConfig(ctx.$config);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { error: { type: 'general', message } };
  }
  const check = await checkDoiService(service);
  if (check.state === 'failed') {
    return { error: { type: 'general', message: check.reason } };
  }
  return { success: true, origin: service.origin };
}

const text = zfd.text(z.string({ error: 'is required' }));
const createSchema = zfd.formData({ slug: text, domain: text });
const updateSchema = zfd.formData({ currentSlug: text, slug: text, domain: text });
const deleteSchema = zfd.formData({ slug: text });

type ErrorResult = { error: { type: 'general'; message: string } };

/** Run `fn` on valid form data; invalid input or a SitesRouterError becomes an error result. */
async function withSitesRouterInput<T, R>(
  schema: z.ZodType<T>,
  formData: FormData,
  fn: (payload: T) => Promise<R>,
): Promise<R | ErrorResult> {
  const parsed = schema.safeParse(formData);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => `${issue.path.join('.')} ${issue.message}`)
      .join('; ');
    return { error: { type: 'general', message } };
  }
  try {
    return await fn(parsed.data);
  } catch (error) {
    if (error instanceof SitesRouterError) {
      return { error: { type: 'general', message: error.message } };
    }
    throw error;
  }
}

async function withChecks(routes: SitesRouterRoute[]): Promise<SitesRouterRow[]> {
  const checks = await checkDomains(routes.map((route) => route.domain));
  return routes.map((route) => ({ ...route, check: checks[route.domain] ?? { attached: false } }));
}

async function listRoutes(): Promise<SitesRouterListResult> {
  return { success: true, routes: await withChecks(await listSitesRoutes()) };
}

function createRoute(ctx: Context, formData: FormData): Promise<SitesRouterSaveResult> {
  return withSitesRouterInput(createSchema, formData, async ({ slug, domain }) => {
    const route = await createSitesRoute(slug, domain, ctx.user?.id ?? null);
    const [row] = await withChecks([route]);
    return { success: true as const, route: row };
  });
}

function updateRoute(_ctx: Context, formData: FormData): Promise<SitesRouterSaveResult> {
  return withSitesRouterInput(updateSchema, formData, async ({ currentSlug, slug, domain }) => {
    const route = await updateSitesRoute(currentSlug, { slug, domain });
    const [row] = await withChecks([route]);
    return { success: true as const, route: row };
  });
}

function deleteRoute(_ctx: Context, formData: FormData): Promise<SitesRouterSaveResult> {
  return withSitesRouterInput(deleteSchema, formData, async ({ slug }) => {
    return { success: true as const, deleted: await deleteSitesRoute(slug) };
  });
}

export function getExtensionAdminActionHandlers(): ExtensionAdminActionHandler[] {
  return [
    { name: DOI_SERVICE_TEST_INTENT, handler: testDoiServiceConnection },
    { name: SITES_ROUTER_LIST_INTENT, handler: listRoutes },
    { name: SITES_ROUTER_CREATE_INTENT, handler: createRoute },
    { name: SITES_ROUTER_UPDATE_INTENT, handler: updateRoute },
    { name: SITES_ROUTER_DELETE_INTENT, handler: deleteRoute },
  ];
}
