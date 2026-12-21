import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { followLink, navLink, SEEDED_WORKS, storageState } from './personas.js';

/** A side menu by its title: a section's (System Settings, Platform) or a page's own (Roles). */
const menu = (page: Page, title: string) =>
  page.getByRole('navigation', { name: title, exact: true });

/** The item the menu marks as the page you're on. */
const currentItem = (page: Page, title: string) =>
  menu(page, title).locator('a[aria-current="page"]').filter({ visible: true });

/** A link in a side menu, by its text. */
const menuLink = (page: Page, title: string, name: string) =>
  menu(page, title).getByRole('link', { name, exact: true }).filter({ visible: true });

/**
 * A page with views of its own swaps its section's menu for one of its own: a row back to the
 * section, then a view per item, picked by `?tab=` on the same route. None of the views is a tab.
 */
async function expectPageViewsMenu(
  page: Page,
  {
    title,
    section,
    back,
    views,
  }: { title: string; section: string; back: string; views: string[] },
) {
  await expect(menu(page, title)).toBeVisible();
  await expect(menu(page, section)).toHaveCount(0);
  await expect(menuLink(page, title, section)).toHaveAttribute('href', back);
  for (const view of views) {
    await expect(menuLink(page, title, view)).toBeVisible();
    // The view is no longer a tab on the page. A view's own content may still use tabs (an
    // extension's admin card on Platform › Extensions does), so this checks the views by name.
    await expect(page.getByRole('tab', { name: view, exact: true })).toHaveCount(0);
  }
}

