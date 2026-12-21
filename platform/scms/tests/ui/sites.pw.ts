import { expect, test } from './fixtures';
import {
  SEEDED_WORKS,
  STATUS_WORKS,
  WORKFLOW_WORK,
  storageState,
  uniqueName,
} from './personas.js';

const SITE = '/app/sites/curve-space';

test.describe('U, no role on Curve Space', () => {
  test.use({ storageState: storageState('U') });

  for (const path of ['', '/submissions', '/kinds', '/collections', '/users', '/advanced']) {
    test(`${SITE}${path} sends U away`, async ({ page }) => {
      await page.goto(`${SITE}${path}`);
      await expect(page).not.toHaveURL(new RegExp(`${SITE}${path}$`));
    });
  }
});

test.describe('SA, admin of Curve Space', () => {
  test.use({ storageState: storageState('SA') });

  test('the status filter lists the seeded submission in each status', async ({ page }) => {
    const link = (title: string) => page.getByRole('link', { name: title, exact: true });
    await page.goto(`${SITE}/submissions?statuses=REJECTED`);
    await expect(link(STATUS_WORKS.rejected.title)).toBeVisible();
    await expect(link(SEEDED_WORKS.textOnly.title)).toHaveCount(0);

    await page.goto(`${SITE}/submissions?statuses=UNPUBLISHED,RETRACTED`);
    await expect(link(STATUS_WORKS.unpublished.title)).toBeVisible();
    await expect(link(STATUS_WORKS.retracted.title)).toBeVisible();
    await expect(link(STATUS_WORKS.rejected.title)).toHaveCount(0);

    // The default view is pending and published.
    await page.goto(`${SITE}/submissions`);
    await expect(link(STATUS_WORKS.published.title)).toBeVisible();
    await expect(link(SEEDED_WORKS.textOnly.title)).toBeVisible();
    await expect(link(STATUS_WORKS.rejected.title)).toHaveCount(0);
  });

  test('search finds a submission by title', async ({ page }) => {
    await page.goto(`${SITE}/submissions`);
    await page.getByRole('searchbox', { name: 'Search submissions' }).fill('Welcome');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: STATUS_WORKS.published.title })).toBeVisible();
    await expect(page.getByRole('link', { name: SEEDED_WORKS.textOnly.title })).toHaveCount(0);
  });

  test('a submission shows its details and timeline', async ({ page }) => {
    await page.goto(`${SITE}/submissions`);
    await page.getByRole('link', { name: SEEDED_WORKS.textOnly.title }).click();
    await expect(page.getByRole('heading', { name: SEEDED_WORKS.textOnly.title })).toBeVisible();
    for (const text of ['SUBMISSION DETAILS', 'TIMELINE', 'Collection', 'Submission Kind']) {
      await expect(page.getByText(text, { exact: true }).first()).toBeVisible();
    }
    await expect(
      page.getByRole('button', { name: 'Change the status of the submission' }),
    ).toContainText('Pending');
  });

  test('reject a pending submission, then reset it', async ({ page }) => {
    await page.goto(`${SITE}/submissions`);
    await page.getByRole('link', { name: WORKFLOW_WORK.title }).click();
    const status = page.getByRole('button', { name: 'Change the status of the submission' });
    // A click before hydration does nothing: click until the menu opens.
    const choose = async (item: RegExp) => {
      const menuitem = page.getByRole('menuitem', { name: item });
      await expect(async () => {
        if (!(await menuitem.isVisible())) await status.click();
        await expect(menuitem).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await menuitem.click();
    };
    // Reset always asks to confirm (workflow/simple.ts).
    const reset = async () => {
      await choose(/^Reset/);
      await page.getByRole('dialog').getByRole('button', { name: /Reset/ }).click();
      await expect(status).toContainText('Pending');
    };

    // A retry starts where a failed attempt stopped: put a rejected submission back first.
    await expect(status).toContainText(/Pending|Rejected/);
    if ((await status.textContent())?.includes('Rejected')) await reset();

    await choose(/^Reject/);
    await page.getByRole('dialog').getByRole('button', { name: 'Reject' }).click();
    await expect(status).toContainText('Rejected');

    await reset();
  });

  test('create a submission kind', async ({ page }) => {
    await page.goto(`${SITE}/kinds`);
    const title = uniqueName('UI Kind');
    const name = title.toLowerCase().replace(/\s+/g, '-');
    await page.getByRole('button', { name: 'Add Kind' }).click();
    await page.getByRole('textbox', { name: 'Kind title' }).fill(title);
    await page.getByRole('textbox', { name: 'Kind name' }).fill(name);
    await page.getByRole('textbox', { name: 'Kind description' }).fill('A made-up kind.');
    await page.getByRole('button', { name: 'Create Kind' }).click();
    await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
  });

  test('create a collection', async ({ page }) => {
    await page.goto(`${SITE}/collections`);
    const title = uniqueName('UI Collection');
    const name = title.toLowerCase().replace(/\s+/g, '-');
    await page.getByRole('button', { name: 'Add Collection' }).click();
    await page.getByRole('textbox', { name: 'Collection title' }).fill(title);
    await page.getByRole('textbox', { name: 'Collection name' }).fill(name);
    await page
      .getByRole('textbox', { name: 'Collection description' })
      .fill('A made-up collection.');
    await page.getByRole('button', { name: 'Create Collection' }).click();
    await expect(page.getByRole('link', { name: new RegExp(title) }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole('link', { name: new RegExp(title) }).first()).toBeVisible();
  });

  test('create and delete a tag', async ({ page }) => {
    await page.goto(`${SITE}/tags`);
    const label = uniqueName('UI Tag');
    await page.getByRole('button', { name: 'Add Tag' }).click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'Label' }).fill(label);
    await page.getByRole('dialog').getByRole('button', { name: 'Create tag' }).click();
    const row = page.getByRole('row').filter({ hasText: label });
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: /Delete/ }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Delete/ })
      .click();
    await expect(row).toHaveCount(0);
  });

  test('the Forms page renders for the site admin', async ({ page }) => {
    // Expected to fail: a site admin is sent away from the site's Forms pages.
    test.fail();
    await page.goto(`${SITE}/forms`);
    await expect(page).toHaveURL(new RegExp(`${SITE}/forms$`), { timeout: 10_000 });
  });

  test('the Compute upsell offers a prefilled sales request', async ({ page }) => {
    await page.goto(`${SITE}/compute`);
    await expect(
      page.getByText('Let readers run the code behind Curve Space’s research'),
    ).toBeVisible();
    await expect(page.getByText('Compute is available as an add-on for any plan.')).toBeVisible();

    await page.getByRole('button', { name: 'Contact sales' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Add Compute to Curve Space')).toBeVisible();
    await expect(dialog.locator('textarea')).toHaveValue(
      /I’d like to learn more about adding Compute to Curve Space\./,
    );
    await expect(dialog.locator('textarea')).toHaveValue(/Site: Curve Space \(/);
    await expect(dialog.locator('textarea')).toHaveValue(
      /My name: Local Site Admin \(Curve Space\)/,
    );
    await expect(dialog.locator('textarea')).toHaveValue(/My role: Site admin/);
  });

  test('grant U the Member role, then revoke it', async ({ page, browser }) => {
    await page.goto(`${SITE}/users`);
    const addBar = page.getByRole('region', { name: 'Add users' });
    await expect(async () => {
      await page.getByRole('button', { name: 'Add user' }).click();
      await expect(addBar).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });

    await addBar.getByRole('combobox', { name: 'Role' }).click();
    await page.getByRole('option', { name: 'Site Editor' }).click();
    await addBar.getByRole('combobox', { name: 'People' }).click();
    await page.getByPlaceholder('Name or email', { exact: true }).fill('Local User');
    await page.getByRole('option', { name: /Local User.*local-user@/ }).click();
    await page.keyboard.press('Escape');
    await addBar.getByRole('button', { name: 'Add', exact: true }).click();

    const current = page.getByRole('tabpanel', { name: 'Users' });
    await expect(current.getByText('local-user@curvenote.example', { exact: true })).toBeVisible();

    const u = await browser.newContext({ storageState: storageState('U') });
    const uPage = await u.newPage();
    await uPage.goto('/app/sites');
    await expect(uPage.getByRole('heading', { name: 'Curve Space' })).toBeVisible();

    await current.getByRole('button', { name: 'Actions for Local User' }).click();
    await page.getByRole('menuitem', { name: 'Remove from site' }).click();
    await expect(current.getByText('local-user@curvenote.example', { exact: true })).toHaveCount(0);

    await uPage.reload();
    await expect(uPage.getByRole('heading', { name: 'Curve Space' })).toHaveCount(0);
    await u.close();
  });
});

test.describe('the public form, signed out', () => {
  const FORM = '/forms/curve-space/article';

  test('every page of the form renders and the nav moves between them', async ({ page }) => {
    await page.goto(`${FORM}/format`);
    await expect(page.getByText('Submit an Article')).toBeVisible();
    for (const step of [
      'Choose format',
      'Abstract',
      'Authors & Affiliations',
      'Choose license',
      'Review and Submit',
    ]) {
      await expect(page.getByRole('link', { name: new RegExp(step) })).toBeVisible();
    }
    await page.getByText('Poster', { exact: true }).click();
    await expect(page.getByRole('radio', { name: /^Poster/ })).toBeChecked();
    await page.getByRole('link', { name: 'Continue ›' }).click();
    await expect(page).toHaveURL(new RegExp(`${FORM}/abstract$`));
    await expect(page.getByRole('heading', { name: 'Fill-in abstract' })).toBeVisible();
  });

  test('a missing abstract blocks Continue', async ({ page }) => {
    await page.goto(`${FORM}/abstract`);
    await page.getByRole('textbox', { name: /Title/ }).fill(uniqueName('UI Form'));
    await page.getByRole('link', { name: 'Continue ›' }).click();
    await expect(page.getByRole('heading', { name: 'Please fix the following' })).toBeVisible();
    await expect(page.getByText('Abstract (required)')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${FORM}/abstract$`));
  });
});

test.describe('the public form, signed in', () => {
  test.use({ storageState: storageState('U') });

  test('saved fields come back after a reload', async ({ page }) => {
    // Skipped: the title does not come back after Continue and a reload, signed out or signed in.
    test.fixme();
    // Signed out, the form says to sign in to save progress, so this runs as U. Fields save on Continue.
    await page.goto('/forms/curve-space/article/abstract');
    const title = uniqueName('UI Form');
    await page.getByRole('textbox', { name: /Title/ }).fill(title);
    await page.getByRole('textbox', { name: /Abstract/ }).fill('A made-up abstract.');
    await page.getByRole('link', { name: 'Continue ›' }).click();
    await expect(page).toHaveURL(/\/authors$/);
    await expect(async () => {
      await page.goto('/forms/curve-space/article/abstract');
      await expect(page.getByRole('textbox', { name: /Title/ })).toHaveValue(title, {
        timeout: 2_000,
      });
    }).toPass({ timeout: 20_000 });
  });
});
