import {
  getExtensionCheckServicesFromServerConfig,
  useDeploymentConfig,
} from '@curvenote/scms-core';
import type { ClientExtensionCheckService } from '@curvenote/scms-core';
import { extensions } from '../../../extensions/client';

export function useClientCheckServices(): ClientExtensionCheckService[] {
  const deploymentConfig = useDeploymentConfig();
  const extensionsConfig: Record<string, { checks?: boolean }> = {};
  for (const [extId, extInfo] of Object.entries(deploymentConfig.extensions ?? {})) {
    if (extInfo.capabilities?.includes('checks')) {
      extensionsConfig[extId] = { checks: true };
    }
  }
  return getExtensionCheckServicesFromServerConfig(
    { app: { extensions: extensionsConfig } } as unknown as Parameters<
      typeof getExtensionCheckServicesFromServerConfig
    >[0],
    extensions,
  );
}
