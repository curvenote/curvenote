import type { ClientExtensionCheckService } from '@curvenote/scms-core';
import type { ServiceRunEntry } from './checkServiceRunSummaries';

export type CheckRow = {
  id: string;
  name: string;
  entry: ServiceRunEntry | undefined;
  service: ClientExtensionCheckService | undefined;
};

export function getCheckRows(
  checkServices: ClientExtensionCheckService[],
  latestRunByServiceKind: Record<string, ServiceRunEntry>,
): CheckRow[] {
  const unregisteredRows = Object.values(latestRunByServiceKind)
    .filter((entry) => !checkServices.some((service) => service.id === entry.run.kind))
    .map((entry) => ({ id: entry.run.kind, name: entry.run.kind, entry, service: undefined }));
  return [
    ...checkServices.map((service) => ({
      id: service.id,
      name: service.name,
      entry: latestRunByServiceKind[service.id],
      service,
    })),
    ...unregisteredRows,
  ];
}
