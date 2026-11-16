import { expect, test } from '@playwright/test';
import { email, storageState, uniqueName } from './personas.js';

test.describe('signed out', () => {
  test('/login/admin sends a signed-out visitor to /login', async ({ page }) => {
    await page.goto('/login/admin');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Curvenote SCMS', level: 1 })).toBeVisible();
  });

  test('a wrong password is refused without a session', async ({ page }) => {
    await page.goto('/login');
    const password = page.locator('input[name=password]');
    await expect(async () => {
      await page.getByRole('button', { name: "Don't have a Google account?" }).click();
      await expect(password).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await page.locator('input[name=email]').fill(email('U'));
    await password.fill('not-the-password');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByText(/invalid|incorrect|wrong|failed/i).first()).toBeVisible();
    await page.goto('/app/works');
    await expect(page).toHaveURL(/\/login\b/);
  });

  test('/signup offers Google, other ways, and a link to sign in', async ({ page }) => {
    await page.goto('/signup');
    await expect(page.getByRole('button', { name: /Sign in with Google/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'See other ways to sign up' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });
});

test.describe('U settings', () => {
  test.use({ storageState: storageState('U') });

  test('the session holds across a reload and a second tab', async ({ page, context }) => {
    await page.goto('/app/works');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'My Things' })).toBeVisible();
    const second = await context.newPage();
    await second.goto('/app/settings/account');
    await expect(second.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
  });

  test('Account shows the details read-only', async ({ page }) => {
    await page.goto('/app/settings/account');
    const main = page.getByRole('main');
    for (const value of ['Local User', email('U'), 'local-user']) {
      const box = main.getByRole('textbox').and(page.locator(`[value="${value}"]`));
      await expect(box).toBeDisabled();
    }
    await expect(main.getByRole('button', { name: /save/i })).toHaveCount(0);
  });

  test('an email preference persists across a reload', async ({ page }) => {
    await page.goto('/app/settings/emails');
    const box = page.getByRole('checkbox', { name: 'Unsubscribe from notification emails' });
    const before = await box.isChecked();
    await box.click();
    await expect(box).toBeChecked({ checked: !before });
    await expect(async () => {
      await page.reload();
      await expect(box).toBeChecked({ checked: !before, timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await box.click();
    await expect(async () => {
      await page.reload();
      await expect(box).toBeChecked({ checked: before, timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
  });

  test('Linked accounts lists the primary account and offers to link another', async ({ page }) => {
    await page.goto('/app/settings/linked-accounts');
    await expect(page.getByRole('heading', { name: 'Linked Accounts' })).toBeVisible();
    await expect(page.getByRole('main').getByText(email('U'))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Link Account' })).toBeVisible();
  });

  test('create a token, use it, delete it', async ({ page, request }) => {
    await page.goto('/app/settings/tokens');
    const name = uniqueName('UI token');
    const dialog = page.getByRole('dialog');
    // A click before hydration does nothing: click until the dialog opens.
    await expect(async () => {
      await page.getByRole('button', { name: 'Create token' }).click();
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
    await dialog.getByRole('button', { name: 'Create token' }).click();

    // The secret shows once, in the dialog. A JWT has three dot-separated parts.
    const secret = dialog.getByText(/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/);
    await expect(secret).toBeVisible();
    const token = (await secret.textContent())!.trim();
    // Closing before copying asks first; close anyway.
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(dialog.getByRole('alert')).toContainText('You haven’t copied the token');
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(dialog).toHaveCount(0);
    const listed = page.locator('tbody').getByText(name);
    await expect(listed).toBeVisible();

    // It signs in to the API as U.
    const login = await request.post('/v1/login', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(login.status()).toBe(200);
    const { session } = await login.json();
    const me = await request.get('/v1/my/user', {
      headers: { Authorization: `Bearer ${session}` },
    });
    expect((await me.json()).email).toBe(email('U'));

    // Deleted, it no longer does.
    const row = page.getByRole('row').filter({ hasText: name });
    await row.getByRole('button').click();
    await page.getByRole('menuitem', { name: 'Revoke token' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke token' }).click();
    await expect(listed).toHaveCount(0);
    const after = await request.post('/v1/login', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(after.status()).toBe(401);
  });
});
