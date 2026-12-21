import {
  filterVisibleCheckServices,
  getAllExtensionCheckServices,
  getExtensionCheckServicesFromServerConfig,
  hiddenCheckServiceIds,
  type ExtensionCheckService,
  type ServerExtension,
} from '@curvenote/scms-core';
import { userHasScope } from '@curvenote/scms-server';

type ScopedUser = Parameters<typeof userHasScope>[0];

/**
 * Which configured check services a user may be offered and see the runs of
 * (`ExtensionCheckService.scopes`). Loaders leave out the runs of hidden services and send their
 * ids, so the page hides them; actions refuse to dispatch them. The hidden ids come from every
 * registered service, so a check that is switched off keeps its runs hidden.
 */
export function checkServicesForUser(
  config: AppConfig,
  user: ScopedUser,
  serverExtensions: ServerExtension[],
): { visible: ExtensionCheckService[]; hiddenIds: string[] } {
  const services = getExtensionCheckServicesFromServerConfig(config, serverExtensions);
  const hasScope = (scope: string) => userHasScope(user, scope);
  return {
    visible: filterVisibleCheckServices(services, hasScope),
    hiddenIds: hiddenCheckServiceIds(getAllExtensionCheckServices(serverExtensions), hasScope),
  };
}
