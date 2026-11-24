/**
 * Local development hands every email to Mailpit (started by `bun run dx:up`) instead of Resend,
 * so it can be read at http://localhost:8025. `MAILPIT_URL` points somewhere else.
 */
export function mailpitUrl(): string | undefined {
  if (process.env.NODE_ENV !== 'development') return undefined;
  return process.env.MAILPIT_URL || 'http://localhost:8025';
}

/** "Name <address>" or a bare address, as Mailpit's send API wants it. */
function parseAddress(value: string) {
  const match = value.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return match ? { Name: match[1], Email: match[2] } : { Email: value.trim() };
}

/**
 * Hands an email to Mailpit's send API. Logs, rather than throws, when Mailpit isn't running, so
 * development carries on as it did before Mailpit.
 */
export async function sendToMailpit(
  url: string,
  email: { from?: string; to: string; subject: string; html: string },
) {
  try {
    const response = await fetch(`${url}/api/v1/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        From: parseAddress(email.from || 'Curvenote <scms@localhost>'),
        To: [parseAddress(email.to)],
        Subject: email.subject,
        HTML: email.html,
      }),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    console.log(`Email to ${email.to} is in Mailpit: ${url}`);
  } catch (error) {
    console.log(`Email to ${email.to} not delivered to Mailpit at ${url} (bun run dx:up):`, error);
  }
}
