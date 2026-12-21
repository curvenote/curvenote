import type { PrismaClient } from '@curvenote/scms-db';

/**
 * One role per preview feature the app checks for, each granting that feature's scopes, so a
 * feature can be switched on for a user on its own. Add a role here when the app starts checking
 * a new feature scope.
 */
export const FEATURE_FLAG_ROLES = [
  {
    name: 'my-works-preview',
    title: 'My Works Preview',
    description: 'Access to the My Works feature, New Work and upload functionality',
    scopes: ['app:works:feature', 'app:works:upload', 'app:works:create-draft', 'app:works:export'],
  },
  {
    name: 'checks-preview',
    title: 'Checks Preview',
    description: 'Access to preview the Checks feature for works',
    scopes: ['app:works:checks:feature'],
  },
  {
    name: 'work-archive-preview',
    title: 'Work Archive Preview',
    description: 'Archive and unarchive works, and see which works are archived',
    scopes: ['app:works:archive:feature'],
  },
  {
    name: 'doi-preview',
    title: 'DOI Preview',
    description: 'Access to preview DOI registration for sites',
    scopes: ['app:sites:doi:feature'],
  },
  {
    name: 'extract-metadata',
    title: 'Extract Metadata',
    description: 'Access to document preview metadata extraction during work upload',
    scopes: ['app:works:metadata-extract'],
  },
  {
    name: 'submit-to-site',
    title: 'Submit to Site',
    description: 'Submit works to SCMS sites directly from the work details page',
    scopes: ['app:works:submit-to-site'],
  },
  {
    name: 'web-article-preview',
    title: 'Web Article Preview',
    description: 'Preview the web version of a work once it has been generated',
    scopes: ['app:works:web-article-preview'],
  },
  {
    name: 'web-article-generation',
    title: 'Web Article Generation',
    description: 'Generate the web version of a work from its Word manuscript, and preview it',
    scopes: ['app:works:web-article-generation'],
  },
] as const;

export type FeatureFlagRoleName = (typeof FEATURE_FLAG_ROLES)[number]['name'];

/**
 * Creates each feature flag role that is missing, and brings the scopes of existing ones in line
 * with FEATURE_FLAG_ROLES. Returns each role's id by name.
 */
export async function upsertFeatureFlagRoles(
  prisma: PrismaClient,
  createdBy: string,
  date: string,
): Promise<Map<FeatureFlagRoleName, string>> {
  const ids = new Map<FeatureFlagRoleName, string>();
  for (const { name, title, description, scopes } of FEATURE_FLAG_ROLES) {
    const role = await prisma.role.upsert({
      where: { name },
      create: {
        id: `${name}-role`,
        name,
        title,
        description,
        scopes: [...scopes],
        createdBy,
        date_created: date,
        date_modified: date,
      },
      update: { scopes: [...scopes], date_modified: date },
    });
    ids.set(name, role.id);
  }
  return ids;
}
