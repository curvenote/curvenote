import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { addLinkedAccount, addUnconfirmedAddress, resetAccountSettings } from './db.js';
import {
  PERSONAS,
  displayName,
  email,
  navLink,
  passwordFormEmail,
  storageState,
  uniqueName,
} from './personas.js';

test.describe('signed out', () => {
  test('/login/admin shows a signed-out visitor the administrator sign-in', async ({ page }) => {
    // The development config lets system admins sign in by email there (`adminLogin`).
    await page.goto('/login/admin');
    await expect(page).toHaveURL(/\/login\/admin$/);
    await expect(page.getByRole('heading', { name: 'Administrator Sign in' })).toBeVisible();
  });

  test('a wrong password is refused without a session', async ({ page }) => {
    await page.goto('/login');
    const password = page.locator('input[name=password]');
    await expect(async () => {
      await page
        .getByRole('button', {
          name: /Continue with email|Don't have a Google account|More sign in options|Sign in with email and password/,
        })
        .click();
      await expect(password).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await passwordFormEmail(page).fill(email('U'));
    await password.fill('not-the-password');
    await page.getByRole('button', { name: /^Sign in$/i }).click();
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
    await expect(second.getByRole('heading', { name: 'My Account', exact: true })).toBeVisible();
  });

  test('My Account shows the name and username to edit, and the email address', async ({
    page,
  }) => {
    await page.goto('/app/settings/account');
    const main = page.getByRole('main');
    const name = main.getByRole('textbox', { name: 'Display name' });
    await expect(name).toHaveValue('Local User');
    await expect(name).toBeEnabled();
    // The seeded local users have no username yet; the field is there to set one.
    await expect(main.getByRole('textbox', { name: 'Username' })).toBeEnabled();
    await expect(main.getByText(email('U'), { exact: true })).toBeVisible();
    // The email address isn't a field: it can't be edited here.
    await expect(
      main.getByRole('textbox').and(page.locator(`[value="${email('U')}"]`)),
    ).toHaveCount(0);
    // Nothing to save until something changes; Discard puts it back.
    const save = main.getByRole('button', { name: 'Save changes' });
    await expect(save).toBeDisabled();
    await expect(async () => {
      await name.fill('Local User Edited');
      await expect(main.getByText('Unsaved changes')).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await expect(save).toBeEnabled();
    await main.getByRole('button', { name: 'Discard' }).click();
    await expect(name).toHaveValue('Local User');
    await expect(save).toBeDisabled();
  });

  test('an invalid display name or username keeps Save off', async ({ page }) => {
    await page.goto('/app/settings/account');
    const main = page.getByRole('main');
    const save = main.getByRole('button', { name: 'Save changes' });
    const username = main.getByRole('textbox', { name: 'Username' });
    await expect(async () => {
      await username.fill('ab');
      await expect(main.getByText('At least 3 characters.')).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await expect(save).toBeDisabled();
    await username.fill('-local-user');
    await expect(
      main.getByText('Lowercase letters, numbers and hyphens only', { exact: false }),
    ).toBeVisible();
    await expect(save).toBeDisabled();
    await username.fill('local-user');
    const name = main.getByRole('textbox', { name: 'Display name' });
    await name.fill('');
    await expect(main.getByText('Your name can’t be empty.')).toBeVisible();
    await expect(save).toBeDisabled();
  });

  test('Email Preferences opens My Account at the email section', async ({ page }) => {
    await page.goto('/app/settings/emails');
    await expect(page).toHaveURL(/\/app\/settings\/account#emails$/);
    await expect(page.getByRole('heading', { name: 'Email address' })).toBeInViewport();
  });

  test('the seeded address is primary and confirmed; one no code has confirmed shows Not confirmed, with Confirm', async ({
    page,
  }) => {
    const unconfirmed = `${uniqueName('unconfirmed').replace(' ', '-')}@example.com`;
    const remove = await addUnconfirmedAddress(PERSONAS.U, unconfirmed);
    try {
      await page.goto('/app/settings/account');
      const main = page.getByRole('main');
      const seeded = main.getByRole('listitem').filter({ hasText: email('U') });
      await expect(seeded.getByText('Primary', { exact: true })).toBeVisible();
      await expect(seeded.getByText('Confirmed', { exact: true })).toBeVisible();
      const added = main.getByRole('listitem').filter({ hasText: unconfirmed });
      await expect(added.getByText('Not confirmed')).toBeVisible();
      await expect(added.getByRole('button', { name: 'Confirm', exact: true })).toBeVisible();
      await expect(main.getByRole('button', { name: 'Add email' })).toBeVisible();
    } finally {
      await remove();
    }
  });

  test('the primary address’s menu says why it can’t be removed', async ({ page }) => {
    await page.goto('/app/settings/account');
    const menu = page.getByRole('menu');
    await expect(async () => {
      await page
        .getByRole('main')
        .getByRole('button', { name: `Actions for ${email('U')}` })
        .click();
      await expect(menu).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await expect(menu.getByRole('menuitem', { name: 'Remove email' })).toBeDisabled();
    await expect(
      menu.getByText(
        'This is your primary address. To remove it, make another address primary first.',
      ),
    ).toBeVisible();
  });

  test('Email Preferences is in neither the Settings menu nor the user menu', async ({ page }) => {
    await page.goto('/app/settings/account');
    await expect(page.getByRole('heading', { name: 'My Account', exact: true })).toBeVisible();
    // It's a section of My Account; its old address still lands there.
    await expect(navLink(page, '/app/settings/emails')).toHaveCount(0);
    await expect(async () => {
      await page.getByRole('button', { name: displayName('U'), exact: true }).click();
      await expect(page.getByRole('menuitem', { name: 'Account Settings' })).toBeVisible({
        timeout: 2_000,
      });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByRole('menuitem', { name: 'Email Preferences' })).toHaveCount(0);
  });

  test('a free username says so and can be saved', async ({ page }) => {
    await page.goto('/app/settings/account');
    const main = page.getByRole('main');
    const username = main.getByRole('textbox', { name: 'Username' });
    const save = main.getByRole('button', { name: 'Save changes' });
    const free = `ui-free-${Date.now().toString(36)}`;
    await expect(async () => {
      await username.fill(free);
      await expect(main.getByText('Available.')).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 20_000 });
    await expect(save).toBeEnabled();
    // Not saved: U's username stays as it was for the other tests.
    await main.getByRole('button', { name: 'Discard' }).click();
  });

  test('the notifications switch persists across a reload', async ({ page }) => {
    await page.goto('/app/settings/account#emails');
    const box = page.getByRole('checkbox', { name: /Email me notifications/ });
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
    const main = page.getByRole('main');
    await expect(page.getByRole('heading', { name: 'Linked Accounts', level: 1 })).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Linked', exact: true })).toBeVisible();
    // The password account and the seeded, confirmed email address both sign in.
    await expect(main.getByText('2 accounts you can sign in with.')).toBeVisible();
    await expect(main.getByText(email('U'))).toHaveCount(2);
    await expect(main.getByRole('heading', { name: 'Add an account' })).toBeVisible();
    await expect(main.getByRole('button', { name: /^Link / }).first()).toBeVisible();
  });

  test('an email address can’t be unlinked here, and the menu says why; with it as a way back in, the other account can be', async ({
    page,
  }) => {
    await page.goto('/app/settings/linked-accounts');
    const main = page.getByRole('main');
    await expect(main.getByText('You have a way back in.')).toBeVisible();
    const menu = page.getByRole('menu');
    const open = async (name: string) =>
      expect(async () => {
        await main.getByRole('button', { name: `Actions for ${name}` }).click();
        await expect(menu).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });

    await open('Email');
    await expect(menu.getByRole('menuitem', { name: 'Unlink account' })).toBeDisabled();
    await expect(
      menu.getByText('Email addresses are added and removed in My Account.'),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    await open('Google');
    await expect(menu.getByRole('menuitem', { name: 'Unlink account' })).toBeEnabled();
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
    // The footer's Close, not the X in the corner (also named Close).
    const footerClose = dialog
      .locator('[data-slot="dialog-footer"]')
      .getByRole('button', { name: 'Close', exact: true });
    await footerClose.click();
    await expect(dialog.getByRole('alert')).toContainText('You haven’t copied the token');
    await footerClose.click();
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

// ALL rather than U: other files find U by its display name while this runs.
test.describe('ALL My Account', () => {
  test.use({ storageState: storageState('ALL') });
  // These tests change what the browser can't put back (the username, the primary sign-in):
  // each starts from the seed, and the seed is restored for the files that run after.
  test.beforeEach(() => resetAccountSettings(PERSONAS.ALL));
  test.afterAll(() => resetAccountSettings(PERSONAS.ALL));

  test('a new display name saves and survives a reload', async ({ page }) => {
    const original = displayName('ALL');
    const changed = uniqueName('UI name');
    await page.goto('/app/settings/account');
    const main = page.getByRole('main');
    const name = main.getByRole('textbox', { name: 'Display name' });
    const save = main.getByRole('button', { name: 'Save changes' });
    try {
      await expect(async () => {
        await name.fill(changed);
        await expect(save).toBeEnabled({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      await save.click();
      await expect(page.getByText('Profile saved')).toBeVisible();
      await expect(save).toBeDisabled();
      await page.reload();
      await expect(name).toHaveValue(changed);
    } finally {
      await page.goto('/app/settings/account');
      await expect(async () => {
        await name.fill(original);
        await expect(save).toBeEnabled({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      await save.click();
      // Saved once the page's loader has the new name: nothing is left to save.
      await expect(save).toBeDisabled();
      await page.reload();
      await expect(name).toHaveValue(original);
    }
  });

  test('a new username saves, and is then taken for anyone else', async ({ page, browser }) => {
    const mine = `ui-all-${Date.now().toString(36)}`;
    await page.goto('/app/settings/account');
    const main = page.getByRole('main');
    const username = main.getByRole('textbox', { name: 'Username' });
    const save = main.getByRole('button', { name: 'Save changes' });
    await expect(async () => {
      await username.fill(mine);
      await expect(main.getByText('Available.')).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 20_000 });
    await save.click();
    await expect(page.getByText('Profile saved')).toBeVisible();
    await expect(save).toBeDisabled();
    await page.reload();
    await expect(username).toHaveValue(mine);

    const other = await browser.newContext({ storageState: storageState('U') });
    const u = await other.newPage();
    await u.goto('/app/settings/account');
    const uMain = u.getByRole('main');
    await expect(async () => {
      await uMain.getByRole('textbox', { name: 'Username' }).fill(mine);
      await expect(uMain.getByText('That username is taken.')).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 20_000 });
    await expect(uMain.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await other.close();
  });

  test('a photo uploads, survives a reload, and can be removed', async ({ page }) => {
    await page.goto('/app/settings/account');
    const main = page.getByRole('main');
    const picture = main.getByRole('button', { name: 'Change photo' });
    const dialog = page.getByRole('dialog', { name: 'Your photo' });
    await expect(async () => {
      await picture.click();
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await dialog.locator('input[type=file]').setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(RED_SQUARE_PNG, 'base64'),
    });
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Photo saved')).toBeVisible({ timeout: 30_000 });
    await page.reload();
    // Stored under the user's own profile prefix, and shown from there, here and in the user menu.
    await expect(picture.locator('img')).toHaveAttribute('src', /\/users\/[^/]+\/profile\//);
    const userMenu = page.getByRole('button', { name: displayName('ALL'), exact: true });
    await expect(userMenu.locator('img')).toHaveAttribute('src', /\/users\/[^/]+\/profile\//);

    await expect(async () => {
      await picture.click();
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await dialog.getByRole('button', { name: 'Remove photo' }).click();
    await page
      .getByRole('dialog', { name: 'Remove the photo?' })
      .getByRole('button', { name: 'Remove' })
      .click();
    await expect(page.getByText('Photo removed')).toBeVisible();
    await page.reload();
    await expect(picture.locator('img')).toHaveCount(0);
    // The user menu is back to the initials.
    await expect(userMenu.locator('img')).toHaveCount(0);
    await expect(userMenu).toContainText('LE');
  });

  test.describe('a linked account with a picture', () => {
    let unlink: () => Promise<void>;
    test.beforeEach(async ({ page }) => {
      unlink = await addLinkedAccount(PERSONAS.ALL, {
        provider: 'google',
        photoURL: 'https://lh3.googleusercontent.com/a/ui-test=s96-c',
      });
      await page.route('**/app/settings/account-photo?account=*', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'image/png',
          body: Buffer.from(RED_SQUARE_PNG, 'base64'),
        }),
      );
    });
    test.afterEach(() => unlink());

    const openEditor = async (page: Page) => {
      const dialog = page.getByRole('dialog', { name: 'Your photo' });
      await expect(async () => {
        await page.getByRole('main').getByRole('button', { name: 'Change photo' }).click();
        await expect(dialog).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      return dialog;
    };

    test('uses the Google photo', async ({ page }) => {
      await page.goto('/app/settings/account');
      const dialog = await openEditor(page);
      await expect(dialog.getByText('Or use the photo from your account')).toBeVisible();
      await dialog.getByRole('button', { name: 'Google' }).click();
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByText('Photo saved')).toBeVisible({ timeout: 30_000 });
      await page.reload();
      const main = page.getByRole('main');
      await expect(main.getByText('From Google')).toBeVisible();
      const userMenu = page.getByRole('button', { name: displayName('ALL'), exact: true });
      await expect(userMenu.locator('img')).toHaveAttribute('src', /\/users\/[^/]+\/profile\//);
    });

    const saveGooglePhoto = async (page: Page) => {
      const dialog = await openEditor(page);
      const google = dialog.getByRole('button', { name: 'Google' });
      await google.click();
      await expect(google).toBeEnabled();
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByText('Photo saved')).toBeVisible({ timeout: 30_000 });
      await page.reload();
      await expect(page.getByRole('main').getByText('From Google')).toBeVisible();
    };

    test('a chosen file replaces the Google photo’s source', async ({ page }) => {
      await page.goto('/app/settings/account');
      await saveGooglePhoto(page);
      const dialog = await openEditor(page);
      await dialog.locator('input[type=file]').setInputFiles({
        name: 'photo.png',
        mimeType: 'image/png',
        buffer: Buffer.from(RED_SQUARE_PNG, 'base64'),
      });
      await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByText('Photo saved')).toBeVisible({ timeout: 30_000 });
      await page.reload();
      const main = page.getByRole('main');
      await expect(main.getByRole('button', { name: 'Change photo' }).locator('img')).toBeVisible();
      await expect(main.getByText('From Google')).toHaveCount(0);
    });

    test('Edit and Remove', async ({ page }) => {
      await page.goto('/app/settings/account');
      const main = page.getByRole('main');
      await saveGooglePhoto(page);
      const editor = page.getByRole('dialog', { name: 'Your photo' });
      await expect(async () => {
        await main.getByRole('button', { name: 'Edit', exact: true }).click();
        await expect(editor).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      await page.keyboard.press('Escape');
      await expect(editor).toBeHidden();
      const confirm = page.getByRole('dialog', { name: 'Remove the photo?' });
      await expect(async () => {
        await main.getByRole('button', { name: 'Remove', exact: true }).click();
        await expect(confirm).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      await confirm.getByRole('button', { name: 'Remove' }).click();
      await expect(page.getByText('Photo removed')).toBeVisible();
      await page.reload();
      await expect(main.getByRole('button', { name: 'Change photo' }).locator('img')).toHaveCount(
        0,
      );
      await expect(main.getByText('From Google')).toHaveCount(0);
      const userMenu = page.getByRole('button', { name: displayName('ALL'), exact: true });
      await expect(userMenu).toContainText('LE');
    });
  });

  test('no provider row when no linked account has a picture', async ({ page }) => {
    const unlink = await addLinkedAccount(PERSONAS.ALL, { provider: 'orcid' });
    try {
      await page.goto('/app/settings/account');
      await expect(async () => {
        await page.getByRole('main').getByRole('button', { name: 'Change photo' }).click();
        await expect(page.getByRole('dialog', { name: 'Your photo' })).toBeVisible({
          timeout: 2_000,
        });
      }).toPass({ timeout: 15_000 });
      await expect(page.getByText('Or use the photo from your account')).toHaveCount(0);
    } finally {
      await unlink();
    }
  });

  test('another linked account can become the primary sign-in', async ({ page }) => {
    await page.goto('/app/settings/linked-accounts');
    const main = page.getByRole('main');
    const menu = page.getByRole('menu');
    const openMenu = async () =>
      expect(async () => {
        await main
          .getByRole('button', { name: /^Actions for / })
          .first()
          .click();
        await expect(menu).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
    await openMenu();
    const makePrimary = menu.getByRole('menuitem', { name: 'Make primary sign-in' });
    // The seed records the primary sign-in as firebase-email, which isn't one of the user's
    // linked accounts, so their one account can be made primary.
    await expect(makePrimary).toBeEnabled();
    await makePrimary.click();
    await expect(page.getByText(/is your primary sign-in$/)).toBeVisible();
    await page.reload();
    await expect(main.getByText('Primary sign-in', { exact: true })).toBeVisible();
    await openMenu();
    await expect(makePrimary).toBeDisabled();
    await expect(menu.getByRole('menuitem', { name: 'Unlink account' })).toBeDisabled();
  });
});

/** A 64 px red square, as a PNG: a photo for the editor to frame. */
const RED_SQUARE_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAS0lEQVR42u3PQQkAAAgAsetfWiP4FgYrsKZeS0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEDgsqnc8OJg6Ln3AAAAAElFTkSuQmCC';
