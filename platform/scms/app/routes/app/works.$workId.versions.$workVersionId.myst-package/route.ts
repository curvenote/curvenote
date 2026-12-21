import type { LoaderFunctionArgs } from 'react-router';
import { data } from 'react-router';
import { getConfig } from '@curvenote/cdn';
import { signCdnHost, withAppWorkContext } from '@curvenote/scms-server';
import { error404, workContainsMyst, scopes, looksLikeUUID } from '@curvenote/scms-core';
import { mystPackageOutline, type MystPackageResponse } from '../works.$workId/mystPackageOutline';
import { dbGetWorkVersionCdn } from './db.server';

/**
 * JSON-only resource route behind the submission page's MyST package accordion.
 *   GET /app/works/:workId/versions/:workVersionId/myst-package
 *     200 -> MystPackageOutline
 *     502 -> { error }   config.json could not be loaded
 */
export async function loader(args: LoaderFunctionArgs) {
  const ctx = await withAppWorkContext(args, [scopes.work.id.read], { redirect: false });
  const { workVersionId } = args.params;
  // A malformed ID can't match a row and invalid bytes (e.g. %00) crash Postgres
  const version =
    workVersionId && looksLikeUUID(workVersionId)
      ? await dbGetWorkVersionCdn(ctx.work.id, workVersionId)
      : null;
  if (!version || !workContainsMyst(version)) {
    throw error404();
  }
  try {
    const config = await getConfig(signCdnHost(ctx, { cdn: version.cdn, key: version.cdn_key }));
    return data<MystPackageResponse>(mystPackageOutline(config));
  } catch (error) {
    console.error('MyST package config.json could not be loaded', error);
    return data<MystPackageResponse>({ error: 'config.json could not be loaded' }, { status: 502 });
  }
}
