import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { codeSentTo, emailsTo, wrongCode } from './mailpit.js';
import { navLink, passwordFormEmail, uniqueName } from './personas.js';

/**
 * NEW: a fresh account made in the Firebase Auth emulator for this test (no Google), then signed
 * in with email and password, which lands on the sign-up checklist. The dev config's checklist:
 * the primary sign-in (done), link ORCID, account details, confirm your email, the agreement.
 * Confirming the email reads the code from Mailpit.
 */
const EMULATOR = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? 'localhost:9099'}`;
const PASSWORD = 'ui-test-password-1';

const newAddress = (prefix = 'ui-new') =>
  `${uniqueName(prefix).replace(/\s+/g, '-').toLowerCase()}@example.com`;

async function signInAsNew(page: Page) {
  const address = newAddress();
  const res = await page.request.post(
    `${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    { data: { email: address, password: PASSWORD, returnSecureToken: true } },
  );
  expect(res.ok()).toBe(true);
  const password = page.locator('input[name=password]');
  await expect(async () => {
    await page.goto('/login');
    await page
      .getByRole('button', {
        name: /Continue with email|Don't have a Google account|More sign in options|Sign in with email and password/,
      })
      .click();
    await expect(password).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await passwordFormEmail(page).fill(address);
  await password.fill(PASSWORD);
  await page.getByRole('button', { name: /^Sign in$/i }).click();
  await page.waitForURL(/\/new-account\b/, { timeout: 30_000 });
  return address;
}

/** Skips ORCID and accepts the account details, which opens the Confirm your email step. */
async function upToConfirmEmail(page: Page) {
  const address = await signInAsNew(page);
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(page.getByText('2 of 5 steps completed')).toBeVisible();
  await page.getByRole('textbox', { name: 'Display Name' }).fill(uniqueName('New Person'));
  await page.getByRole('button', { name: 'Looks good' }).click();
  await expect(page.getByText('3 of 5 steps completed')).toBeVisible();
  return address;
}

/** The Confirm your email step's address field, filled in from the account details. */
const addressField = (page: Page) => page.locator('#verify-email-address');
const confirmDialog = (page: Page) => page.getByRole('dialog', { name: 'Confirm your email' });
/** What the dialog says once the code is accepted (its title is then Email confirmed). */
const confirmed = (page: Page) =>
  page.getByRole('dialog', { name: 'Email confirmed' }).getByRole('status');

/** Confirm email, then Continue: sends the code, and the dialog moves on to the code field. */
async function sendCode(page: Page, address: string) {
  const before = await emailsTo(address);
  const dialog = confirmDialog(page);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(dialog.getByText(`We’ll send a 6-digit code to ${address}`)).toBeVisible();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByText(`We sent a 6-digit code to ${address}.`)).toBeVisible();
  return before;
}

