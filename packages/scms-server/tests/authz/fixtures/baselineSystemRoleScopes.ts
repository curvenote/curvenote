/**
 * `DEFAULT_SYSTEM_ROLE_SCOPES` (`src/backend/roles.server.ts`) frozen as a baseline for the
 * role-scope migrations.
 *
 * Never edit this file to make the guard pass. A change to a system role's default scopes comes
 * with a role-scope migration whose `-- scms-auth:` header names the change, and the guard
 * (roleScopeMigrations.test.ts) checks that these values, plus the added and minus the removed
 * scopes of every such migration, equal today's defaults. The values are literal strings, not the
 * scope constants, so renaming a constant cannot move the baseline.
 */
export const BASELINE_SYSTEM_ROLE_SCOPES: Record<string, readonly string[]> = {
  SYSTEM_SERVICE: ['system:admin'],
  ADMIN: ['system:admin'],
  SERVICE: ['work:list', 'work:create'],
  USER: [
    'work:list',
    'app:works:feature',
    'app:sites:feature',
    'app:sites:request',
    'app:dashboard:feature',
    'app:settings:feature',
    'app:settings:linked-accounts:read',
    'app:settings:linked-accounts:manage',
    'app:settings:tokens:read',
    'app:settings:tokens:manage',
    'app:settings:emails:read',
    'app:settings:emails:update',
    'app:settings:account:read',
    'app:settings:account:update',
  ],
  ANON: [],
};
