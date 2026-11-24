/**
 * Flow 3 on the `new` server profile: `cron: scoped`. The tick mints a cron token for a registered
 * endpoint only, and refuses a row for any other; the endpoints still accept a legacy endpoint
 * handshake. See tests/flows/harness/cronStories.ts.
 */
import { cronFlow } from './harness/cronStories';

cronFlow('new');