test.describe('SA, admin of Curve Space', () => {
  test.use({ storageState: storageState('SA') });

  test('My Sites lists Curve Space', async ({ page }) => {
    await page.goto('/app/sites');
    await expect(page.getByRole('heading', { name: 'My Sites' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Curve Space' })).toBeVisible();
  });

  test("the site's submissions list renders", async ({ page }) => {
    await page.goto('/app/sites/curve-space/submissions');
    await expect(page.getByRole('heading', { name: 'All Submissions' })).toBeVisible();
    for (const { title } of Object.values(SEEDED_WORKS)) {
      await expect(page.getByText(title, { exact: true })).toBeVisible();
    }
  });
});

test.describe('PA, platform admin', () => {
  test.use({ storageState: storageState('PA') });

  test('Platform › Users renders', async ({ page }) => {
    await page.goto('/app/platform/users');
    await expect(page.getByRole('heading', { name: 'Users', exact: true })).toBeVisible();
    await expect(page.getByText(/Total Users: \d+/)).toBeVisible();
  });

  test('Platform › Extensions renders', async ({ page }) => {
    await page.goto('/app/platform/extensions');
    await expect(page.getByRole('heading', { name: 'Extensions', exact: true })).toBeVisible();
  });

  test('Platform › Users keeps the Platform menu', async ({ page }) => {
    await page.goto('/app/platform/users');
    await expect(menu(page, 'Platform')).toBeVisible();
    await expect(currentItem(page, 'Platform')).toHaveText('Users');
  });

  test('Platform › Extensions lists its views in its own menu, with a way back to Platform', async ({
    page,
  }) => {
    await page.goto('/app/platform/extensions');
    await expectPageViewsMenu(page, {
      title: 'Extensions',
      section: 'Platform',
      back: '/app/platform',
      views: ['External Sites'],
    });
    // The first view (an extension, or External Sites with none configured) is current
    await expect(currentItem(page, 'Extensions')).toHaveCount(1);

    await followLink(
      page,
      menuLink(page, 'Extensions', 'External Sites'),
      /\/app\/platform\/extensions\?tab=external-sites$/,
    );
    await expect(currentItem(page, 'Extensions')).toHaveText('External Sites');

    await followLink(page, menuLink(page, 'Extensions', 'Platform'), /\/app\/platform\/users$/);
    await expect(menu(page, 'Platform')).toBeVisible();
  });

  test('is turned away from /app/system', async ({ page }) => {
    await page.goto('/app/system');
    await expect(page).not.toHaveURL(/\/app\/system\b/);
    await expect(navLink(page, '/app/system')).toHaveCount(0);
  });
});

test.describe('U, no admin roles', () => {
  test.use({ storageState: storageState('U') });

  test('is turned away from /app/platform', async ({ page }) => {
    await page.goto('/app/platform');
    await expect(page).not.toHaveURL(/\/app\/platform\b/);
  });
});

test.describe('SYS, system admin', () => {
  test.use({ storageState: storageState('SYS') });

  test('System › Users renders', async ({ page }) => {
    await page.goto('/app/system/users');
    await expect(page.getByRole('heading', { name: 'Users', exact: true })).toBeVisible();
    await expect(page.getByText(/Total Users: \d+/)).toBeVisible();
  });

  test('System › Roles renders', async ({ page }) => {
    await page.goto('/app/system/roles');
    await expect(page.getByRole('heading', { name: 'Role Management' })).toBeVisible();
  });

  test('System › Database reports the TLS state of the connection', async ({ page }) => {
    await page.goto('/app/system/database');
    await expect(page.getByRole('heading', { name: 'Database', exact: true })).toBeVisible();
    await expect(currentItem(page, 'System Settings')).toHaveText('Database');
    await expect(page.getByRole('heading', { name: 'Connection status' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Server certificate' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Configuration' })).toBeVisible();
    // The page never shows the connection string
    await expect(page.getByText('postgres://')).toHaveCount(0);
  });

  test('the system admin sees the Peers page with its Send to dialog', async ({ page }) => {
    await page.goto('/app/system/peers');
    await expect(page.getByRole('heading', { name: 'Peers', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'This SCMS' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Receive from an SCMS' })).toBeVisible();
    await page.getByRole('button', { name: 'Send to an SCMS' }).click();
    await expect(page.getByRole('heading', { name: 'Send submissions to an SCMS' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Origin' })).toBeVisible();
  });

  test('System › Users keeps the System Settings menu', async ({ page }) => {
    await page.goto('/app/system/users');
    await expect(menu(page, 'System Settings')).toBeVisible();
    await expect(currentItem(page, 'System Settings')).toHaveText('Users');
  });

  test('System › Roles: custom and system roles are views in its own menu', async ({ page }) => {
    await page.goto('/app/system/roles');
    await expectPageViewsMenu(page, {
      title: 'Roles',
      section: 'System Settings',
      back: '/app/system',
      views: ['Custom Roles', 'System Roles'],
    });
    await expect(currentItem(page, 'Roles')).toHaveText('Custom Roles');
    await expect(page.getByRole('heading', { name: 'Existing Roles' })).toBeVisible();

    await followLink(
      page,
      menuLink(page, 'Roles', 'System Roles'),
      /\/app\/system\/roles\?tab=system-roles$/,
    );
    await expect(currentItem(page, 'Roles')).toHaveText('System Roles');
    await expect(page.getByRole('heading', { name: 'System Roles' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Existing Roles' })).toHaveCount(0);

    await followLink(page, menuLink(page, 'Roles', 'System Settings'), /\/app\/system\/users$/);
    await expect(menu(page, 'System Settings')).toBeVisible();
  });

  test('System › Roles opens the view in the address', async ({ page }) => {
    await page.goto('/app/system/roles?tab=system-roles');
    await expect(currentItem(page, 'Roles')).toHaveText('System Roles');
    await expect(page.getByRole('heading', { name: 'System Roles' })).toBeVisible();
  });

  test('System › Jobs: jobs and queues are views in its own menu', async ({ page }) => {
    await page.goto('/app/system/jobs');
    await expectPageViewsMenu(page, {
      title: 'Jobs',
      section: 'System Settings',
      back: '/app/system',
      views: ['Job types', 'Queues'],
    });
    await expect(currentItem(page, 'Jobs')).toHaveText('Job types');
    await expect(page.getByRole('heading', { name: 'Registered Job Types' })).toBeVisible();

    await followLink(page, menuLink(page, 'Jobs', 'Queues'), /\/app\/system\/jobs\?tab=queues$/);
    await expect(currentItem(page, 'Jobs')).toHaveText('Queues');
    await expect(page.getByRole('heading', { name: 'Queue', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Registered Job Types' })).toHaveCount(0);
  });

  test('System › Cron: cron jobs and config are views in its own menu', async ({ page }) => {
    await page.goto('/app/system/cron');
    await expectPageViewsMenu(page, {
      title: 'Cron',
      section: 'System Settings',
      back: '/app/system',
      views: ['Cron jobs', 'Config'],
    });
    await expect(currentItem(page, 'Cron')).toHaveText('Cron jobs');
    await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible();

    await followLink(page, menuLink(page, 'Cron', 'Config'), /\/app\/system\/cron\?tab=config$/);
    await expect(currentItem(page, 'Cron')).toHaveText('Config');
    await expect(page.getByRole('heading', { name: 'Tick config' })).toBeVisible();
  });

  test('System › Design: Core is a view in its own menu', async ({ page }) => {
    await page.goto('/app/system/design');
    await expectPageViewsMenu(page, {
      title: 'Design',
      section: 'System Settings',
      back: '/app/system',
      views: ['Core'],
    });
    await expect(currentItem(page, 'Design')).toHaveText('Core');
  });
});

test.describe('ALL, admin of everything', () => {
  test.use({ storageState: storageState('ALL') });

  test('sees Platform and System as well', async ({ page }) => {
    await page.goto('/app/works');
    for (const href of [
      '/app/works',
      '/app/sites',
      '/app/settings',
      '/app/platform',
      '/app/system',
    ]) {
      await expect(navLink(page, href)).toBeVisible();
    }
  });
});
