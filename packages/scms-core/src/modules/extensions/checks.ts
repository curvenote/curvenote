import type { Context } from '../../backend/types.js';
import type { ClientDeploymentConfig } from '../../providers/DeploymentProvider.js';
import type {
  ClientExtensionCheckService,
  ClientExtension,
  ExtensionCheckService,
  ExtensionConfig,
  ServerExtension,
} from './types.js';
import { getExtensionConfig } from './utils.js';

/**
 * Whether an extension exposes check services in app config (server).
 * Must stay aligned with `platform/scms/app/root.tsx` capability extraction (`checks === true`).
 */
export function extensionChecksEnabledFromServerConfig(
  extCfg: ExtensionConfig | undefined,
): boolean {
  return extCfg?.checks === true;
}

/**
 * Whether an extension exposes check services in client deployment config.
 * Capabilities are derived from the same `checks === true` flags in root loader.
 */
export function extensionChecksEnabledFromClientConfig(
  extCfg: { capabilities: string[] } | undefined,
): boolean {
  return extCfg?.capabilities?.includes('checks') === true;
}

/**
 * Get all check services from enabled extensions from a ClientDeploymentConfig, used client-side.
 */
export function getExtensionCheckServicesFromClientConfig(
  clientConfig: ClientDeploymentConfig,
  extensions: ClientExtension[],
): ExtensionCheckService[] {
  const services: ExtensionCheckService[] = [];
  for (const ext of extensions) {
    const extCfg = clientConfig.extensions?.[ext.id];
    if (!extensionChecksEnabledFromClientConfig(extCfg) || !ext.getChecks) continue;
    services.push(...ext.getChecks());
  }
  return services;
}

/**
 * Whether a user may be offered a check service and see its runs: they hold every scope it names
 * (`ExtensionCheckService.scopes`). A service that names none is visible to everyone.
 * `hasScope` answers for the user, e.g. `(scope) => userHasScope(ctx.user, scope)` on the server.
 */
export function isCheckServiceVisible(
  service: Pick<ClientExtensionCheckService, 'scopes'>,
  hasScope: (scope: string) => boolean,
): boolean {
  return (service.scopes ?? []).every((scope) => hasScope(scope));
}

/** The check services a user may be offered, in their order. */
export function filterVisibleCheckServices<T extends Pick<ClientExtensionCheckService, 'scopes'>>(
  services: T[],
  hasScope: (scope: string) => boolean,
): T[] {
  return services.filter((service) => isCheckServiceVisible(service, hasScope));
}

/**
 * Every check service the extensions register, whether or not the deployment turns their checks
 * on. Hiding runs starts from these (`hiddenCheckServiceIds`), so switching a check off doesn't
 * show its existing runs to users who may not see them.
 */
export function getAllExtensionCheckServices(
  extensions: Pick<ClientExtension, 'getChecks'>[],
): ClientExtensionCheckService[] {
  return extensions.flatMap((ext) => ext.getChecks?.() ?? []);
}

/**
 * Ids of the services a user may not see: loaders leave out the runs of these kinds and send the
 * ids to the page, which hides those services. Pass every registered service
 * (`getAllExtensionCheckServices`), not only the enabled ones, so it fails closed. Runs of kinds
 * no service registers are kept.
 */
export function hiddenCheckServiceIds(
  services: Pick<ClientExtensionCheckService, 'id' | 'scopes'>[],
  hasScope: (scope: string) => boolean,
): string[] {
  return services
    .filter((service) => !isCheckServiceVisible(service, hasScope))
    .map((service) => service.id);
}

/** `services` without the ones whose id is in `hiddenIds` (for client lists, given loader data). */
export function withoutHiddenCheckServices<T extends { id: string }>(
  services: T[],
  hiddenIds: readonly string[] | undefined,
): T[] {
  if (!hiddenIds || hiddenIds.length === 0) return services;
  const hidden = new Set(hiddenIds);
  return services.filter((service) => !hidden.has(service.id));
}

