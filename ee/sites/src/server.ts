import type { JobRegistration, ServerExtension } from '@curvenote/scms-core';
import { getExtensionAdminActionHandlers } from './admin/actionHandlers.server.js';
import { getSafeDoiServiceConfig } from './admin/doiServiceAdmin.server.js';
import { crossrefDepositHandler } from './backend/jobs/crossrefDeposit.server.js';
import { crossrefPollHandler } from './backend/jobs/crossrefPoll.server.js';
import { doiServiceAddHandler } from './backend/jobs/doiServiceAdd.server.js';
import { doiDepositFailHandler } from './backend/jobs/failedJob.server.js';
import { doiNotifyHandler } from './backend/jobs/doiNotify.server.js';
import { DoiJobTypes } from './backend/jobs/names.js';
import { registerRoutes } from './routes.js';
import { extension as clientExtension } from './client.js';

function getJobs(): JobRegistration[] {
  return [
    { jobType: DoiJobTypes.CROSSREF_DEPOSIT, handler: crossrefDepositHandler },
    { jobType: DoiJobTypes.CROSSREF_POLL, handler: crossrefPollHandler },
    { jobType: DoiJobTypes.DOI_DEPOSIT_FAIL, handler: doiDepositFailHandler },
    { jobType: DoiJobTypes.DOI_SERVICE_ADD, handler: doiServiceAddHandler },
    { jobType: DoiJobTypes.DOI_NOTIFY, handler: doiNotifyHandler },
  ];
}

function getSafeAdminConfig(config: Record<string, unknown>): Record<string, unknown> {
  const featuredConfig =
    config.featured && typeof config.featured === 'object'
      ? (config.featured as Record<string, unknown>)
      : undefined;

  return {
    task: config.task,
    routes: config.routes,
    dataModels: config.dataModels,
    workflows: config.workflows,
    navigation: config.navigation,
    video:
      config.video && typeof config.video === 'object'
        ? {
            title: (config.video as Record<string, unknown>).title,
            url: (config.video as Record<string, unknown>).url,
            thumbnail: (config.video as Record<string, unknown>).thumbnail,
          }
        : undefined,
    doiService: getSafeDoiServiceConfig(config),
    featured: featuredConfig
      ? {
          title: featuredConfig.title,
          description: featuredConfig.description,
          sites: Array.isArray(featuredConfig.sites)
            ? (featuredConfig.sites as Record<string, unknown>[]).map((site) => ({
                title: site.title,
                url: site.url,
                thumbnail: site.thumbnail,
              }))
            : undefined,
        }
      : undefined,
  };
}

export const extension: ServerExtension = {
  ...clientExtension,
  registerRoutes,
  getSafeAdminConfig,
  getJobs,
  getExtensionAdminActionHandlers,
};
