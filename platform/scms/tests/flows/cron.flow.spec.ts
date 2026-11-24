/**
 * Flow 3 on the `mixed` server profile: `cron: legacy`, the default. The tick mints a legacy
 * endpoint-scoped handshake; the endpoints accept that and a cron token alike. See
 * tests/flows/harness/cronStories.ts.
 */
import { cronFlow } from './harness/cronStories';

cronFlow('mixed');
