import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import posthog from 'posthog-js';
// Bundle the extensions posthog-js would otherwise fetch from `api_host`'s `/static/` (a capture
// proxy such as Pluto does not serve it). `dist/recorder` alone is not enough: it registers rrweb
// but not `initSessionRecording`, so the SDK still loads `/static/lazy-recorder.js`.
// `dist/tracing-headers` is for `__add_tracing_headers` below.
import 'posthog-js/dist/lazy-recorder';
import 'posthog-js/dist/tracing-headers';
import { PostHogProvider } from '@posthog/react';
import type { ClientDeploymentConfig } from '@curvenote/scms-core';

type PosthogConfig = NonNullable<ClientDeploymentConfig['posthog']>;

/** Admin area: never session-recorded. */
const UNRECORDED_PATH = '/app/system';

function isUnrecordedPath(pathname: string) {
  return pathname === UNRECORDED_PATH || pathname.startsWith(`${UNRECORDED_PATH}/`);
}

let initialized = false;

function initPosthog({ projectToken, apiHost, app, environment }: PosthogConfig) {
  if (initialized) return;
  initialized = true;
  posthog.init(projectToken, {
    api_host: apiHost,
    defaults: '2026-01-30',
    // Adds X-POSTHOG-SESSION-ID / X-POSTHOG-DISTINCT-ID to requests to this host so
    // server-side capture can be tied to the browser session later.
    __add_tracing_headers: [window.location.host],
    // Don't record if the first page loaded is in the admin area.
    disable_session_recording: isUnrecordedPath(window.location.pathname),
    // Leave autocapture / capture_exceptions / the rest of session recording unset so the
    // PostHog project's remote config controls them.
  });
  posthog.register({ app, ...(environment ? { environment } : {}) });
}

/**
 * Initializes posthog-js from root loader config and provides the client to the tree.
 * Renders children untouched (and loads nothing) when no project token is configured.
 */
export function PostHogRoot({
  config,
  userId,
  children,
}: {
  config: ClientDeploymentConfig['posthog'];
  userId: string | undefined;
  children: ReactNode;
}) {
  if (typeof window !== 'undefined' && config) initPosthog(config);

  // Pause session recording while in the admin area, resume (subject to the project's
  // sampling/trigger settings) when leaving it.
  const { pathname } = useLocation();
  const recordingPaused = useRef(false);
  useEffect(() => {
    if (!config) return;
    const pause = isUnrecordedPath(pathname);
    if (pause === recordingPaused.current) return;
    recordingPaused.current = pause;
    if (pause) posthog.stopSessionRecording();
    else posthog.startSessionRecording();
  }, [config, pathname]);

  useEffect(() => {
    if (!config) {
      if (import.meta.env.DEV) {
        console.warn(
          'analytics.posthog.projectToken variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once analytics.posthog.projectToken is configured',
        );
      }
      return;
    }
    if (userId) {
      posthog.identify(userId);
    } else if (posthog.get_property('$user_state') === 'identified') {
      // signed out: stop attributing events to the previous user
      posthog.reset();
    }
  }, [config, userId]);

  if (!config) return <>{children}</>;
  return <PostHogProvider client={posthog}>{children}</PostHogProvider>;
}
