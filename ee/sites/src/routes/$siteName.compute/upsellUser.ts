import { SiteRole } from '@curvenote/scms-db';

const ROLE_PRIORITY = [SiteRole.ADMIN, SiteRole.MEMBER, SiteRole.SUBMITTER] as const;

export function upsellUser(
  user: {
    display_name?: string | null;
    username?: string | null;
    email?: string | null;
    site_roles: { site_id: string; role: SiteRole }[];
  },
  siteId: string,
) {
  const roles = new Set(
    user.site_roles.filter(({ site_id }) => site_id === siteId).map(({ role }) => role),
  );
  const role = ROLE_PRIORITY.find((candidate) => roles.has(candidate));
  const roleLabel =
    role === SiteRole.ADMIN
      ? 'Site admin'
      : role === SiteRole.MEMBER
        ? 'Member'
        : role === SiteRole.SUBMITTER
          ? 'Submitter'
          : 'System administrator';
  return {
    name: user.display_name || user.username || user.email || 'Unknown user',
    role: roleLabel,
  };
}
