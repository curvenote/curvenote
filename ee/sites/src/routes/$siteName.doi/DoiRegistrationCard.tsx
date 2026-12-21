import { useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { SITE_DOI_CONFIG_MODE, SITE_DOI_CONFIG_STATUS, ui } from '@curvenote/scms-core';
import { prefixOwner } from '../../backend/doi/owner.js';
import type { SiteDoiConfigDTO } from '../../backend/doi/types.js';
import { DoiPrefixForm } from './DoiPrefixForm.js';
import { RegistrationRow } from './RegistrationRow.js';
import { ResetDoiSetupAction } from './ResetDoiSetupAction.js';
import { ChangePrefixSupportLine, ContactSalesLine } from './RegistrationFooterLines.js';
import {
  CROSSREF_MEMBERSHIP_URL,
  exampleDoi,
  methodLabel,
  registrationFooterAction,
  statusPresentation,
} from './doi.utils.js';
import type { DoiActionData } from './doi.utils.js';

type DoiRegistrationCardProps = {
  config: SiteDoiConfigDTO;
  customPrefixEnabled: boolean;
  /** The depositor a customer grants access to at Crossref, from the sites extension's crossref config. */
  depositorEmail: string;
  canManageDoiRoles: boolean;
  roleBoundBy?: { name: string; date: string };
  journalTitle?: string;
  resetDescription: string;
};

export function DoiRegistrationCard({
  config,
  customPrefixEnabled,
  depositorEmail,
  canManageDoiRoles,
  roleBoundBy,
  journalTitle,
  resetDescription,
}: DoiRegistrationCardProps) {
  const fetcher = useFetcher<DoiActionData>();
  const [editingOcc, setEditingOcc] = useState<number | null>(null);
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data) {
      if (fetcher.data.error && !fetcher.data.field) {
        ui.toastError(fetcher.data.error);
      } else if (fetcher.data.info) {
        ui.toastSuccess(fetcher.data.info);
      }
    }
  }, [fetcher.state, fetcher.data]);
  const status = statusPresentation(config.status);
  const isCustom = config.mode === SITE_DOI_CONFIG_MODE.CUSTOM_PREFIX;
  const isPending = config.status === SITE_DOI_CONFIG_STATUS.PENDING_ROLE;
  const editable = isCustom && isPending && customPrefixEnabled;
  const editingPrefix = editable && editingOcc === config.occ;
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const wasEditingPrefix = useRef(false);
  useEffect(() => {
    if (wasEditingPrefix.current && !editingPrefix) {
      editButtonRef.current?.focus();
    }
    wasEditingPrefix.current = editingPrefix;
  }, [editingPrefix]);
  const owner = prefixOwner(config);
  // A system admin waiting for the role gets the field on their own card, so repeating it here
  // would show the same thing twice.
  const showRole = isCustom && !(canManageDoiRoles && isPending);
  const footerAction = registrationFooterAction(config, canManageDoiRoles);
  const showContactSales = !isCustom && !customPrefixEnabled;

  return (
    <ui.Card className="px-6 py-4 gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2>Registration</h2>
        <ui.Badge variant={status.variant}>{status.label}</ui.Badge>
      </div>
      {status.description && <p className="text-sm font-light">{status.description}</p>}
      <dl className="m-0">
        <RegistrationRow label="Method">
          {methodLabel(config.mode)}
          <span className="text-muted-foreground">, through Crossref</span>
        </RegistrationRow>
        <RegistrationRow
          label="Prefix"
          action={
            editable &&
            !editingPrefix && (
              <ui.Button
                ref={editButtonRef}
                type="button"
                variant="link"
                size="sm"
                onClick={() => setEditingOcc(config.occ)}
              >
                Edit
              </ui.Button>
            )
          }
        >
          {editingPrefix ? (
            <DoiPrefixForm
              config={config}
              journalTitle={journalTitle}
              fetcher={fetcher}
              onCancel={() => setEditingOcc(null)}
            />
          ) : (
            <>
              <span className="font-mono">{config.prefix}</span>
              {owner && <span className="text-muted-foreground"> · owned by {owner}</span>}
            </>
          )}
        </RegistrationRow>
        {showRole && (
          <RegistrationRow label="Crossref role">
            {config.role ? (
              <>
                <span className="font-mono">{config.role}</span>
                {roleBoundBy && canManageDoiRoles && (
                  <span className="text-muted-foreground">
                    {' '}
                    · linked by {roleBoundBy.name} on{' '}
                    {new Date(roleBoundBy.date).toLocaleDateString()}
                  </span>
                )}
              </>
            ) : (
              <span className="text-muted-foreground">Not linked yet</span>
            )}
          </RegistrationRow>
        )}
        <RegistrationRow label="Your DOIs look like">
          <span className="font-mono">{exampleDoi(config.prefix)}</span>
        </RegistrationRow>
      </dl>

      {isCustom && isPending && (
        <ui.SimpleAlert
          type="info"
          size="compact"
          message={
            <>
              <span className="font-medium">Next step:</span> in your Crossref account, add{' '}
              {depositorEmail} as a depositor for {config.prefix}. Crossref emails us and we link
              the role. {/* The alert is `prose`, which colors links for light mode only. */}
              <a
                className="underline text-inherit"
                href={CROSSREF_MEMBERSHIP_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                Crossref&apos;s guide
              </a>
            </>
          }
        />
      )}

      {(showContactSales || footerAction) && (
        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t">
          {showContactSales && <ContactSalesLine />}
          {footerAction === 'support' && <ChangePrefixSupportLine />}
          {footerAction === 'reset' && (
            <ResetDoiSetupAction
              occ={config.occ}
              description={resetDescription}
              fetcher={fetcher}
            />
          )}
        </div>
      )}
    </ui.Card>
  );
}
