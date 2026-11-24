import { spawn, execSync } from 'child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createShadowCollector } from './tests/matrix/shadowCollector.mjs';

// When set, each [authz-shadow] record the server prints is appended to this file, one
// JSON object per line, for comparing the two answers.
const SHADOW_OUT = process.env.AUTHZ_SHADOW_OUT;

function startSomeProcess(command, args) {
  // Start a server process
  const server = spawn(command, args, {
    stdio: ['ignore', 'pipe', 'pipe'], // Allow capturing stdout/stderr
  });

  const shadow = SHADOW_OUT
    ? createShadowCollector((json) => appendFileSync(SHADOW_OUT, `${json}\n`))
    : undefined;

  // Listen for data from the stdout of the server process
  server.stdout?.on('data', (data) => {
    shadow?.write(data);
    const output = data.toString();
    // Only log important messages to avoid noise
    if (output.includes('ready') || output.includes('error') || output.includes('Error')) {
      console.log(`[server] ${output.trim()}`);
    }
  });

  // Listen for any errors
  server.stderr?.on('data', (data) => {
    const output = data.toString();
    // Log all stderr as it's usually important
    console.error(`[server stderr] ${output.trim()}`);
  });

  // Handle server process exit
  server.on('close', (code) => {
    shadow?.flush();
    console.log(`[server] process exited with code ${code}`);
  });

  // Handle other potential errors
  server.on('error', (error) => {
    console.error(`[server] Failed to start subprocess: ${error.message}`);
  });

  return server;
}

/**
 * Extension packages that keep tables of their own (in their own schema) reset them with a
 * `test:db:reset` script, as the platform does. The platform's reset leaves their schemas alone, so
 * each one runs after it. A package that isn't checked out (a private submodule) is skipped.
 */
function extensionDatabaseResets() {
  const extensions = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extensions');
  const dirs = [];
  for (const ext of existsSync(extensions) ? readdirSync(extensions) : []) {
    const packages = path.join(extensions, ext, 'packages');
    if (!existsSync(packages)) continue;
    for (const pkg of readdirSync(packages)) {
      const manifest = path.join(packages, pkg, 'package.json');
      if (!existsSync(manifest)) continue;
      const scripts = JSON.parse(readFileSync(manifest, 'utf8')).scripts ?? {};
      if (scripts['test:db:reset']) dirs.push(path.join(packages, pkg));
    }
  }
  return dirs;
}

function stopServer(server, callback) {
  if (server && !server.killed) {
    server.kill();
    callback(null, 'Server stopped');
  } else {
    callback(new Error('Server not running or already stopped'));
  }
}

export default async function () {
  execSync('bun run test:db:reset', { stdio: 'inherit' });
  for (const dir of extensionDatabaseResets()) {
    console.log(`Resetting the test schema of ${path.relative(process.cwd(), dir)}`);
    execSync('bun run test:db:reset', { stdio: 'inherit', cwd: dir });
  }

  // An empty file still says the sweep ran with the shadow collected
  if (SHADOW_OUT) writeFileSync(SHADOW_OUT, '', { flag: 'a' });

  console.log('Starting test server...');
  const server = startSomeProcess('bun', ['run', 'test:start-server']);

  // Give the process a moment to start or fail
  await new Promise((resolve) => setTimeout(resolve, 1000));

  // Check if the process is still running
  if (server.killed || server.exitCode !== null) {
    throw new Error('Server process failed to start or exited immediately');
  }

  process.on('exit', function () {
    setTimeout(() => {
      try {
        const lsof = execSync(`lsof -i :3032`).toString();
        if (!lsof) return console.log('no server running on 3032');
        const [cmd, pid, ..._] = lsof.split('\n')[1].split(/\s+/);
        console.log(`killing server... ${pid}`);
        execSync(`kill -9 ${pid}`);
      } catch (error) {
        console.log('Server already stopped.');
      }
    }, 500);
  });

  let ready = false;
  let tries = 0;
  const maxTries = 60;

  // Helper function to delay
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  while (!ready && tries < maxTries) {
    await delay(2000); // Wait 2 seconds

    try {
      const res = await fetch('http://localhost:3032');
      if (res.status === 200) {
        ready = true;
        console.log('Server ready!!!');
      } else {
        tries++;
        console.log(
          `Waiting for server to start... (attempt ${tries}/${maxTries}, status: ${res.status})`,
        );
      }
    } catch (error) {
      tries++;
      console.log(`Waiting for server to start... (attempt ${tries}/${maxTries})`);
    }
  }

  if (!ready) {
    throw new Error(`Server failed to start after ${maxTries} attempts (${maxTries * 2} seconds)`);
  }

  // Stop the server and let vitest exit with its own code: forcing exit(0) here hid every failure.
  return () =>
    stopServer(server, (err, msg) => {
      if (err) console.error(err, msg);
      else console.log(msg);
    });
}