test('a new account completes sign-up', async ({ page }) => {
  test.setTimeout(120_000);
  const address = await signInAsNew(page);

  // The checklist, with the primary provider already done.
  await expect(page.getByText('Signup Checklist')).toBeVisible();
  await expect(page.getByText('1 of 5 steps completed')).toBeVisible();

  // Linking ORCID is offered and can be skipped.
  await expect(page.getByRole('button', { name: /ORCID.*Link Account/ })).toBeVisible();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(page.getByText('2 of 5 steps completed')).toBeVisible();

  // Account details, with the email filled in from the account.
  await expect(page.getByRole('textbox', { name: 'Email', exact: true })).toHaveValue(address);
  const name = uniqueName('New Person');
  await page.getByRole('textbox', { name: 'Display Name' }).fill(name);
  await page.getByRole('button', { name: 'Looks good' }).click();
  await expect(page.getByText('3 of 5 steps completed')).toBeVisible();

  // Confirm your email: the address from the details; Complete Signup waits for it.
  const complete = page.getByRole('button', { name: 'Complete Signup' });
  await expect(addressField(page)).toHaveValue(address);
  await expect(complete).toBeDisabled();
  const before = await sendCode(page, address);
  const dialog = confirmDialog(page);
  await dialog.getByLabel('Confirmation code').fill(await codeSentTo(address, before));
  // Six digits submit the code: there's no need to press Confirm.
  await expect(confirmed(page)).toContainText('Email confirmed');
  await expect(confirmed(page)).toContainText(`${address} is confirmed.`);
  // It stays until Continue, then the dialog closes and the step is done.
  await page
    .getByRole('dialog', { name: 'Email confirmed' })
    .getByRole('button', { name: 'Continue' })
    .click();
  await expect(page.getByText('4 of 5 steps completed')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The agreement links, and Complete Signup needs consent.
  await expect(page.getByRole('link', { name: 'Terms of Service' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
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
  const main = page.getByRole('main');
  await expect(main.getByRole('textbox', { name: 'Display name' })).toHaveValue(name);
  // The address the code confirmed shows as confirmed in My Account.
  await expect(main.getByText(address, { exact: true })).toBeVisible();
  await expect(main.getByText('Confirmed', { exact: true })).toBeVisible();
});

test('an empty display name is not accepted', async ({ page }) => {
  test.setTimeout(120_000);
  await signInAsNew(page);
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('textbox', { name: 'Display Name' }).fill('');
  await page.getByRole('button', { name: 'Looks good' }).click();
  await expect(page.getByText('3 of 5 steps completed')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Complete Signup' })).toBeDisabled();
});

test.describe('Confirm your email', () => {
  test.setTimeout(120_000);

  test('the dialog says what is about to happen, and Use another address goes back to the address', async ({
    page,
  }) => {
    const address = await upToConfirmEmail(page);
    const before = await emailsTo(address);
    const dialog = confirmDialog(page);
    await page.getByRole('button', { name: 'Confirm email' }).click();
    await expect(dialog.getByText(`We’ll send a 6-digit code to ${address}`)).toBeVisible();
    // Nothing is sent until Continue.
    await dialog.getByRole('button', { name: 'Use another address' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await emailsTo(address)).toBe(before);

    // Another address, then Use another address again from the code step.
    const other = newAddress('ui-other');
    await addressField(page).fill(other);
    const otherBefore = await sendCode(page, other);
    await expect.poll(() => emailsTo(other)).toBeGreaterThan(otherBefore);
    await dialog.getByRole('button', { name: 'Use another address' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(addressField(page)).toHaveValue(other);
    await expect(page.getByText('3 of 5 steps completed')).toBeVisible();
  });

  test('a wrong code is refused and the field clears; the right one then confirms', async ({
    page,
  }) => {
    const address = await upToConfirmEmail(page);
    const before = await sendCode(page, address);
    const dialog = confirmDialog(page);
    const code = await codeSentTo(address, before);
    const field = dialog.getByLabel('Confirmation code');

    await field.fill(wrongCode(code));
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(field).toHaveValue('');
    await expect(page.getByText('3 of 5 steps completed')).toBeVisible();

    await field.fill(code);
    await expect(confirmed(page)).toContainText('Email confirmed');
    await expect(page.getByText('3 of 5 steps completed')).toBeVisible();
    await page
      .getByRole('dialog', { name: 'Email confirmed' })
      .getByRole('button', { name: 'Continue' })
      .click();
    await expect(page.getByText('4 of 5 steps completed')).toBeVisible();
  });

  test('Send a new code counts down, then sends to the same address', async ({ page }) => {
    await page.clock.install();
    const address = await upToConfirmEmail(page);
    const before = await sendCode(page, address);
    const dialog = confirmDialog(page);
    await codeSentTo(address, before);

    const resend = dialog.getByRole('button', { name: /^Send a new code/ });
    await expect(resend).toHaveText(/^Send a new code in \d+s$/);
    await expect(resend).toBeDisabled();
    const first = Number((await resend.textContent())!.match(/\d+/)![0]);
    await page.clock.fastForward(3_000);
    await expect
      .poll(async () => Number((await resend.textContent())!.match(/\d+/)?.[0] ?? 0))
      .toBeLessThan(first);

    await page.clock.fastForward(60_000);
    await expect(resend).toHaveText('Send a new code');
    await expect(resend).toBeEnabled();
    await resend.click();
    // Asked again within the server's minute, it goes on to the code already sent: no error,
    // and the code field is still there for it.
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await expect(dialog.getByLabel('Confirmation code')).toBeVisible();
    await dialog.getByLabel('Confirmation code').fill(await codeSentTo(address, before));
    await expect(confirmed(page)).toContainText('Email confirmed');
  });
});
