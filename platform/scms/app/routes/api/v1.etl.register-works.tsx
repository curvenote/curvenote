import type { Route } from './+types/v1.etl.register-works';
import { error405 } from '@curvenote/scms-core';
import { etlRegisterWorksFromRequest } from '@curvenote/scms-server';

export async function loader() {
  throw error405();
}

export async function action(args: Route.ActionArgs) {
  return etlRegisterWorksFromRequest(args.request);
}
