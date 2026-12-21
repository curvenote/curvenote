import type { DefaultEmailProps } from './types.js';

type Branding = DefaultEmailProps['branding'];

const DEFAULT_PLATFORM_TITLE = 'Curvenote';

export function platformTitle(branding?: Branding): string {
  return branding?.title?.trim() || DEFAULT_PLATFORM_TITLE;
}

export function addedByLabel(name?: string, email?: string): string | undefined {
  return name?.trim() || email?.trim() || undefined;
}

export function roleLabel(role: string): string {
  const lower = role.trim().toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function signInEmailSubject(branding?: Branding): string {
  return `Your ${platformTitle(branding)} code`;
}

export function welcomeEmailSubject(branding?: Branding, approval?: boolean): string {
  const title = platformTitle(branding);
  return approval ? `Your ${title} account is approved` : `Welcome to ${title}`;
}

export function publishedEmailSubject(submissionTitle: string): string {
  return `Published: ${submissionTitle}`;
}

function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function siteRoleEmailSubject(siteName: string, inviter?: string): string {
  return oneLine(
    inviter ? `${inviter} added you to ${siteName}` : `You’ve been added to ${siteName}`,
  );
}

export function workRoleEmailSubject(workTitle: string, inviter?: string): string {
  return oneLine(
    inviter ? `${inviter} added you to “${workTitle}”` : `You’ve been added to “${workTitle}”`,
  );
}

export function approvalRequestEmailSubject(userName: string): string {
  return oneLine(`Waiting for approval: ${userName}`);
}

export function helpRequestEmailSubject(userName: string, branding?: Branding): string {
  return oneLine(`Help request from ${userName} on ${platformTitle(branding)}`);
}
