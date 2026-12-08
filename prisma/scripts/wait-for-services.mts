/**
 * Waits, for a bounded time, until each dev service answers, so a script that runs right after
 * `docker compose up` (or with the stack down, or pointed at the wrong port) fails with a message
 * that says which service and port, not a driver's ECONNREFUSED stack.
 *
 * Each service must reply in its own protocol: a TCP connection alone proves nothing, because
 * Docker's port proxy accepts it on the host even while nothing listens in the container.
 */
import net from 'node:net';

export type Service = { name: string; host: string; port: number; protocol: 'postgres' | 'http' };

/** `[::1]` → `::1`: URL keeps the brackets on an IPv6 hostname, and net.connect can't use them. */
const unbracket = (hostname: string) => hostname.replace(/^\[(.*)\]$/, '$1');

/** The host and port a postgres:// URL names (5432 when it names none). */
export function postgresService(databaseUrl: string): Service {
  const url = new URL(databaseUrl);
  return {
    name: 'Postgres',
    host: unbracket(url.hostname),
    port: Number(url.port || 5432),
    protocol: 'postgres',
  };
}

/** An HTTP service at a `host:port` string, such as the Auth emulator's. */
export function httpService(name: string, hostPort: string): Service {
  const { hostname, port } = new URL(`tcp://${hostPort}`);
  if (!port) throw new Error(`${name}: no port in "${hostPort}"`);
  return { name, host: unbracket(hostname), port: Number(port), protocol: 'http' };
}

/** Postgres's SSLRequest; a server that is up replies with one byte, `S` or `N`. */
const SSL_REQUEST = Buffer.from([0, 0, 0, 8, 4, 210, 22, 47]);

function postgresAnswers({ host, port }: Service, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => socket.write(SSL_REQUEST));
    socket.once('data', (reply) => done(reply[0] === 0x53 || reply[0] === 0x4e));
    socket.once('error', () => done(false));
    socket.once('close', () => done(false));
  });
}

async function httpAnswers({ host, port }: Service, timeoutMs: number): Promise<boolean> {
  const url = `http://${host.includes(':') ? `[${host}]` : host}:${port}/`;
  try {
    await fetch(url, { signal: AbortSignal.timeout(timeoutMs) }); // any status means it's up
    return true;
  } catch {
    return false;
  }
}

const answers = (service: Service, timeoutMs = 1000) =>
  service.protocol === 'postgres'
    ? postgresAnswers(service, timeoutMs)
    : httpAnswers(service, timeoutMs);

/**
 * Resolves once every service answers; throws after `timeoutMs` naming the ones that never did.
 */
export async function waitForServices(
  services: Service[],
  { timeoutMs = 60_000, intervalMs = 500 } = {},
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let waiting = services;
  let announced = false;
  for (;;) {
    const ready = await Promise.all(waiting.map((s) => answers(s)));
    waiting = waiting.filter((_, i) => !ready[i]);
    if (waiting.length === 0) return;
    if (Date.now() >= deadline) {
      const list = waiting.map(({ name, host, port }) => `${name} at ${host}:${port}`).join(', ');
      throw new Error(
        `${list} not answering after ${Math.round(timeoutMs / 1000)}s.\n` +
          '  Start the stack with `bun run dx:up`.',
      );
    }
    if (!announced) {
      console.log(`Waiting for ${waiting.map(({ name }) => name).join(' and ')}…`);
      announced = true;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}
