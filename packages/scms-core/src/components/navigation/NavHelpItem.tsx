import { useState } from 'react';
import { RequestHelpDialog } from '../RequestHelpDialog.js';
import { menuIconComponent } from './MenuIcon.js';
import { SidebarMenuButton, SidebarMenuItem } from '@curvenote/design/sidebar';
import { useMyUser } from '../../providers/MyUserProvider.js';
import type { NavigationHelpItem } from '../../providers/DeploymentProvider.js';
import type { ClientExtension } from '../../modules/extensions/types.js';

export function NavHelpItem({
  helpItem,
  extensions,
}: {
  helpItem: NavigationHelpItem;
  extensions?: ClientExtension[];
}) {
  const [open, setOpen] = useState(false);
  const user = useMyUser();

  // Get ORCID from user's linked accounts, or use a placeholder
  const orcidAccount = user?.linkedAccounts?.find(
    (account) => account.provider === 'orcid' && !account.pending,
  );
  const orcid = orcidAccount?.idAtProvider || 'unknown';

  const { icon, properties } = helpItem;
  const Icon = menuIconComponent(icon, extensions);

  return (
    <>
      <SidebarMenuItem>
        <SidebarMenuButton tooltip={properties.label} onClick={() => setOpen(true)}>
          <Icon className="size-4 shrink-0 object-contain" />
          <span>{properties.label}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <RequestHelpDialog
        orcid={orcid}
        open={open}
        onOpenChange={setOpen}
        prompt={properties.prompt}
        title={properties.title}
        description={properties.description}
        actionUrl="/app/request-help"
        successMessage={properties.successMessage}
      />
    </>
  );
}
