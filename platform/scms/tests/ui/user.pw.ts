import { expect, test } from './fixtures';
import { navLink, SEEDED_WORKS, storageState } from './personas.js';

test.use({ storageState: storageState('U') });

test('U sees My Works, My Sites and Settings, and no admin areas', async ({ page }) => {
  await page.goto('/app/works');
  for (const href of ['/app/works', '/app/sites', '/app/settings']) {
    await expect(navLink(page, href)).toBeVisible();
  }
  for (const href of ['/app/platform', '/app/system']) {
    await expect(navLink(page, href)).toHaveCount(0);
  }
});

// Email Preferences is a section of My Account now: account.pw.ts follows its old address.
const SETTINGS = [
  ['account', 'My Account'],
  ['linked-accounts', 'Linked Accounts'],
  ['tokens', 'API tokens'],
] as const;

for (const [path, heading] of SETTINGS) {
  test(`Settings › ${heading} renders`, async ({ page }) => {
    await page.goto(`/app/settings/${path}`);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  });
}

test('My Works lists the seeded works', async ({ page }) => {
  await page.goto('/app/works');
  for (const { title } of Object.values(SEEDED_WORKS)) {
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }
});

test("a work's details show its versions", async ({ page }) => {
  const { id, title } = SEEDED_WORKS.twoVersions;
  await page.goto(`/app/works/${id}`);
  await expect(page).toHaveURL(new RegExp(`/app/works/${id}/details$`));
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('v1', { exact: true })).toBeVisible();
  await expect(page.getByText('v2', { exact: true })).toBeVisible();
});

test("a work's versions load", async ({ page }) => {
  // /versions is the data route behind the details timeline.
  const response = await page.request.get(`/app/works/${SEEDED_WORKS.twoVersions.id}/versions`);
  expect(response.ok()).toBe(true);
  expect((await response.json()).total).toBe(2);
});
