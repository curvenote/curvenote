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

    test('the draft keeps the work’s menu, its steps and the form’s first step', async ({
      page,
    }) => {
      draftPath = await openDraft(page);
      const workMenu = page.getByRole('navigation', { name: 'Work', exact: true });
      await expect(workMenu.getByRole('link', { name: 'Work Details' })).toBeVisible();
      await expect(workMenu.getByRole('link', { name: /Curve Space/ })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(page.getByRole('navigation', { name: 'Submission', exact: true })).toHaveCount(
        0,
      );
      const stepper = page.getByRole('navigation', { name: 'Submission steps' });
      await expect(stepper.getByRole('link', { name: /Categorize/ })).toHaveAttribute(
        'aria-current',
        'step',
      );
      const menuBox = await workMenu.boundingBox();
      const stepperBox = await stepper.boundingBox();
      const formBox = await page.getByRole('main').locator('form').boundingBox();
      if (!menuBox || !stepperBox || !formBox) {
        throw new Error('The work menu, the steps or the form is missing from the page');
      }
      expect(stepperBox.x).toBeGreaterThanOrEqual(menuBox.x + menuBox.width);
      const besideTheForm = stepperBox.x + stepperBox.width <= formBox.x;
      const aboveTheForm = stepperBox.y + stepperBox.height <= formBox.y;
      expect(besideTheForm || aboveTheForm).toBe(true);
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
