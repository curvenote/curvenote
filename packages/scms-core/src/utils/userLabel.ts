export type UserNames = { display_name: string | null; email: string | null };

export function userLabel(user: UserNames, unknown = 'Unknown user'): string {
  return user.display_name || user.email || unknown;
}
