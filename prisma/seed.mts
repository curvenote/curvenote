import { SystemRole, getLowLevelPrismaClient } from '@curvenote/scms-db';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  loadAllJsonFilesFromDir,
  seedBySites,
  seedCronTickConfig,
  seedJobQueueDrainConfig,
} from './seed.utils.mjs';
import { uuidv7 } from 'uuidv7';
import { DEFAULT_SYSTEM_ROLE_SCOPES } from '../packages/scms-server/src/backend/roles.server.js';
import { LOCAL_USERS } from './local-users.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const prisma = await getLowLevelPrismaClient();
const isDevelopmentSeed = process.env.NODE_ENV !== 'production';

// Track what we've created for the summary
const summary = {
  users: 0,
  roles: 0,
  userRoles: 0,
  sites: 0,
  works: 0,
  submissions: 0,
  collections: 0,
};

console.log('🌱 Starting database seed...\n');

async function main() {
  console.log('📂 Loading seed data files...');
  const data: { site: any; works: any[] }[] = await loadAllJsonFilesFromDir(
    path.join(__dirname, 'data'),
  );
  console.log(`   ✓ Loaded ${data.length} site data file(s)\n`);

  const startDate = new Date(2023, 1, 1);
  const startDateString = startDate.toISOString();

  console.log('👥 Creating users...');

  // Migration 20231102145516 inserts this platform SA as SERVICE; promote for local dev.
  const submissionsSa = await prisma.user.upsert({
    where: { id: '018b9034-d660-7a20-9135-5794c1eb0bfb' },
    create: {
      date_created: startDateString,
      date_modified: startDateString,
      id: '018b9034-d660-7a20-9135-5794c1eb0bfb',
      email: 'submissions@curvenote.com',
      display_name: 'Curvenote Submissions',
      system_role: SystemRole.SYSTEM_SERVICE,
    },
    update: {
      system_role: SystemRole.SYSTEM_SERVICE,
      date_modified: startDateString,
    },
  });
  summary.users++;
  console.log(
    `   ✓ Ensured user: ${submissionsSa.display_name} (${submissionsSa.email}) [SYSTEM_SERVICE]`,
  );

  const rowanStaging = await prisma.user.create({
    data: {
      date_created: startDateString,
      date_modified: startDateString,
      id: '3gb5jtpcLuZLAqO2cYEgvmrymlN2',
      email: 'rowanc1@gmail.com',
      display_name: 'Rowan Cockett (STAGING ADMIN)',
      system_role: SystemRole.ADMIN,
    },
  });
  summary.users++;
  console.log(`   ✓ Created user: ${rowanStaging.display_name} (${rowanStaging.email})`);

  const steveStaging = await prisma.user.create({
    data: {
      date_created: startDateString,
      date_modified: startDateString,
      id: '17WdmI3lFHfXjIiWY56FSbxYRkS2',
      email: 'steve.purves@iooxa.com',
      display_name: 'Steve (staging ADMIN)',
      system_role: SystemRole.ADMIN,
    },
  });
  summary.users++;
  console.log(`   ✓ Created user: ${steveStaging.display_name} (${steveStaging.email})`);

  const franklin = await prisma.user.create({
    data: {
      date_created: startDateString,
      date_modified: startDateString,
      id: '1PbXjkhyiea6eVk4fY2gsfYcm8l1',
      email: 'franklin@curvenote.com',
      display_name: 'Franklin Koch (STAGING ADMIN)',
      system_role: SystemRole.ADMIN,
    },
  });
  summary.users++;
  console.log(`   ✓ Created user: ${franklin.display_name} (${franklin.email})`);

  const support = await prisma.user.create({
    data: {
      date_created: startDateString,
      date_modified: startDateString,
      id: 'mVkwApbQbKQ0ClO9A8ixYOP74JV2',
      email: 'support@curvenote.com',
      display_name: 'Curvenote Support',
      system_role: SystemRole.ADMIN,
    },
  });
  summary.users++;
  console.log(`   ✓ Created user: ${support.display_name} (${support.email})`);

  const mikeStaging = await prisma.user.create({
    data: {
      date_created: startDateString,
      date_modified: startDateString,
      id: '9FwyEySMmmV9lU8H9GpvcMfJ1fd2',
      email: 'mikemorrison@gmail.com',
      display_name: 'Mike Morrison (STAGING USER)',
      system_role: SystemRole.USER,
    },
  });
  summary.users++;
  console.log(`   ✓ Created user: ${mikeStaging.display_name} (${mikeStaging.email})`);

  const adrian = await prisma.user.create({
    data: {
      date_created: startDateString,
      date_modified: startDateString,
      id: 'WwYWGuC0ntg9Q72S1W83qKwEW2B2',
      email: 'ingeneria.aga@gmail.com',
      display_name: 'Adrián (STAGING ADMIN)',
      system_role: SystemRole.ADMIN,
    },
  });
  summary.users++;
  console.log(`   ✓ Created user: ${adrian.display_name} (${adrian.email})`);

  // Email/password sign-in for scripts and headless browsers; never in a production seed.
  const devOnlyUsers = [];
  if (isDevelopmentSeed) {
    const localAdmin = await prisma.user.create({
      data: {
        date_created: startDateString,
        date_modified: startDateString,
        id: LOCAL_USERS.admin.id,
        email: LOCAL_USERS.admin.email,
        display_name: LOCAL_USERS.admin.displayName,
        system_role: SystemRole.ADMIN,
        primaryProvider: 'firebase-email',
      },
    });
    devOnlyUsers.push(localAdmin);
    summary.users++;
    console.log(`   ✓ Created user: ${localAdmin.display_name} (${localAdmin.email})`);
  }
  console.log(`   Total users created: ${summary.users}\n`);

  const now = new Date().toISOString();
  for (const [role, scopes] of Object.entries(DEFAULT_SYSTEM_ROLE_SCOPES) as [
    SystemRole,
    string[],
  ][]) {
    await prisma.systemRoleScope.upsert({
      where: { role },
      create: {
        role,
        date_created: now,
        scopes,
        date_modified: now,
      },
      update: {
        scopes,
        date_modified: now,
      },
    });
  }
  console.log('   ✓ Seeded system role scope mappings');

  console.log('🔐 Creating roles...');
  // Create roles for development
  const platformAdminRole = await prisma.role.create({
    data: {
      id: 'platform-admin-role',
      name: 'platform-admin',
      title: 'Platform Admin',
      description: 'Provides access to the platform administration area',
      scopes: ['app:platform:admin'],
      createdBy: franklin.id,
      date_created: startDateString,
      date_modified: startDateString,
    },
  });
  summary.roles++;
  console.log(`   ✓ Created role: ${platformAdminRole.title} (${platformAdminRole.name})`);

  const myWorksPreviewScopes = ['app:works:feature', 'app:works:upload', 'app:works:export'];
  const myWorksPreviewRole = await prisma.role.upsert({
    where: { name: 'my-works-preview' },
    create: {
      id: 'my-works-preview-role',
      name: 'my-works-preview',
      title: 'My Works Preview',
      description: 'Access to the My Works feature and upload functionality',
      scopes: myWorksPreviewScopes,
      createdBy: franklin.id,
      date_created: startDateString,
      date_modified: startDateString,
    },
    update: {
      scopes: myWorksPreviewScopes,
      date_modified: startDateString,
    },
  });
  summary.roles++;
  console.log(
    `   ✓ Created/updated role: ${myWorksPreviewRole.title} (${myWorksPreviewRole.name})`,
  );

  const checksPreviewScopes = ['app:works:checks:feature'];
  const checksPreviewRole = await prisma.role.upsert({
    where: { name: 'checks-preview' },
    create: {
      id: 'checks-preview-role',
      name: 'checks-preview',
      title: 'Checks Preview',
      description: 'Access to preview the Checks feature for works',
      scopes: checksPreviewScopes,
      createdBy: franklin.id,
      date_created: startDateString,
      date_modified: startDateString,
    },
    update: {
      scopes: checksPreviewScopes,
      date_modified: startDateString,
    },
  });
  summary.roles++;
  console.log(`   ✓ Created/updated role: ${checksPreviewRole.title} (${checksPreviewRole.name})`);

  const doiPreviewScopes = ['app:sites:doi:feature'];
  const doiPreviewRole = await prisma.role.upsert({
    where: { name: 'doi-preview' },
    create: {
      id: 'doi-preview-role',
      name: 'doi-preview',
      title: 'DOI Preview',
      description: 'Access to preview DOI registration for sites',
      scopes: doiPreviewScopes,
      createdBy: franklin.id,
      date_created: startDateString,
      date_modified: startDateString,
    },
    update: {
      scopes: doiPreviewScopes,
      date_modified: startDateString,
    },
  });
  summary.roles++;
  console.log(`   ✓ Created/updated role: ${doiPreviewRole.title} (${doiPreviewRole.name})`);

  const extractMetadataScopes = ['app:works:metadata-extract'];
  const extractMetadataRole = await prisma.role.upsert({
    where: { name: 'extract-metadata' },
    create: {
      id: 'extract-metadata-role',
      name: 'extract-metadata',
      title: 'Extract Metadata',
      description: 'Access to document preview metadata extraction during work upload',
      scopes: extractMetadataScopes,
      createdBy: franklin.id,
      date_created: startDateString,
      date_modified: startDateString,
    },
    update: {
      scopes: extractMetadataScopes,
      date_modified: startDateString,
    },
  });
  summary.roles++;
  console.log(
    `   ✓ Created/updated role: ${extractMetadataRole.title} (${extractMetadataRole.name})`,
  );

  const submitToSiteScopes = ['app:works:submit-to-site'];
  const submitToSiteRole = await prisma.role.upsert({
    where: { name: 'submit-to-site' },
    create: {
      id: 'submit-to-site-role',
      name: 'submit-to-site',
      title: 'Submit to Site',
      description: 'Submit works to SCMS sites directly from the work details page',
      scopes: submitToSiteScopes,
      createdBy: franklin.id,
      date_created: startDateString,
      date_modified: startDateString,
    },
    update: {
      scopes: submitToSiteScopes,
      date_modified: startDateString,
    },
  });
  summary.roles++;
  console.log(`   ✓ Created/updated role: ${submitToSiteRole.title} (${submitToSiteRole.name})`);
  console.log(`   Total roles created: ${summary.roles}\n`);

  console.log('🔗 Assigning roles to users...');
  // Assign roles to all users except Support for admin roles
  const usersToAssignRoles = [
    franklin,
    rowanStaging,
    steveStaging,
    mikeStaging,
    adrian,
    ...devOnlyUsers,
  ];

  for (const user of usersToAssignRoles) {
    // Assign Platform Admin role
    await prisma.userRole.create({
      data: {
        id: uuidv7(),
        user_id: user.id,
        role_id: platformAdminRole.id,
        date_created: startDateString,
        date_modified: startDateString,
      },
    });
    summary.userRoles++;
    console.log(`   ✓ Assigned ${platformAdminRole.title} to ${user.display_name}`);
  }

  // Assign My Works Preview role to ALL users including support
  const allUsers = [
    franklin,
    rowanStaging,
    steveStaging,
    mikeStaging,
    support,
    adrian,
    ...devOnlyUsers,
  ];
  for (const user of allUsers) {
    await prisma.userRole.create({
      data: {
        id: uuidv7(),
        user_id: user.id,
        role_id: myWorksPreviewRole.id,
        date_created: startDateString,
        date_modified: startDateString,
      },
    });
    summary.userRoles++;
    console.log(`   ✓ Assigned ${myWorksPreviewRole.title} to ${user.display_name}`);
  }

  if (isDevelopmentSeed) {
    // Make the checks UI visible for all seeded users in local development.
    for (const user of allUsers) {
      await prisma.userRole.create({
        data: {
          id: uuidv7(),
          user_id: user.id,
          role_id: checksPreviewRole.id,
          date_created: startDateString,
          date_modified: startDateString,
        },
      });
      summary.userRoles++;
      console.log(`   ✓ Assigned ${checksPreviewRole.title} to ${user.display_name}`);
    }

    // Enable direct submit-to-site from work details for local development.
    for (const user of allUsers) {
      await prisma.userRole.create({
        data: {
          id: uuidv7(),
          user_id: user.id,
          role_id: submitToSiteRole.id,
          date_created: startDateString,
          date_modified: startDateString,
        },
      });
      summary.userRoles++;
      console.log(`   ✓ Assigned ${submitToSiteRole.title} to ${user.display_name}`);
    }
  }

  // Assign Extract Metadata role to ALL users including support
  for (const user of allUsers) {
    await prisma.userRole.create({
      data: {
        id: uuidv7(),
        user_id: user.id,
        role_id: extractMetadataRole.id,
        date_created: startDateString,
        date_modified: startDateString,
      },
    });
    summary.userRoles++;
    console.log(`   ✓ Assigned ${extractMetadataRole.title} to ${user.display_name}`);
  }
  console.log(`   Total role assignments: ${summary.userRoles}\n`);

  console.log('🏗️  Seeding sites, works, and submissions...\n');
  const siteSummary = await seedBySites(
    data,
    startDateString,
    {
      support,
      others: [franklin, rowanStaging, steveStaging, mikeStaging, adrian, ...devOnlyUsers],
    },
    { environmentOverride: 'development' },
  );

  // Merge site summary into main summary
  summary.sites += siteSummary.sites;
  summary.works += siteSummary.works;
  summary.submissions += siteSummary.submissions;
  summary.collections += siteSummary.collections;

  console.log('\n📮 Seeding job queue drain config...');
  await seedJobQueueDrainConfig('development');

  console.log('\n⏱️  Seeding cron tick config...');
  await seedCronTickConfig('development');
}

main()
  .then(async () => {
    await prisma.$disconnect();

    // Print summary
    console.log('\n' + '='.repeat(60));
    console.log('✅ SEED COMPLETED SUCCESSFULLY');
    console.log('='.repeat(60));
    console.log('\n📊 Summary:');
    console.log(`   👥 Users:        ${summary.users}`);
    console.log(`   🔐 Roles:        ${summary.roles}`);
    console.log(`   🔗 User Roles:   ${summary.userRoles}`);
    console.log(`   🏢 Sites:        ${summary.sites}`);
    console.log(`   📄 Works:        ${summary.works}`);
    console.log(`   📝 Submissions:  ${summary.submissions}`);
    console.log(`   📚 Collections:  ${summary.collections}`);
    console.log('\n' + '='.repeat(60) + '\n');

    process.exit(0);
  })
  .catch(async (e) => {
    console.error('\n❌ Seed failed with error:');
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
