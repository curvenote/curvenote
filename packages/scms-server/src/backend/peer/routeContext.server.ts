import { getConfig } from '../../app-config.server.js';
import { authenticatorFactory } from '../../modules/auth/auth.server.js';
import { sessionStorageFactory } from '../../session.server.js';
import { Context } from '../context.server.js';

export async function peerRouteContext(request: Request): Promise<Context> {
  const [config, auth, sessionStorage] = await Promise.all([
    getConfig(),
    authenticatorFactory(),
    sessionStorageFactory(),
  ]);
  return new Context(config, auth, sessionStorage, request);
}
