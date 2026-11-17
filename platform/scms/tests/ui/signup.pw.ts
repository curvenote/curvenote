import { expect, test, type Page } from '@playwright/test';
import { navLink, uniqueName } from './personas.js';

/**
 * NEW: a fresh account made in the Firebase Auth emulator for this test (no Google), then signed
 * in with email and password, which lands on the sign-up checklist.
 */
const EMULATOR = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? 'localhost:9099'}`;
const PASSWORD = 'ui-test-password-1';

async function signInAsNew(page: Page) {
  const address = `${uniqueName('ui-new').replace(/\s+/g, '-')}@example.com`;
  const res = await page.request.post(
    `${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    { data: { email: address, password: PASSWORD, returnSecureToken: true } },
  );
  expect(res.ok()).toBe(true);
  const password = page.locator('input[name=password]');
  await expect(async () => {
    await page.goto('/login');
    await page.getByRole('button', { name: "Don't have a Google account?" }).click();
    await expect(password).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await page.locator('input[name=email]').fill(address);
  await password.fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL(/\/new-account\b/, { timeout: 30_000 });
  return address;
}

test('a new account completes sign-up', async ({ page }) => {
  test.setTimeout(120_000);
  const address = await signInAsNew(page);

  // The checklist, with the primary provider already done.
  await expect(page.getByText('Signup Checklist')).toBeVisible();
  await expect(page.getByText('1 of 4 steps completed')).toBeVisible();

  // Linking ORCID is offered and can be skipped.
  await expect(page.getByRole('button', { name: /ORCID.*Link Account/ })).toBeVisible();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(page.getByText('2 of 4 steps completed')).toBeVisible();

  // Account details, with the email filled in from the account.
  await expect(page.getByRole('textbox', { name: 'Email' })).toHaveValue(address);
  const name = uniqueName('New Person');
  await page.getByRole('textbox', { name: 'Display Name' }).fill(name);
  await page.getByRole('button', { name: 'Looks good' }).click();
  await expect(page.getByText('3 of 4 steps completed')).toBeVisible();

  // The agreement links, and Complete Signup needs consent.
  await expect(page.getByRole('link', { name: 'Terms of Service' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
  const complete = page.getByRole('button', { name: 'Complete Signup' });
  await expect(complete).toBeDisabled();
  await page.getByRole('checkbox', { name: /I accept the Terms of Service/ }).check();
  await expect(complete).toBeEnabled();

  // In, with the plain user's navigation.
  await complete.click();
  await page.waitForURL((url) => !url.pathname.startsWith('/new-account'), { timeout: 30_000 });
  await page.goto('/app/works');
  await expect(page).toHaveURL(/\/app\/works/);
  for (const href of ['/app/works', '/app/sites', '/app/settings']) {
    await expect(navLink(page, href)).toBeVisible();
  }
  for (const href of ['/app/platform', '/app/system']) {
    await expect(navLink(page, href)).toHaveCount(0);
  }
  await page.goto('/app/settings/account');
  await expect(page.getByRole('main').getByRole('textbox', { name: 'Display name' })).toHaveValue(
    name,
  );
});

test('an empty display name is not accepted', async ({ page }) => {
  test.setTimeout(120_000);
  await signInAsNew(page);
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('textbox', { name: 'Display Name' }).fill('');
  await page.getByRole('button', { name: 'Looks good' }).click();
  await expect(page.getByText('3 of 4 steps completed')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Complete Signup' })).toBeDisabled();
});
