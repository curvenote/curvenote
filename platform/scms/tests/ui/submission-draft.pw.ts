import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { DRAFT_WORK, expectRefused, storageState } from './personas';

/**
 * Submit DRAFT_WORK to Curve Space from its details page, which opens the site's form as a draft,
 * and return the draft's path. Submitting again reopens the same draft, so a rerun finds it.
 */
async function openDraft(page: Page): Promise<string> {
  await page.goto(`/app/works/${DRAFT_WORK.id}/details`);
  await expect(async () => {
    await page.getByRole('button', { name: 'Submit to a venue' }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await page
    .getByRole('dialog')
    .getByRole('option', { name: /Curve Space/ })
    .click();
  const draft = /\/site\/curve-space\/submission\/[^/?]+/;
  await page.waitForURL(draft, { timeout: 30_000 });
  return new URL(page.url()).pathname;
}

test.describe.serial('a submission draft', () => {
  let draftPath: string;

  test.describe('U, the work’s author', () => {
    test.use({ storageState: storageState('U') });

    test('the draft shows its steps menu and the form’s first step', async ({ page }) => {
      draftPath = await openDraft(page);
      const steps = page.getByRole('navigation', { name: 'Submission' });
      await expect(steps.getByText('Curve Space')).toBeVisible();
      await expect(steps.getByText('Draft', { exact: true })).toBeVisible();
      await expect(steps.getByRole('link', { name: DRAFT_WORK.title })).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Work', exact: true })).toHaveCount(0);
      const menuBox = await steps.boundingBox();
      const formBox = await page.getByRole('main').boundingBox();
      if (!menuBox || !formBox) {
        throw new Error('The steps menu or the form is missing from the page');
      }
      expect(formBox.x).toBeGreaterThanOrEqual(menuBox.x + menuBox.width);
      expect(formBox.y).toBe(menuBox.y);
      await expect(page.getByRole('button', { name: 'Save and close' })).toBeVisible();
      await expect(page.getByRole('button', { name: /^Next: / })).toBeVisible();
    });
  });

  test.describe('SA, with no role on the work', () => {
    test.use({ storageState: storageState('SA') });

    test('is sent away from the draft', async ({ page }) => {
      await page.goto(draftPath);
      await expectRefused(page, draftPath);
    });
  });
});
