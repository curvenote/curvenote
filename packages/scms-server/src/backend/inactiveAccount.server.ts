type AccountFlags = {
  disabled?: boolean;
  pending?: boolean;
  ready_for_approval?: boolean;
};

/**
 * Why an account may not use the API, for a log line or an error message: disabled, still
 * signing up (pending), or waiting for an admin's approval. Undefined for an active account.
 */
export function inactiveAccountState(
  user: AccountFlags,
): 'disabled' | 'pending' | 'waiting for approval' | undefined {
  if (user.disabled) return 'disabled';
  if (user.pending) return 'pending';
  if (user.ready_for_approval) return 'waiting for approval';
  return undefined;
}

/**
 * An account that may not use the API: disabled, still signing up (pending), or waiting for an
 * admin's approval. `/v1/login` refuses to give it a session, and API routes refuse it with 401.
 */
export function isInactiveAccount(user: AccountFlags): boolean {
  return inactiveAccountState(user) !== undefined;
}
