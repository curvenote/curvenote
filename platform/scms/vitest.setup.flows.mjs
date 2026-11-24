import { execSync } from 'node:child_process';
import { profileEnv, startServer, stopServer } from './tests/flows/harness/server.mjs';

/**
 * The handshake flows suite (vitest.config.flows.mjs): resets the test database, as the other
 * e2e configs do, and starts the test server with the `mixed` profile. A spec that needs another
 * profile restarts it (tests/flows/harness/server.mjs); the teardown stops whichever is running.
 *
 * SCMS_FLOWS_SKIP_DB_RESET=1 keeps the database as it is, for a local database that was migrated
 * by hand (one without pgmq cannot be reset by prisma migrate reset).
 */
export default async function () {
  if (process.env.SCMS_FLOWS_SKIP_DB_RESET !== '1') {
    execSync('bun run test:db:reset', { stdio: 'inherit', env: profileEnv('mixed') });
  }
  await startServer('mixed');
  return async () => {
    await stopServer();
  };
}
