import * as React from 'react';
import { Clock, Link2 } from 'lucide-react';
import { ui, useDeploymentConfig, formatAuthProviderDisplayName } from '@curvenote/scms-core';
import type { UserDTO } from './db.server';
import { Popover, PopoverContent, PopoverTrigger } from '@curvenote/design/popover';

type LinkedAccount = UserDTO['linkedAccounts'][0];

interface LinkedAccountBadgeProps {
  account: LinkedAccount;
}

function formatProfilePopover(account: LinkedAccount): React.ReactNode {
  if (!account.profile) {
    return (
      <>
        <p>No profile information available</p>
        {account.date_linked && (
          <p className="text-xs text-muted-foreground">
            Linked: {new Date(account.date_linked).toLocaleDateString()}
          </p>
        )}
      </>
    );
  }

  const profile = account.profile as any;
  const elements: React.ReactNode[] = [];

  // Add display name if available
  if (profile.display_name || profile.name) {
    elements.push(
      <div key="name">
        <span className="">Name:</span> {profile.display_name || profile.name}
      </div>,
    );
  }

  // Add email if available
  if (profile.email) {
    elements.push(
      <div key="email">
        <span className="">email:</span> {profile.email}
      </div>,
    );
  }

  // Add username if available
  if (profile.username) {
    elements.push(
      <div key="username">
        <span className="">Username:</span> {profile.username}
      </div>,
    );
  }

  // Add provider UID if available (but not for ORCID as it gets special handling below)
  if ((profile.id || profile.uid) && account.provider !== 'orcid') {
    elements.push(
      <div key="uid">
        <span className="">uid:</span> {profile.id ?? profile.uid}
      </div>,
    );
  }

  // Add ORCID ID for ORCID accounts
  if (account.provider === 'orcid' && profile.id) {
    elements.push(
      <div key="orcid">
        <span className="">ORCID ID:</span>{' '}
        <a
          href={`https://orcid.org/${profile.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-link hover:underline"
        >
          {profile.id}
        </a>
      </div>,
    );
  }

  // Add linked date
  if (account.date_linked) {
    const date = new Date(account.date_linked);
    elements.push(
      <div key="linked" className="text-xs">
        Linked: {date.toLocaleDateString()}
      </div>,
    );
  }

  return <>{elements.length > 0 ? elements : <p>No profile information available</p>}</>;
}

export function LinkedAccountBadge({ account }: LinkedAccountBadgeProps) {
  const config = useDeploymentConfig();
  const displayName = formatAuthProviderDisplayName(account.provider, config.authProviders);
  const look: ui.BadgeLook = account.pending
    ? { variant: 'yellow', icon: Clock }
    : { variant: 'outline', icon: Link2 };
  const label = account.pending ? `${displayName} (pending)` : displayName;
  const popoverContent = formatProfilePopover(account);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="cursor-pointer hover:opacity-80">
          <ui.StatusBadge look={look}>{label}</ui.StatusBadge>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" className="w-80">
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">{displayName} Account</h4>
          <div className="space-y-1 text-sm text-muted-foreground">{popoverContent}</div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
