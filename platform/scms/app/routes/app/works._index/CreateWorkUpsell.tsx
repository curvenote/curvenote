import { useState } from 'react';
import {
  ui,
  RequestHelpDialog,
  useDeploymentConfig,
  useMyUser,
  capitalize,
  plural,
} from '@curvenote/scms-core';

function worksLabels(workLabel: string) {
  const worksLabel = plural(`${workLabel}(s)`, 2);
  return { worksLabel, worksTitle: capitalize(worksLabel) };
}

export function createWorkHelpMessage(workLabel: string) {
  const { worksLabel, worksTitle } = worksLabels(workLabel);
  return `Hi, I'd like access to create and upload ${worksLabel} in My ${worksTitle}. Could you turn it on for my account?`;
}

export function CreateWorkUpsellDialog({
  open,
  onOpenChange,
  onContactSupport,
  workLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onContactSupport: () => void;
  workLabel: string;
}) {
  const { worksLabel } = worksLabels(workLabel);
  return (
    <ui.SimpleDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Create and upload ${worksLabel}`}
      footerButtons={[
        { label: 'Not now', onClick: () => onOpenChange(false), variant: 'outline' },
        { label: 'Contact support', onClick: onContactSupport },
      ]}
    >
      <p className="text-sm leading-relaxed">
        Upload manuscripts and files, then send them on to sites and repositories. Contact support
        to get access.
      </p>
    </ui.SimpleDialog>
  );
}

/**
 * Shown when a user who can't upload clicks "Create new work". "Contact support" closes the
 * upsell and opens the help request form, prefilled with a request for upload access.
 */
export function CreateWorkUpsell({
  open,
  onOpenChange,
  workLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workLabel: string;
}) {
  const [supportOpen, setSupportOpen] = useState(false);
  const user = useMyUser();
  const config = useDeploymentConfig();
  const helpConfig = config.statusBar?.items?.find((item) => item.type === 'request-help');
  const helpProps = helpConfig?.type === 'request-help' ? helpConfig.properties : undefined;

  const orcidAccount = user?.linkedAccounts?.find(
    (account) => account.provider === 'orcid' && !account.pending,
  );
  const orcid = orcidAccount?.idAtProvider || 'unknown';

  return (
    <>
      <CreateWorkUpsellDialog
        open={open}
        onOpenChange={onOpenChange}
        onContactSupport={() => {
          onOpenChange(false);
          setSupportOpen(true);
        }}
        workLabel={workLabel}
      />
      <RequestHelpDialog
        orcid={orcid}
        open={supportOpen}
        onOpenChange={setSupportOpen}
        prompt={helpProps?.prompt}
        title={helpProps?.title ?? helpProps?.label ?? 'Request help from the support team'}
        description={helpProps?.description}
        actionUrl="/app/request-help"
        successMessage={helpProps?.successMessage}
        defaultMessage={createWorkHelpMessage(workLabel)}
        fetcherKey="help-request-create-work"
      />
    </>
  );
}
