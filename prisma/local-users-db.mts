import type { PrismaClient } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import { upsertFeatureFlagRoles } from './feature-flag-roles.mjs';
import { LOCAL_USERS } from './local-users.mjs';

/** Curvenote Support: the dev seed creates every work as this user. */
const SEED_WORKS_CREATOR = 'mVkwApbQbKQ0ClO9A8ixYOP74JV2';

/**
 * Every local user may run the checks that name their own scopes (`ExtensionCheckService.scopes`),
 * as authors do on their own works. System admins already hold them through the ADMIN role.
 */
const SCOPED_CHECKS_ROLE = {
  name: 'scoped-checks',
  title: 'Scoped checks',
  description: 'Runs and sees the checks that name their own scopes on works',
  scopes: ['ext:samples:read'],
};

/**
 * Brings the local users in the database in line with LOCAL_USERS: creates or updates each user,
 * with their address confirmed and primary, and gives them exactly the roles, site admin rights and ownership of the seeded works listed
 * there, plus every feature flag role and the scoped checks role, removing any others. Their roles on works someone made in
 * the app are left alone. Creates any missing feature flag role; the platform-admin role and the
 * sites must already exist, and one that doesn't is skipped with a warning.
 */
export async function ensureLocalUsersInDatabase(prisma: PrismaClient) {
  const now = new Date().toISOString();
  const platformAdminRole = await prisma.role.findUnique({ where: { name: 'platform-admin' } });
  const sites = await prisma.site.findMany({ select: { id: true, name: true } });
  const siteId = new Map(sites.map(({ name, id }) => [name, id]));
  const seededWorks = (
    await prisma.work.findMany({
      where: { created_by_id: SEED_WORKS_CREATOR },
      select: { id: true },
    })
  ).map(({ id }) => id);

  for (const { id, email, displayName, systemRole } of Object.values(LOCAL_USERS)) {
    await prisma.user.upsert({
      where: { id },
      create: {
        id,
        email,
        display_name: displayName,
        system_role: systemRole,
        primaryProvider: 'firebase-email',
        date_created: now,
        date_modified: now,
      },
      update: { email, display_name: displayName, system_role: systemRole, date_modified: now },
    });
    // Their address is confirmed, as a code would confirm it (`app.emailVerification`), and it's
    // their primary address.
    // Not an upsert: Postgres can't match its ON CONFLICT to the partial unique index.
    const existing = await prisma.userLinkedAccount.findUnique({
      where: { uniqueEmailAddress: { user_id: id, idAtProvider: email } },
    });
    const address = existing
      ? await prisma.userLinkedAccount.update({
          where: { id: existing.id },
          data: { pending: false, date_modified: now },
        })
      : await prisma.userLinkedAccount.create({
          data: {
            id: uuidv7(),
            user_id: id,
            provider: 'email',
            idAtProvider: email,
            email,
            profile: { id: email, email },
            pending: false,
            date_created: now,
            date_modified: now,
            date_linked: now,
          },
        });
    await prisma.user.updateMany({
      where: { id, primary_email: null },
      data: { primary_email: address.id },
    });
  }
  // A role needs a creator. On a seeded database this only adds roles added since the seed ran.
  const featureFlagRoles = await upsertFeatureFlagRoles(prisma, LOCAL_USERS.systemAdmin.id, now);
  const { name, title, description, scopes } = SCOPED_CHECKS_ROLE;
  const scopedChecksRole = await prisma.role.upsert({
    where: { name },
    create: {
      id: `${name}-role`,
      name,
      title,
      description,
      scopes,
      createdBy: LOCAL_USERS.systemAdmin.id,
      date_created: now,
      date_modified: now,
    },
    update: { scopes, date_modified: now },
  });

  for (const user of Object.values(LOCAL_USERS)) {
    const { id, email, platformAdmin, siteAdmin, ownsSeededWorks } = user;
    if (platformAdmin && !platformAdminRole)
      console.warn(`   ⚠ No role platform-admin in the database for ${email}`);
    const wantedRoles = [
      ...(platformAdmin && platformAdminRole ? [platformAdminRole.id] : []),
      ...featureFlagRoles.values(),
      scopedChecksRole.id,
    ];
    await prisma.userRole.deleteMany({ where: { user_id: id, role_id: { notIn: wantedRoles } } });
    await prisma.userRole.createMany({
      data: wantedRoles.map((role_id) => ({
        id: uuidv7(),
        user_id: id,
        role_id,
        date_created: now,
        date_modified: now,
      })),
      skipDuplicates: true,
    });

    const wantedSites = (siteAdmin === 'all' ? sites.map(({ name }) => name) : siteAdmin).flatMap(
      (name) => {
        const found = siteId.get(name);
        if (!found) console.warn(`   ⚠ No site ${name} in the database for ${email}`);
        return found ? [found] : [];
      },
    );
    await prisma.siteUser.deleteMany({
      where: { user_id: id, NOT: { site_id: { in: wantedSites }, role: 'ADMIN' } },
    });
    const existing = await prisma.siteUser.findMany({
      where: { user_id: id },
      select: { site_id: true },
    });
    const have = new Set(existing.map(({ site_id }) => site_id));
    await prisma.siteUser.createMany({
      data: wantedSites
        .filter((site_id) => !have.has(site_id))
        .map((site_id) => ({
          id: uuidv7(),
          user_id: id,
          site_id,
          role: 'ADMIN' as const,
          date_created: now,
          date_modified: now,
        })),
    });

    const ownedWorks = ownsSeededWorks ? seededWorks : [];
    await prisma.workUser.deleteMany({
      where: {
        user_id: id,
        work_id: { in: seededWorks },
        NOT: { work_id: { in: ownedWorks }, role: 'OWNER' },
      },
    });
    const owned = await prisma.workUser.findMany({
      where: { user_id: id, work_id: { in: ownedWorks } },
      select: { work_id: true },
    });
    const ownedAlready = new Set(owned.map(({ work_id }) => work_id));
    await prisma.workUser.createMany({
      data: ownedWorks
        .filter((work_id) => !ownedAlready.has(work_id))
        .map((work_id) => ({
          id: uuidv7(),
          user_id: id,
          work_id,
          role: 'OWNER' as const,
          date_created: now,
          date_modified: now,
        })),
    });

    console.log(
      `   ✓ ${email}: ${wantedRoles.length} role(s), admin on ${wantedSites.length} site(s), owner of ${ownedWorks.length} seeded work(s)`,
    );
  }
}
