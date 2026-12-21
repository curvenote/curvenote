import { expect, test } from './fixtures';
import { passwordFormEmail } from './personas.js';

test.describe('signed out', () => {
  test('the landing page renders, with sign in and sign up', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Curvenote SCMS', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    await expect(page.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup');
  });

  test('an unknown path shows a 404', async ({ page }) => {
    // The page says 404 but the response is a 200.
    await page.goto('/no-such-page-ui-smoke');
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Page not found.' })).toBeVisible();
  });

  test('/app/works sends you to /login', async ({ page }) => {
    await page.goto('/app/works');
    await expect(page).toHaveURL(/\/login\b/);
  });

  test('/login shows Google and, behind its button, email and password', async ({ page }) => {
    await page.goto('/login');
    await expect(
      page.getByRole('button', { name: /Continue with Google|Sign in with Google/ }),
    ).toBeVisible();
    const more = page.getByRole('button', {
      name: /Continue with email|Don't have a Google account|More sign in options|Sign in with email and password/,
    });
    const password = page.locator('input[name=password]');
    await expect(async () => {
      await more.click();
      await expect(password).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await expect(passwordFormEmail(page)).toBeVisible();
  });
});
