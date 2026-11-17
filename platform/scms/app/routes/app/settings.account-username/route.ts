import type { LoaderFunctionArgs } from 'react-router';
import { scopes } from '@curvenote/scms-core';
import { withAppScopedContext } from '@curvenote/scms-server';
import { usernameRefusal } from '../settings.account/actionHelpers.server';

/**
 * Resource route for My Account's username check, as it's typed: JSON only, no default export.
 * A GET, loaded with `fetcher.load`, so checking doesn't make the page's other loaders run again.
 * It saves nothing; saving checks again.
 *
 *   GET /app/settings/account-username?username=<name>  -> { username, problem }
 *
 * `problem` is why the name can't be had (its format, or someone else has it), or null.
 */
export async function loader(args: LoaderFunctionArgs) {
  const ctx = await withAppScopedContext(args, [scopes.app.settings.account.update]);
  const username = (new URL(args.request.url).searchParams.get('username') ?? '')
    .trim()
    .toLowerCase();
  return { username, problem: await usernameRefusal(ctx, username) };
}
