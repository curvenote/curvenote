import { expect, test } from './fixtures';
import { displayName, signIn } from './personas.js';

test('U signs in, then logging out ends the session', async ({ page }) => {
  await signIn(page, 'U');
  await page.goto('/app/works');
  await expect(page.getByRole('heading', { name: 'My Things' })).toBeVisible();

  await page.getByRole('button', { name: displayName('U'), exact: true }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).not.toHaveURL(/\/app\b/);

  await page.goto('/app/works');
  await expect(page).toHaveURL(/\/login\b/);
});
