import type { Route } from './+types/v1';
import { error405, version } from '@curvenote/scms-core';
import { withContext } from '@curvenote/scms-server';
import packageJson from '../../../package.json';

export async function loader(args: Route.LoaderArgs) {
  await withContext(args);
  return Response.json({
    version,
    name: 'Curvenote SCMS',
    // Same value the SCMS UI shows as "Build Version" (status bar + "Powered by Curvenote" popover)
    build_version: packageJson.version,
    message: '👋 Welcome to the Curvenote SCMS API 👋',
  });
}

export async function action() {
  throw error405();
}
