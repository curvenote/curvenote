import { expect, test } from './fixtures';
import { navLink, SEEDED_WORKS, storageState } from './personas.js';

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
});

test.describe('ALL, admin of everything', () => {
  test.use({ storageState: storageState('ALL') });

  test('sees Platform, System and Editor as well', async ({ page }) => {
    await page.goto('/app/works');
    for (const href of [
      '/app/works',
      '/app/sites',
      '/app/settings',
      '/app/platform',
      '/app/system',
      '/app/editor',
    ]) {
      await expect(navLink(page, href)).toBeVisible();
    }
  });
});
