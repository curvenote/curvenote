import { clientHasScope, scopes, type ScopeHolder } from '../../scopes.js';

/**
 * Which settings items the user menu shows: each to a holder of its scope, by
 * `clientHasScope`, so an admin sees one through the bypass only while the server reports
 * `admin_bypass`.
 */
export function userMenuSettings(user: ScopeHolder) {
  const canSeeAccount = clientHasScope(user, scopes.app.settings.account.read);
  const canSeeLinkedAccounts = clientHasScope(user, scopes.app.settings.linkedAccounts.read);
  const canSeeTokens = clientHasScope(user, scopes.app.settings.tokens.read);
  const canSeeEmails = clientHasScope(user, scopes.app.settings.emails.read);
  return {
    canSeeAccount,
    canSeeLinkedAccounts,
    canSeeTokens,
    canSeeEmails,
    hasAnySettings: canSeeAccount || canSeeLinkedAccounts || canSeeTokens || canSeeEmails,
  };
}