export type CheckRunWithServiceData = {
  data?: unknown | null;
};

export function getCheckServiceRunServiceData(run: CheckRunWithServiceData): unknown {
  return run.data != null && typeof run.data === 'object' && 'serviceData' in run.data
    ? (run.data as { serviceData?: unknown }).serviceData
    : undefined;
}

export function isCheckWorkListSummaryVisible(
  service: Pick<ClientExtensionCheckService, 'isWorkListSummaryVisible'>,
  metadata: unknown,
): boolean {
  return service.isWorkListSummaryVisible?.(metadata) ?? true;
}

/**
 * Get all check services from enabled extensions from an AppConfig, used server-side.
 */
export function getExtensionCheckServicesFromServerConfig(
  serverConfig: AppConfig,
  extensions: ServerExtension[],
): ExtensionCheckService[] {
  const services: ExtensionCheckService[] = [];
  for (const ext of extensions) {
    const extCfg = getExtensionConfig(serverConfig, ext.id);
    if (!extensionChecksEnabledFromServerConfig(extCfg) || !ext.getChecks) continue;
    services.push(...ext.getChecks());
  }
  return services;
}

export function filterExtensionsWithChecksEnabled(
  serverConfig: AppConfig,
  extensions: ClientExtension[],
): ClientExtension[] {
  return extensions.filter((ext) => {
    if (!ext.getChecks) return false;
    const extCfg = getExtensionConfig(serverConfig, ext.id);
    return extensionChecksEnabledFromServerConfig(extCfg);
  });
}

type ExtensionWithCheckServices = Pick<ClientExtension, 'id' | 'name' | 'getChecks'>;

/**
 * Stable display order for check sections — alphabetical by owning extension name,
 * then by check service display name when one extension registers multiple services.
 */
export function sortExtensionCheckServicesByExtensionName(
  services: ExtensionCheckService[],
  extensions: ExtensionWithCheckServices[],
): ExtensionCheckService[] {
  const extensionNameByServiceId = new Map<string, string>();
  for (const ext of extensions) {
    if (!ext.getChecks) continue;
    for (const service of ext.getChecks()) {
      extensionNameByServiceId.set(service.id, ext.name);
    }
  }

  return [...services].sort((a, b) => {
    const extensionNameA = extensionNameByServiceId.get(a.id) ?? a.name;
    const extensionNameB = extensionNameByServiceId.get(b.id) ?? b.name;
    const byExtension = extensionNameA.localeCompare(extensionNameB, undefined, {
      sensitivity: 'base',
    });
    if (byExtension !== 0) return byExtension;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

/**
 * Get a specific check service by ID from enabled extensions.
 */
export function getExtensionCheckServiceFromServerConfig(
  serverConfig: AppConfig,
  extensions: ServerExtension[],
  checkServiceId: string,
): ExtensionCheckService | undefined {
  const services = getExtensionCheckServicesFromServerConfig(serverConfig, extensions);
  return services.find((service) => service.id === checkServiceId);
}

/**
 * Resolve upload-page logo URLs from check services that implement `resolveUploadLogoUrl`.
 */
export async function resolveUploadCheckLogoUrls(
  ctx: Context,
  serverConfig: AppConfig,
  extensions: ServerExtension[],
): Promise<Record<string, string | undefined>> {
  const services = getExtensionCheckServicesFromServerConfig(serverConfig, extensions);
  const out: Record<string, string | undefined> = {};
  for (const service of services) {
    if (!service.resolveUploadLogoUrl) continue;
    out[service.id] = await service.resolveUploadLogoUrl(ctx);
  }
  return out;
}

/**
 * Collect optional Design-page loader data from extensions that implement `getDesignLoaderData`.
 */
export async function resolveExtensionDesignLoaderData(
  ctx: Context,
  extensions: ServerExtension[],
): Promise<Record<string, Record<string, unknown>>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const ext of extensions) {
    if (!ext.getDesignLoaderData) continue;
    out[ext.id] = await ext.getDesignLoaderData(ctx);
  }
  return out;
}
