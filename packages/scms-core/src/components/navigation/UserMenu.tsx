import { Link } from 'react-router';
// components
import { useMyUser } from '../../providers/MyUserProvider.js';
import { Caption } from '../primitives/Caption.js';
import { User, Link2, KeyRound, Mail, LogOut } from 'lucide-react';
import { cn } from '../../utils/cn.js';
import { UserAvatar } from '../ui/user-avatar.js';
import { scopes as scopeIds } from '../../scopes.js';

import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from '../../components/ui/menu.js';
import { NavRow, NavRowTip } from './NavRow.js';

function UserMenuPanel() {
  const user = useMyUser();

  if (!user) return null;

  const userScopes = user.scopes ?? [];
  const isAdmin = userScopes.includes(scopeIds.system.admin);
  const hasScope = (scope: string) => isAdmin || userScopes.includes(scope);

  const canSeeAccount = hasScope(scopeIds.app.settings.account.read);
  const canSeeLinkedAccounts = hasScope(scopeIds.app.settings.linkedAccounts.read);
  const canSeeTokens = hasScope(scopeIds.app.settings.tokens.read);
  const canSeeEmails = hasScope(scopeIds.app.settings.emails.read);

  const hasAnySettings = canSeeAccount || canSeeLinkedAccounts || canSeeTokens || canSeeEmails;

  return (
    <>
      {/* User Info Header */}
      <div className="flex flex-col px-3 py-3 border-b border-stone-200 dark:border-stone-700">
        <p className="text-sm font-medium truncate text-stone-900 dark:text-stone-100">
          {user.display_name}
        </p>
        <Caption className="truncate text-stone-600 dark:text-stone-400">{user.email}</Caption>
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
      {canSeeEmails && (
        <MenuItem asChild>
          <Link to="/app/settings/emails" className="flex items-center cursor-pointer">
            <Mail className="w-4 h-4 mr-3" />
            Email Preferences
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

/**
 * The signed-in user's photo, or their initials, as the user menu's icon. It keeps the icon's
 * slot (`className` sizes it like the other rows' icons) and is centered on it, a little larger,
 * so the name lines up with the labels above.
 */
function UserPicture({ className }: { className?: string }) {
  const user = useMyUser();
  if (!user) return null;
  return (
    <span className={cn(className, 'flex justify-center items-center')}>
      <UserAvatar
        user={{ id: user.id, name: user.display_name ?? user.email, photo: user.avatar }}
        size={24}
      />
    </span>
  );
}

export function UserMenu() {
  const user = useMyUser();
  if (!user) return null;
  const label = user.display_name ?? user.email ?? 'Your account';
  return (
    <Menu>
      <NavRowTip label={label}>
        <MenuTrigger asChild>
          <NavRow icon={UserPicture} label={label} detail={user.email ?? undefined} />
        </MenuTrigger>
      </NavRowTip>
      <MenuContent className="z-30 w-64 p-0 mb-2" align="start" side="top">
        <UserMenuPanel />
      </MenuContent>
    </Menu>
  );
}
