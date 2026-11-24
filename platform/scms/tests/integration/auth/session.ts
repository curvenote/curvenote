import { sessionStorageFactory } from '@curvenote/scms-server';

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000).toISOString();

/**
 * A session cookie, as the browser sends it: signed in `signedInMinutesAgo` minutes ago (null: a
 * session from before sign-in times were recorded), and, with `provedMinutesAgo`, having proved
 * an email address with a code that long ago.
 */
export async function sessionCookie({
  signedInMinutesAgo = 0,
  provedMinutesAgo,
}: { signedInMinutesAgo?: number | null; provedMinutesAgo?: number } = {}) {
  const storage = await sessionStorageFactory();
  const session = await storage.getSession();
  session.set('user', {
    userId: 'session-user',
    primaryProvider: 'google',
    provider: 'google',
    pending: false,
    ready_for_approval: false,
    ...(signedInMinutesAgo === null ? {} : { signedInAt: minutesAgo(signedInMinutesAgo) }),
  });
  if (provedMinutesAgo !== undefined) session.set('emailProvedAt', minutesAgo(provedMinutesAgo));
  return (await storage.commitSession(session)).split(';')[0];
}

/** A request, as from a browser holding `cookie`. */
export function requestWith(cookie: string | null) {
  return new Request('http://localhost/', { headers: cookie ? { Cookie: cookie } : {} });
}
