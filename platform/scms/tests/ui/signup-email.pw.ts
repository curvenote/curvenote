import { expect, test } from './fixtures';
import type { Locator, Page } from '@playwright/test';
import { codeSentTo, emailsTo, wrongCode } from './mailpit.js';
import { uniqueName } from './personas.js';
import { BLOCKED_DOMAIN } from './playwright.config.js';

/**
 * Signing up by email on /login (the dev config has email sign-in on, with new accounts): an
 * address no account holds asks for a code, enters it in the code dialog, and lands on the
 * sign-up checklist with its address already confirmed. The code is read from Mailpit. Also the
 * code field itself (one real input, drawn as six boxes) and what a refused code says.
 */

const newAddress = (prefix: string, domain = 'example.com') =>
  `${uniqueName(prefix).replace(/\s+/g, '-').toLowerCase()}@${domain}`;

const codeDialog = (page: Page) => page.getByRole('dialog', { name: 'Check your email' });
const codeField = (page: Page) => codeDialog(page).getByLabel('Sign-in code');

/** Asks for a sign-in code on /login, and returns the code once the email is in Mailpit. */
async function askForCode(page: Page, address: string) {
  const field = page.locator('#email-sign-in-address');
  // The email form sits behind a button ("Continue with email" on Core), which does nothing until React hydrates.
  await expect(async () => {
    await page.goto('/login');
    await page
      .getByRole('button', {
        name: /Continue with email|Don't have a Google account|More sign in options|Sign in with email and password/,
      })
      .click();
    await expect(field).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  const before = await emailsTo(address);
  await field.fill(address);
  await page.getByRole('button', { name: /^(Send code|Email me a sign-in code)$/ }).click();
  await expect(codeDialog(page)).toBeVisible();
  await expect(codeDialog(page).getByText(address)).toBeVisible();
  return codeSentTo(address, before);
}

/** Pastes `text` into the field, as the browser's paste does. */
async function paste(field: Locator, text: string) {
  await field.focus();
  await field.evaluate((el, pasted) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', pasted);
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  }, text);
}

test.describe('Signing up by email', () => {
  test.setTimeout(150_000);

  test('a new address gets a code, and the code makes an account with its email confirmed', async ({
    page,
  }) => {
    const address = newAddress('ui-email-signup');
    const code = await askForCode(page, address);
    // Six digits submit the code: there's no need to press Sign in.
    await codeField(page).fill(code);
    await page.waitForURL(/\/new-account\b/, { timeout: 30_000 });

    // The primary sign-in and Confirm your email are done already: the code proved the address.
    await expect(page.getByText('Signup Checklist')).toBeVisible();
    await expect(page.getByText('2 of 5 steps completed')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm email' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByText('3 of 5 steps completed')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Email', exact: true })).toHaveValue(address);
    await page.getByRole('textbox', { name: 'Display Name' }).fill(uniqueName('Email Person'));
    await page.getByRole('button', { name: 'Looks good' }).click();
    await expect(page.getByText('4 of 5 steps completed')).toBeVisible();
    await page.getByRole('checkbox', { name: /I accept the Terms of Service/ }).check();
    const complete = page.getByRole('button', { name: 'Complete Signup' });
    await expect(complete).toBeEnabled();
    await complete.click();
    await page.waitForURL((url) => !url.pathname.startsWith('/new-account'), { timeout: 30_000 });

    await page.goto('/app/settings/account');
    const main = page.getByRole('main');
    await expect(main.getByText(address, { exact: true })).toBeVisible();
    await expect(main.getByText('Confirmed', { exact: true })).toBeVisible();
  });

  test('a wrong code is refused, the field clears, and no account is made', async ({ page }) => {
    const address = newAddress('ui-email-wrong');
    const code = await askForCode(page, address);
    await codeField(page).fill(wrongCode(code));
    await expect(codeDialog(page).getByRole('alert')).toHaveText(/^That code didn’t work/);
    await expect(codeField(page)).toHaveValue('');
    await expect(page).toHaveURL(/\/login$/);

    // The right code still works after a wrong one.
    await codeField(page).fill(code);
    await page.waitForURL(/\/new-account\b/, { timeout: 30_000 });
  });

  test('an address at a blocked domain gets a code that makes no account', async ({ page }) => {
    const address = newAddress('ui-email-blocked', BLOCKED_DOMAIN);
    const code = await askForCode(page, address);
    await codeField(page).fill(code);
    await expect(codeDialog(page).getByRole('alert')).toHaveText(
      /^Addresses at this domain can't sign in with an email code/,
    );
    await expect(page).toHaveURL(/\/login$/);
  });

  test('Use another address closes the code dialog', async ({ page }) => {
    const address = newAddress('ui-email-other');
    await askForCode(page, address);
    await codeDialog(page).getByRole('button', { name: 'Use another address' }).click();
    await expect(codeDialog(page)).toHaveCount(0);
    await expect(page.locator('#email-sign-in-address')).toBeVisible();
  });
});

test.describe('The code field', () => {
  test.setTimeout(150_000);

  test('is one input named code that takes digits only, and a pasted 123-456 keeps all six', async ({
    page,
  }) => {
    const address = newAddress('ui-email-paste');
    const code = await askForCode(page, address);
    const field = codeField(page);

    // One real input, posted as `code`, drawn as six boxes.
    await expect(codeDialog(page).locator('input[name=code]')).toHaveCount(1);
    await expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(field).toHaveAttribute('maxlength', '6');

    // Letters are refused.
    await field.pressSequentially('ab');
    await expect(field).toHaveValue('');
    await field.pressSequentially('1a2');
    await expect(field).toHaveValue('12');
    await field.fill('');

    // Pasted with a dash, as some emails and apps show it: all six digits, and it submits.
    await paste(field, `${code.slice(0, 3)}-${code.slice(3)}`);
    await page.waitForURL(/\/new-account\b/, { timeout: 30_000 });
  });
});
