import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useFetcher } from 'react-router';
import {
  SITE_DOI_CONFIG_MODE,
  SITE_DOI_CONFIG_STATUS,
  SystemAdminBadge,
  ui,
} from '@curvenote/scms-core';
import type { SiteDoiConfigDTO } from '../../backend/doi/types.js';
import { DoiConfirmAction } from './DoiConfirmAction.js';
import { ResetDoiSetupAction } from './ResetDoiSetupAction.js';
import type { DoiActionData } from './doi.utils.js';

type ActionRowProps = {
  title: string;
  description: string;
  children: ReactNode;
};

function ActionRow({ title, description, children }: ActionRowProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex-1 min-w-64">
        <div className="text-sm font-medium">{title}</div>
        <p className="text-sm font-light">{description}</p>
      </div>
      {children}
    </div>
  );
}

type DoiAdvancedActionsCardProps = {
  config: SiteDoiConfigDTO;
  siteTitle: string;
  resetDescription: string;
};

export function DoiAdvancedActionsCard({
  config,
  siteTitle,
  resetDescription,
}: DoiAdvancedActionsCardProps) {
  const fetcher = useFetcher<DoiActionData>();
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data) {
      if (fetcher.data.error) {
        ui.toastError(fetcher.data.error);
      } else if (fetcher.data.info) {
        ui.toastSuccess(fetcher.data.info);
      }
    }
  }, [fetcher.state, fetcher.data]);
  const canUnlink =
    config.mode === SITE_DOI_CONFIG_MODE.CUSTOM_PREFIX &&
    config.status === SITE_DOI_CONFIG_STATUS.ACTIVE;

  return (
    <ui.Card className="px-6 py-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2>Advanced actions</h2>
        <SystemAdminBadge />
      </div>
      <div className="space-y-4 divide-y divide-stone-200 dark:divide-stone-700 [&>*+*]:pt-4">
        {canUnlink && (
          <ActionRow
            title="Unlink the Crossref role"
            description="Returns the Site to “Waiting for Crossref role”. The prefix is kept and becomes editable again."
          >
            <DoiConfirmAction
              intent="unlink-role"
              occ={config.occ}
              confirmTitle="Unlink the Crossref role?"
              confirmDescription={`This will unlink the Crossref role "${config.role}" from "${siteTitle}". The prefix is kept and becomes editable again.`}
              buttonLabel="Unlink role"
              confirmVariant="default"
              fetcher={fetcher}
            />
          </ActionRow>
        )}
        <ActionRow
          title="Reset DOI setup"
          description="Removes the prefix and role and returns the Site to the first-time setup. Only possible while the Site has no DOIs at Crossref or being registered."
        >
          <ResetDoiSetupAction occ={config.occ} description={resetDescription} fetcher={fetcher} />
        </ActionRow>
      </div>
    </ui.Card>
  );
}
