import {
  getExtensionIcon,
  ExtensionAdminCardFallback,
  type ClientExtension,
} from '@curvenote/scms-core';
import { ExtensionSitesPanel } from './ExtensionSitesPanel';
import type { ExtensionSiteStatus } from './extensionSites.server';

type ExtensionMeta = {
  name: string;
  capabilities: string[];
};

type Props = {
  extensionId: string;
  extension: ExtensionMeta;
  safeConfig: Record<string, unknown> | undefined;
  clientExtensions: ClientExtension[];
  sites?: ExtensionSiteStatus[];
};

export function ExtensionAdminTabContent({
  extensionId,
  extension,
  safeConfig,
  clientExtensions,
  sites = [],
}: Props) {
  const ExtensionIcon = getExtensionIcon(clientExtensions, extensionId);
  const clientExt = clientExtensions.find((e) => e.id.toLowerCase() === extensionId.toLowerCase());
  const AdminCardComponent = clientExt?.getExtensionAdminCard?.();
  const sitesPanel = sites.length > 0 ? <ExtensionSitesPanel sites={sites} /> : null;

  if (safeConfig === undefined) {
    return (
      sitesPanel ?? (
        <p className="text-sm text-muted-foreground">
          No admin configuration is available for this extension.
        </p>
      )
    );
  }

  const AdminCard = AdminCardComponent ?? ExtensionAdminCardFallback;

  return (
    <>
      {sitesPanel}
      <AdminCard
        name={extensionId}
        extension={extension}
        record={safeConfig}
        ExtensionIcon={ExtensionIcon}
      />
    </>
  );
}
