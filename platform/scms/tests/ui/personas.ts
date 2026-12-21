import { expect, type Locator, type Page } from '@playwright/test';
import {
  LOCAL_USERS,
  localUserPassword,
  type LocalUserProfile,
} from '../../../../prisma/local-users.mjs';

/** The seeded local users the UI smoke test signs in as (prisma/local-users.mts). */
export const PERSONAS = {
  U: 'user',
  SA: 'siteAdminCurveSpace',
  PA: 'platformAdmin',
  SYS: 'systemAdmin',
  ALL: 'adminEverything',
} as const satisfies Record<string, LocalUserProfile>;

export type Persona = keyof typeof PERSONAS;

/** Each persona's session, saved once by sign-in.setup.pw.ts. */
export const storageState = (persona: Persona) =>
  new URL(`./.auth/${PERSONAS[persona]}.json`, import.meta.url).pathname;

export const email = (persona: Persona) => LOCAL_USERS[PERSONAS[persona]].email;
export const displayName = (persona: Persona) => LOCAL_USERS[PERSONAS[persona]].displayName;

/**
 * The email field of the email and password form on /login. With email sign-in on, the form
 * that emails a code sits beside it with an `email` field of its own.
 */
export const passwordFormEmail = (page: Page) =>
  page
    .locator('form')
    .filter({ has: page.locator('input[name=password]') })
    .locator('input[name=email]');

/**
 * Sign in with email and password through the Firebase Auth emulator. The form sits behind
 * "Continue with email" on Core (on the classic page, a link button whose text comes from the
 * app-config: "Don't have a Google account?" in the dev config), which does nothing until React
 * hydrates. On a cold dev server the first
 * visit can also reload while Vite optimizes dependencies, so open the page again until a click
 * shows the form. Never logs the password.
 */
export async function signIn(page: Page, persona: Persona) {
  const password = page.locator('input[name=password]');
  await expect(async () => {
    await page.goto('/login');
    await page
      .getByRole('button', {
        name: /Continue with email|Don't have a Google account|More sign in options|Sign in with email and password/,
      })
      .click();
    await expect(password).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  await passwordFormEmail(page).fill(email(persona));
  await password.fill(localUserPassword(PERSONAS[persona]));
  await page.getByRole('button', { name: /^Sign in$/i }).click();
  await page.waitForURL((url) => !/^\/(login|auth)\b/.test(url.pathname), { timeout: 30_000 });
}

/** The made-up works in seed/curve-space.json, owned by U and ALL. */
export const SEEDED_WORKS = {
  twoVersions: { id: 'bfa46b69-005b-48e2-a32f-630bdb78fcae', title: 'UI Smoke Two Versions' },
  textOnly: { id: 'c1ed933b-8d87-4730-b5e5-1214ffbc783e', title: 'UI Smoke Text Only' },
};

/**
 * Made-up works in seed/curve-space.json, one per submission status, owned like SEEDED_WORKS.
 * The smoke tests only read SEEDED_WORKS; tests that change a work use the ones below.
 */
export const STATUS_WORKS = {
  rejected: { id: '5ca48531-82c1-4036-bb0b-765e96d1270d', title: 'Text-Only Lorem Ipsum' },
  published: { id: '7aa84399-8650-48c9-a0e0-8c6bf5725e9d', title: 'Welcome to Curvenote!' },
  unpublished: { id: '1c503224-9523-4ace-966b-a17d3038e3d3', title: 'UI Seed Unpublished' },
  retracted: { id: 'd014b67a-bb82-4b44-8c49-c0291d361f57', title: 'UI Seed Retracted' },
};
export const WORKFLOW_WORK = {
  id: '6882f1d3-2207-4bfe-8497-e1da4ff9c187',
  title: 'UI Seed Workflow',
};
export const SHARE_WORK = { id: 'e25e0616-fda9-4304-88c2-0830a5ffacb7', title: 'UI Seed Share' };
export const ARCHIVE_WORK = {
  id: '0dfced23-21ae-47f3-8fcd-63e70a926e35',
  title: 'UI Seed Archive',
};
/** A made-up work in seed/curve-space.json with no submission: the draft tests submit it. */
export const DRAFT_WORK = {
  id: '2b01258c-75b1-4b94-8bae-9457c4508f39',
  title: 'UI Seed Draft',
};

/** A made-up name no other test or run uses. */
export const uniqueName = (prefix: string) =>
  `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * A link in the app's primary navigation, found by where it goes. The nav is drawn twice (expanded
 * and collapsed); this is the one on screen.
 */
export const navLink = (page: Page, href: string) =>
  page.locator(`nav a[href="${href}"]`).filter({ visible: true });

/**
 * Follow an in-app link to `url`. A click that lands while the page is still hydrating does
 * nothing: React hydrates the link for the click and its handler takes the click from the
 * browser, but React Router drops a navigation asked for before the router has mounted. On a cold
 * dev server, hydration can outlast the checks a test makes on the server-drawn page, so click
 * again until the address changes.
 */
export async function followLink(page: Page, link: Locator, url: RegExp) {
  await expect(async () => {
    if (!url.test(page.url())) await link.click({ timeout: 5_000 });
    await expect(page).toHaveURL(url, { timeout: 5_000 });
  }).toPass({ timeout: 40_000 });
}

/**
 * Remove a user's role from a work's or a site's users list. The role badge itself is the control
 * (a clickable badge inside a form, not a button), followed by a Remove Role confirmation.
 */
export async function removeRole(page: Page, userId: string, role: string) {
  const form = page.locator(`form:has(input[name="userId"][value="${userId}"])`);
  await form.getByText(role, { exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove Role' }).click();
  await expect(form).toHaveCount(0);
}

/** Refused: either sent elsewhere, or shown the 403 page where it stands. */
export async function expectRefused(page: Page, path: string | RegExp) {
  const here = typeof path === 'string' ? new RegExp(path) : path;
  await expect(async () => {
    const away = !here.test(page.url());
    const forbidden = await page.getByText('Insufficient permissions.').isVisible();
    expect(away || forbidden).toBe(true);
  }).toPass({ timeout: 15_000 });
}
