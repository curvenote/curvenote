import { expect, test, type Page } from './fixtures';
import {
  ARCHIVE_WORK,
  expectRefused,
  followLink,
  removeRole,
  SEEDED_WORKS,
  SHARE_WORK,
  STATUS_WORKS,
  storageState,
  uniqueName,
} from './personas.js';

const PDF = new URL('./fixtures/ui-test.pdf', import.meta.url).pathname;

/** Open a menu button, again until it opens: a click before hydration does nothing. */
async function openMenu(page: Page, name: string) {
  await expect(async () => {
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('menu')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

/** Create a new work from My Works' create menu and wait for its upload page. */
async function newWork(page: Page) {
  await page.goto('/app/works');
  await openMenu(page, 'Choose work type to create');
  await page.getByRole('menuitem', { name: /^Article/ }).click();
  // With drafts left from earlier tests, the page first asks to resume one: make a new one.
  const upload = /\/app\/works\/[^/]+\/upload\/[^/?]+\?from=new/;
  const createNew = page.getByRole('button', { name: 'Create New Work' });
  await expect(async () => {
    if (upload.test(page.url())) return;
    if (await createNew.isVisible()) await createNew.click({ timeout: 2_000 }).catch(() => {});
    throw new Error('not on the upload page yet');
  }).toPass({ timeout: 60_000 });
  const [, workId] = page.url().match(/\/app\/works\/([^/]+)\/upload\//)!;
  return workId;
}

test.describe('U, an author', () => {
  test.use({ storageState: storageState('U') });

  test('My Works search narrows the list', async ({ page }) => {
    await page.goto('/app/works');
    const search = page.getByRole('searchbox', { name: 'Search works' });
    const heading = (title: string) => page.getByRole('heading', { name: title, exact: true });
    await expect(heading(SEEDED_WORKS.twoVersions.title)).toBeVisible();

    // The search is sent on Enter (or blur), not on every keystroke.
    await search.fill('Lorem');
    await search.press('Enter');
    await expect(heading(STATUS_WORKS.rejected.title)).toBeVisible();
    await expect(heading(SEEDED_WORKS.twoVersions.title)).toHaveCount(0);

    await search.fill('zzz-no-such-work');
    await search.press('Enter');
    await expect(heading(STATUS_WORKS.rejected.title)).toHaveCount(0);
  });

  test('My Works Role filter narrows the list to one role', async ({ page }) => {
    await page.goto('/app/works');
    const heading = page.getByRole('heading', {
      name: SEEDED_WORKS.twoVersions.title,
      exact: true,
    });
    await expect(heading).toBeVisible();

    // A click before hydration does nothing: click again until the panel shows, but never click
    // an open Filter, which would close it.
    const filter = page.getByRole('button', { name: 'Filter' });
    await expect(async () => {
      if ((await filter.getAttribute('aria-expanded')) !== 'true') await filter.click();
      await expect(page.getByRole('checkbox', { name: 'Viewing' })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await page.getByRole('checkbox', { name: 'Viewing' }).click();
    await expect(page).toHaveURL(/[?&]roles=VIEWER\b/);
    await expect(heading).toHaveCount(0);

    await page.goto('/app/works?roles=OWNER');
    await expect(heading).toBeVisible();
  });

  test('an author can create a new work', async ({ page }) => {
    // In the dev seed no role a plain user holds grants work:create. The create menu still offers
    // Check My Work, whose create action answers 403, and /app/works/new stays on "Preparing".
    // Expected to fail until a non-admin role grants work:create or the menu hides the option.
    test.fail();
    await page.goto('/app/works');
    await openMenu(page, 'Choose work type to create');
    await page.getByRole('menuitem').first().click();
    await expect(page).toHaveURL(/\/upload\//, { timeout: 20_000 });
  });

  test('a work with two versions shows both', async ({ page }) => {
    await page.goto(`/app/works/${SEEDED_WORKS.twoVersions.id}/details`);
    await expect(page.getByText('v1', { exact: true })).toBeVisible();
    await expect(page.getByText('v2', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create new version' })).toBeVisible();
  });

  test('the Files page lists what the latest version holds', async ({ page }) => {
    await page.goto(`/app/works/${SEEDED_WORKS.twoVersions.id}/details`);
    await followLink(
      page,
      page.getByRole('link', { name: 'Files', exact: true }),
      new RegExp(`/app/works/${SEEDED_WORKS.twoVersions.id}/files$`),
    );
    await expect(page.getByRole('heading', { name: 'Files', level: 1 })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Slot' })).toBeVisible();
  });

  test('archive and unarchive a work', async ({ page }) => {
    // Archived works stay in the list, badged Archived (only this test archives one).
    const archived = page.getByRole('main').getByText('Archived', { exact: true });
    const archiveItem = page.getByRole('menuitem', { name: /^(Archive|Unarchive) work$/ });

    // A retry starts where a failed attempt stopped: unarchive the work first if it is archived.
    await page.goto(`/app/works/${ARCHIVE_WORK.id}/details`);
    await openMenu(page, 'More actions');
    await expect(archiveItem).toBeVisible();
    if ((await archiveItem.textContent())?.startsWith('Unarchive')) {
      await archiveItem.click();
      await expect(async () => {
        await page.goto('/app/works');
        await expect(archived).toHaveCount(0, { timeout: 2_000 });
      }).toPass({ timeout: 20_000 });
      await page.goto(`/app/works/${ARCHIVE_WORK.id}/details`);
      await openMenu(page, 'More actions');
    }
    await page.getByRole('menuitem', { name: 'Archive work' }).click();

    await expect(async () => {
      await page.goto('/app/works');
      await expect(archived).toHaveCount(1, { timeout: 2_000 });
    }).toPass({ timeout: 20_000 });

    await page.goto(`/app/works/${ARCHIVE_WORK.id}/details`);
    await openMenu(page, 'More actions');
    await page.getByRole('menuitem', { name: 'Unarchive work' }).click();
    await expect(async () => {
      await page.goto('/app/works');
      await expect(archived).toHaveCount(0, { timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.getByRole('link', { name: ARCHIVE_WORK.title, exact: true })).toBeVisible();
  });

  test('a work U has no role on sends U to /app', async ({ browser }) => {
    // ALL makes a work of its own; U then opens it by URL.
    const all = await browser.newContext({ storageState: storageState('ALL') });
    const workId = await newWork(await all.newPage());
    await all.close();

    const u = await browser.newContext({ storageState: storageState('U') });
    const page = await u.newPage();
    await page.goto(`/app/works/${workId}/details`);
    await expectRefused(page, workId);
    await u.close();
  });
});

test.describe('sharing a work', () => {
  test.describe.configure({ mode: 'serial' });

  const usersPage = `/app/works/${SHARE_WORK.id}/users`;
  const saName = 'Local Site Admin (Curve Space)';

  test('U shares the work with SA as a Viewer', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageState('U') });
    const page = await ctx.newPage();
    await page.goto(usersPage);
    await expect(page.getByRole('heading', { name: 'Current Users' })).toBeVisible();
    // A retry starts where a failed attempt stopped: take back SA's role first if it is there.
    // The users list is in the page's HTML, so it is complete once the heading shows.
    if ((await page.getByText(saName, { exact: true }).count()) > 0) {
      await removeRole(page, 'local-site-admin-curve-space', 'Viewer');
    }
    await expect(page.getByText(saName, { exact: true })).toHaveCount(0);

    await page.getByRole('combobox', { name: 'Role' }).click();
    await page.getByRole('option', { name: 'Viewer' }).click();
    await page.getByRole('combobox').filter({ hasText: 'Select a user' }).click();
    await page.keyboard.type('Site Admin');
    await page.getByRole('option', { name: new RegExp(saName.replace(/[()]/g, '\\$&')) }).click();
    await page.getByRole('button', { name: 'Add User' }).click();
    await expect(page.getByText(saName, { exact: true })).toBeVisible();
    await ctx.close();

    const sa = await browser.newContext({ storageState: storageState('SA') });
    const saPage = await sa.newPage();
    await saPage.goto('/app/works');
    const shared = saPage.getByRole('heading', { name: SHARE_WORK.title, exact: true });
    await expect(shared).toBeVisible();
    // The Role filter puts the shared work under Viewing, not Owned by me.
    await saPage.goto('/app/works?roles=VIEWER');
    await expect(shared).toBeVisible();
    await saPage.goto('/app/works?roles=OWNER');
    await expect(shared).toHaveCount(0);
    await sa.close();
  });

  test('SA, a Viewer, can read but not change the work', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageState('SA') });
    const page = await ctx.newPage();
    await page.goto(`/app/works/${SHARE_WORK.id}/details`);
    await expect(page.getByRole('heading', { name: SHARE_WORK.title })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create new version' })).toHaveCount(0);
    await page.goto(usersPage);
    await expect(page.getByRole('button', { name: 'Add User' })).toHaveCount(0);
    await ctx.close();
  });

  test('U revokes SA, who then loses the work', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: storageState('U') });
    const page = await ctx.newPage();
    await page.goto(usersPage);
    await removeRole(page, 'local-site-admin-curve-space', 'Viewer');
    await expect(page.getByText(saName, { exact: true })).toHaveCount(0);
    await ctx.close();

    const sa = await browser.newContext({ storageState: storageState('SA') });
    const saPage = await sa.newPage();
    await saPage.goto(`/app/works/${SHARE_WORK.id}/details`);
    await expectRefused(saPage, SHARE_WORK.id);
    await sa.close();
  });
});

test.describe('ALL makes and uploads a work', () => {
  test.use({ storageState: storageState('ALL') });

  test('create a work, upload a PDF and finish', async ({ page }) => {
    test.setTimeout(180_000);
    await newWork(page);
    await expect(page.getByRole('heading', { name: 'Upload a New Thing' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();

    await page.locator('input[type=file]').setInputFiles(PDF);
    await expect(page.getByRole('link', { name: 'ui-test.pdf' })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Maximum files reached')).toBeVisible();
    // Extraction may fill the title from the PDF while it runs, under an overlay marked
    // aria-busy. Type ours once nothing is busy, and again if extraction overwrote it, until it
    // holds for two seconds with nothing busy.
    const title = uniqueName('UI Upload');
    const titleBox = page.getByRole('textbox', { name: 'Article Title' });
    const busy = page.locator('[aria-busy="true"]');
    await expect(async () => {
      await expect(busy).toHaveCount(0, { timeout: 5_000 });
      if ((await titleBox.inputValue()) !== title) {
        await titleBox.fill(title);
        await titleBox.blur();
      }
      await page.waitForTimeout(2_000);
      await expect(busy).toHaveCount(0, { timeout: 500 });
      await expect(titleBox).toHaveValue(title, { timeout: 500 });
    }).toPass({ timeout: 90_000 });
    await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForURL((url) => !url.pathname.includes('/upload/'), { timeout: 60_000 });

    await page.goto('/app/works');
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();

    // The work's only owner sees their own role, but not as something to remove.
    await page.getByRole('link', { name: title, exact: true }).click();
    await page.waitForURL(/\/app\/works\/[0-9a-f-]{36}/);
    const workId = page.url().match(/\/app\/works\/([^/]+)/)![1];
    await page.goto(`/app/works/${workId}/users`);
    await expect(
      page.getByText('local-admin-everything@curvenote.example', { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('form:has(input[name="userId"][value="local-admin-everything"])'),
    ).toHaveCount(0);
  });

  test('remove a staged file', async ({ page }) => {
    test.setTimeout(120_000);
    await newWork(page);
    await page.locator('input[type=file]').setInputFiles(PDF);
    await expect(page.getByRole('link', { name: 'ui-test.pdf' })).toBeVisible({ timeout: 60_000 });
    // Remove it once metadata extraction has settled (its overlay is marked aria-busy): a file
    // removed while extraction was still running was seen to stay listed.
    const busy = page.locator('[aria-busy="true"]');
    await expect(async () => {
      await expect(busy).toHaveCount(0, { timeout: 5_000 });
      await page.waitForTimeout(2_000);
      await expect(busy).toHaveCount(0, { timeout: 500 });
    }).toPass({ timeout: 90_000 });
    await page.getByRole('button', { name: 'Remove file' }).click();
    await expect(page.getByRole('link', { name: 'ui-test.pdf' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('link', { name: 'ui-test.pdf' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Choose File' })).toBeEnabled();
  });

  test('a draft left mid-upload shows in Resume Previous Work', async ({ page }) => {
    test.setTimeout(120_000);
    await newWork(page);
    await page.getByRole('link', { name: 'Come back and finish this later' }).click();
    await page.goto('/app/works/new');
    await expect(page.getByRole('dialog')).toContainText('Resume Previous Work', {
      timeout: 30_000,
    });
    await expect(page.getByRole('button', { name: 'Create New Work' })).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Actions for / })
      .first()
      .click();
    await expect(page.getByRole('menuitem', { name: 'Resume uploading' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Delete work' })).toBeVisible();
  });
});
