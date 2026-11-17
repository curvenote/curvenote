import { redirect } from 'react-router';

/**
 * Email Preferences moved into My Account: its setting, Email me notifications, sits under the
 * email address there. Every email the SCMS has sent links "Manage email preferences" here,
 * including ones already in people's inboxes, so this route stays and sends them to My Account's
 * email section. Never delete it. The one-click unsubscribe link is a different route.
 */
export const EMAIL_PREFERENCES_MOVED_TO = '/app/settings/account#emails';

export function loader() {
  // Temporary, so where it points can still change. My Account checks who's signed in.
  throw redirect(EMAIL_PREFERENCES_MOVED_TO, 302);
}

export default function EmailPreferencesMoved() {
  return null;
}
