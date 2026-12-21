import { useRouteLoaderData } from 'react-router';
import {
  getExtensionCheckServicesFromServerConfig,
  useDeploymentConfig,
  withoutHiddenCheckServices,
} from '@curvenote/scms-core';
import type { ClientExtensionCheckService } from '@curvenote/scms-core';
import { extensions } from '../../../extensions/client';
import type { loader as workLayoutLoader } from './route';

/**
 * The check services configured for this deployment that the signed-in user may see: the work
 * layout's loader names the ones hidden from them (`ExtensionCheckService.scopes`).
 */
export function useClientCheckServices(): ClientExtensionCheckService[] {
  const deploymentConfig = useDeploymentConfig();
  const layout = useRouteLoaderData<typeof workLayoutLoader>('routes/app/works.$workId/route');
  const extensionsConfig: Record<string, { checks?: boolean }> = {};
  for (const [extId, extInfo] of Object.entries(deploymentConfig.extensions ?? {})) {
    if (extInfo.capabilities?.includes('checks')) {
      extensionsConfig[extId] = { checks: true };
    }
  }
  const services = getExtensionCheckServicesFromServerConfig(
    { app: { extensions: extensionsConfig } } as unknown as Parameters<
      typeof getExtensionCheckServicesFromServerConfig
    >[0],
    extensions,
  );
  return withoutHiddenCheckServices(services, layout?.hiddenCheckServiceIds);
}
