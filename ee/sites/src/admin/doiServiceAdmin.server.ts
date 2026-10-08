import { obfuscateSecret } from '@curvenote/scms-core';
import { doiServiceConfigIssues } from '../backend/doiService/config.server.js';
import { hasCrossrefBlock } from '../backend/registration/config.server.js';
import type { DoiServiceAdminConfig } from './doiServiceAdmin.js';

function originAndPath(url: string) {
  try {
    const { origin, pathname } = new URL(url);
    return `${origin}${pathname === '/' ? '' : pathname}`;
  } catch {
    return url;
  }
}

function configProblem(sites: Record<string, unknown>): DoiServiceAdminConfig['configProblem'] {
  const issues = doiServiceConfigIssues(sites.doiService);
  if (issues.length === 0) {
    return null;
  }
  const blocksRegistration = hasCrossrefBlock(sites);
  const lead = blocksRegistration ? 'DOI registration is blocked' : 'Test connection is disabled';
  return { blocksRegistration, message: `${lead}: ${issues.join(' and ')}.` };
}

export function getSafeDoiServiceConfig(sites: Record<string, unknown>): DoiServiceAdminConfig {
  const { url, token } = (sites.doiService ?? {}) as { url?: unknown; token?: unknown };
  return {
    url: typeof url === 'string' ? originAndPath(url) : '',
    token: obfuscateSecret(token),
    configProblem: configProblem(sites),
  };
}
