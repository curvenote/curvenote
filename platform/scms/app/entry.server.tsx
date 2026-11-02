// React Router framework mode picks up `app/entry.server.tsx` automatically.
// We delegate to the shared handler in @curvenote/scms-server so all SCMS-based
// apps get the same streaming + CSP/security header behaviour.
import { registerExtensionsForNavigation } from '@curvenote/scms-core';
import { setAppExtensions } from '@curvenote/scms-server';
import { extensions } from './extensions/server';
import { extensions as clientExtensions } from './extensions/client';

setAppExtensions(extensions);
registerExtensionsForNavigation(clientExtensions);

export { handleRequest as default, streamTimeout } from '@curvenote/scms-server';
