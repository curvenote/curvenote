import { useState } from 'react';
import { ui, RequestHelpDialog, useDeploymentConfig, useMyUser } from '@curvenote/scms-core';

export function SubmitToSiteEarlyAccessMessage() {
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
      <p className="text-sm leading-relaxed">
        To submit new works at the moment, use the Curvenote CLI or GitHub integrations. If you are
        interested in early access to the direct submission feature, please{' '}
        <ui.Button
          type="button"
          variant="link"
          className="inline p-0 h-auto align-baseline"
          onClick={() => setSupportOpen(true)}
        >
          contact support
        </ui.Button>
        .
      </p>
      <RequestHelpDialog
        orcid={orcid}
        open={supportOpen}
        onOpenChange={setSupportOpen}
        prompt={
          helpProps?.prompt ??
          'I am interested in early access to the direct submission feature from the work details page.'
        }
        title={helpProps?.title ?? helpProps?.label ?? 'Request help from the support team'}
        description={helpProps?.description}
        actionUrl="/app/request-help"
        successMessage={helpProps?.successMessage}
      />
    </>
  );
}
