import { useEffect } from 'react';
import { Link, useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import type { ExtensionSiteStatus } from './extensionSites.server';

export const INSTALL_SITE_INTENT = 'install-extension-site';

type InstallResponse = { success?: boolean; error?: { message?: string } };

function SiteFact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function InstalledSite({ site }: { site: Extract<ExtensionSiteStatus, { installed: true }> }) {
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      <SiteFact label="Status">Installed</SiteFact>
      <SiteFact label="Access">
        {site.private ? 'Private' : 'Public'}, {site.restricted ? 'restricted' : 'open'}
      </SiteFact>
      <SiteFact label="Submissions">
        {site.submissions} ({site.submitted} submitted)
      </SiteFact>
      <SiteFact label="Default workflow">
        <code className="text-xs">{site.defaultWorkflow}</code>
      </SiteFact>
      <SiteFact label="Kinds">{site.kinds.join(', ')}</SiteFact>
      <SiteFact label="Collections">{site.collections.join(', ')}</SiteFact>
    </dl>
  );
}

function MissingSite({ site }: { site: ExtensionSiteStatus }) {
  const fetcher = useFetcher<InstallResponse>();

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    if (fetcher.data.error?.message) ui.toastError(fetcher.data.error.message);
    if (fetcher.data.success) ui.toastSuccess(`${site.title} site installed`);
  }, [fetcher.state, fetcher.data, site.title]);

  return (
    <div className="space-y-3">
      <p className="text-sm text-amber-700 dark:text-amber-500">
        The <code className="text-xs">{site.name}</code> site is not on this deployment yet.
      </p>
      <fetcher.Form method="post">
        <input type="hidden" name="intent" value={INSTALL_SITE_INTENT} />
        <input type="hidden" name="siteName" value={site.name} />
        <ui.StatefulButton type="submit" size="sm" busy={fetcher.state !== 'idle'}>
          Install site
        </ui.StatefulButton>
      </fetcher.Form>
    </div>
  );
}

export function ExtensionSitesPanel({ sites }: { sites: ExtensionSiteStatus[] }) {
  return (
    <div className="space-y-2">
      {sites.map((site) => (
        <ui.Card key={site.name} className="p-4 space-y-4">
          <div className="flex flex-wrap gap-3 justify-between items-start">
            <h3 className="text-sm font-medium">{site.title} site</h3>
            {site.installed && (
              <Link to={`/app/sites/${site.name}`} className="text-sm underline">
                Open site
              </Link>
            )}
          </div>
          {site.installed ? <InstalledSite site={site} /> : <MissingSite site={site} />}
        </ui.Card>
      ))}
    </div>
  );
}
