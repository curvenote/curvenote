import { useMyUser } from '../providers/MyUserProvider.js';
import { scopes } from '../scopes.js';
import { isAdmin } from './isAdmin.js';

export type EventOptions = {
  anonymous?: boolean;
  ignoreAdmin?: boolean;
  /**
   * If true, send the event even when the request looks like a client data fetch
   * (GET/HEAD + Sec-Fetch-Dest: empty), e.g. intentional tracking from polling.
   */
  forceTrackPolls?: boolean;
};

export { isAdmin };

/**
 * User-aware ping event hook that can check admin status
 * This version should be used in React components where useMyUser is available
 */
export function usePingEvent() {
  const user = useMyUser();

  return async (
    event: string,
    properties: Record<string, any> = {},
    opts: EventOptions = {},
  ): Promise<void> => {
    // A holder of app:analytics:exclude (ADMIN holds it) is left out, checked without the bypass,
    // as the server's trackEvent does
    if (opts.ignoreAdmin && user?.scopes?.includes(scopes.app.analytics.exclude)) {
      console.log('Ignoring track event for admin:', event);
      return;
    }

    try {
      const response = await fetch('/v1/ping', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          event,
          properties,
          anonymous: opts.anonymous,
        }),
      });

      if (!response.ok) {
        console.warn('Failed to track event:', event, response.status);
      }
    } catch (error) {
      console.warn('Error tracking event:', event, error);
    }
  };
}
