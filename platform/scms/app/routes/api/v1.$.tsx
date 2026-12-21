import type { Route } from './+types/v1.$';
import { error404 } from '@curvenote/scms-core';

export async function loader(args: Route.LoaderArgs) {
  console.error(`[v1.*] Not found GET ${args.request.url}`);
  throw error404();
}

export async function action(args: Route.ActionArgs) {
  console.error(`[v1.*] Not found ${args.request.method.toUpperCase()} ${args.request.url}`);
  throw error404();
}
