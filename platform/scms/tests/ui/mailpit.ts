// eslint-disable-next-line import/no-extraneous-dependencies
import { expect } from '@playwright/test';

/**
 * The emails the dev server sent, from Mailpit (`bun run dx:up`, or `docker compose up mailpit`),
 * where development hands every email (`packages/scms-server/.../emails/mailpit.server.ts`).
 * Tests use made-up addresses of their own, so they find their emails among anyone else's.
 */
const MAILPIT = process.env.MAILPIT_URL || 'http://localhost:8025';

type Summary = { ID: string; Subject: string; Created: string };

async function messagesTo(address: string): Promise<Summary[]> {
  const query = encodeURIComponent(`to:"${address}"`);
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${query}&limit=50`);
  if (!res.ok) throw new Error(`Mailpit search failed (${res.status}): is Mailpit running?`);
  const { messages } = (await res.json()) as { messages: Summary[] };
  return messages ?? [];
}

/** How many emails `address` has had so far. Pass it to `codeSentTo` to wait for the next one. */
export async function emailsTo(address: string) {
  return (await messagesTo(address)).length;
}

/**
 * The six-digit code in the newest email to `address`, once it has had more than `before`
 * emails. Never print it.
 */
export async function codeSentTo(address: string, before = 0): Promise<string> {
  let newest: Summary | undefined;
  await expect
    .poll(
      async () => {
        const messages = await messagesTo(address);
        newest = messages[0];
        return messages.length;
      },
      { message: `an email to ${address}`, timeout: 30_000 },
    )
    .toBeGreaterThan(before);
  const res = await fetch(`${MAILPIT}/api/v1/message/${newest!.ID}`);
  const { Text } = (await res.json()) as { Text: string };
  const code = Text.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new Error(`No code in the email to ${address}`);
  return code;
}

/** A six-digit code that isn't `code`. */
export const wrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');
