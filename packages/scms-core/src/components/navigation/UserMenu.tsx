import { Link } from 'react-router';
// components
import { useMyUser } from '../../providers/MyUserProvider.js';
import { User, Link2, KeyRound, LogOut } from 'lucide-react';
import { UserAvatar } from '../ui/user-avatar.js';
import { userMenuSettings } from './userMenuItems.js';
import { useCollapsed } from './useCollapsed.js';

import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from '../../components/ui/menu.js';
import { SidebarMenuButton, SidebarMenuItem } from '@curvenote/design/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@curvenote/design/tooltip';

function UserMenuPanel() {
  const user = useMyUser();

  if (!user) return null;

  // Email Preferences is a section of My Account, so it has no item here
  const { canSeeAccount, canSeeLinkedAccounts, canSeeTokens } = userMenuSettings(user);
  const hasAnySettings = canSeeAccount || canSeeLinkedAccounts || canSeeTokens;

  return (
    <>
      {/* User Info Header */}
      <div className="flex flex-col px-3 py-3 border-b">
        <p className="text-sm font-medium truncate text-foreground">{user.display_name}</p>
        <p className="text-xs truncate text-muted-foreground">{user.email}</p>
      </div>

      {/* Settings Options */}
      {canSeeAccount && (
        <MenuItem asChild>
          <Link to="/app/settings/account" className="flex items-center cursor-pointer">
            <User className="w-4 h-4 mr-3" />
            Account Settings
          </Link>
        </MenuItem>
      )}
      {canSeeLinkedAccounts && (
        <MenuItem asChild>
          <Link to="/app/settings/linked-accounts" className="flex items-center cursor-pointer">
            <Link2 className="w-4 h-4 mr-3" />
            Linked Accounts
          </Link>
        </MenuItem>
      )}
      {canSeeTokens && (
        <MenuItem asChild>
          <Link to="/app/settings/tokens" className="flex items-center cursor-pointer">
            <KeyRound className="w-4 h-4 mr-3" />
            API tokens
          </Link>
        </MenuItem>
      )}

      {/* Separator */}
      {hasAnySettings && <MenuSeparator />}

      {/* Logout */}
      <MenuItem
        onClick={(e) => {
          // Prevent the menu from closing
          e.preventDefault();
          e.stopPropagation();
          // Create and submit the form programmatically
          // We do this because the form is in a different portal and the menu will close before the form is submitted
          const form = document.createElement('form');
          form.method = 'POST';
          form.action = '/logout';
          form.style.display = 'none';
          document.body.appendChild(form);
          form.submit();
        }}
        className="flex items-center cursor-pointer"
      >
        <LogOut className="w-4 h-4 mr-3" />
        Log out
      </MenuItem>
    </>
  );
}

export function UserMenu() {
  const user = useMyUser();
  const collapsed = useCollapsed();
  if (!user) return null;
  const label = user.display_name ?? user.email ?? 'Your account';
  return (
    <SidebarMenuItem>
      <Menu>
        <Tooltip>
          <TooltipTrigger asChild>
            <MenuTrigger asChild>
              <SidebarMenuButton size="lg" aria-label={label}>
                <UserAvatar
                  user={{ id: user.id, name: user.display_name ?? user.email, photo: user.avatar }}
                  size={32}
                />
                <span className="grid min-w-0 flex-1 text-left leading-tight">
                  <span className="truncate font-medium">{label}</span>
                  {user.email && (
                    <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                  )}
                </span>
              </SidebarMenuButton>
            </MenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="right" hidden={!collapsed}>
            {label}
          </TooltipContent>
        </Tooltip>
        <MenuContent className="w-64 p-0 mb-2" align="start" side="top">
          <UserMenuPanel />
        </MenuContent>
      </Menu>
    </SidebarMenuItem>
  );
}
