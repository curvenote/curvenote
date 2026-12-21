import type { Plugin, UserConfig } from 'vite';
import { defaultServerConditions, defineConfig, loadEnv, searchForWorkspaceRoot } from 'vite';
import { reactRouter } from '@react-router/dev/vite';
import tsconfigPaths from 'vite-tsconfig-paths';
import appConfigVite from '@app-config/vite';
import path from 'path';
import { readFileSync } from 'fs';
import ViteRestart from 'vite-plugin-restart';
import { loadConfig } from '@app-config/main';
import tailwindcss from '@tailwindcss/vite';
import { pathHasDotSegments } from '../../packages/scms-core/src/utils/http';

const WORKSPACE_ROOT = path.resolve(process.cwd(), '../..');

/** Workspace UI packages resolve to source in dev via package.json "development" exports. */
const WORKSPACE_UI_PATTERNS = [/^@curvenote\/(?!scms-server$|scms-db$|scms-doc-preview$|cdn$)/];

/**
 * Public workspace packages (e.g. @curvenote/common) expose src under this condition rather
 * than "development", so npm consumers never resolve files that are not published.
 */
const SOURCE_CONDITION = '@curvenote/source';

const SERVER_WORKSPACE_PACKAGES = [
  '@curvenote/scms-server',
  '@curvenote/scms-db',
  '@curvenote/scms-doc-preview',
  '@curvenote/cdn',
];

/** optimizeDeps.exclude requires exact package name strings, not RegExp. */
function getWorkspacePackageNames(): string[] {
  const pkg = JSON.parse(readFileSync(path.join(process.cwd(), 'package.json'), 'utf-8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  return Object.keys(deps).filter((name) => name.startsWith('@curvenote/'));
}

/**
 * Rejects `.`/`..` path segments — raw or percent-encoded — while the raw HTTP
 * request-target is still visible. URL parsing normalizes them away when the
 * `Request` is created (`/v1/doi/%2e%2e/%2e%2e` collapses to `/`), so no code
 * downstream can tell the request ever left the `/v1` namespace; an escaped
 * path would land on a document route and cost a full app-shell SSR render.
 */
function rejectDotSegments(): Plugin {
  return {
    name: 'reject-dot-segments',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!pathHasDotSegments(req.url ?? '')) return next();
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ status: 400, message: 'Rejected path with dot segments.' }));
      });
    },
  };
}

export default defineConfig(async ({ mode }) => {
  // Load env file based on `mode` in the current working directory.
  // Set the third parameter to '' to load all env regardless of the `VITE_` prefix.
  const env = loadEnv(mode, process.cwd(), '');
  // SCMS_TASK_CONVERTER_URL points the server at its own task converter.
  if (env.SCMS_TASK_CONVERTER_URL && !process.env.SCMS_TASK_CONVERTER_URL) {
    process.env.SCMS_TASK_CONVERTER_URL = env.SCMS_TASK_CONVERTER_URL;
  }
  await loadConfig(
    {
      environmentOverride: env.VITE_APP_CONFIG_ENV,
      directory: path.resolve(process.cwd(), '.'),
    },
    {
      directory: WORKSPACE_ROOT,
    },
  );

  const userConfig: UserConfig = {
    server: {
      // Listen on all interfaces (0.0.0.0 / ::) so loopback works consistently:
      // `curl http://localhost:…` can use IPv6 while the Pub/Sub emulator’s Java
      // client uses 127.0.0.1 — default host-only bind often refuses one of them.
      host: true,
      port: env.VITE_PORT ? parseInt(env.VITE_PORT) : undefined,
      // Cloudflare tunnel / reverse proxy: Host is the public hostname, not localhost.
      // host.docker.internal: async workers in Docker PATCH job status back to the host SCMS.
      allowedHosts: ['.curvenote.net', 'host.docker.internal', 'localhost'],
      // Vite answers OPTIONS itself; the e2e CORS suite (tests/e2e/cors.spec.ts) needs the app's.
      cors: env.VITE_APP_CONFIG_ENV === 'test' ? false : undefined,
      watch: {
        // Polling watches every file under fs.allow and can hit EMFILE on large monorepos.
        usePolling: false,
        // Playwright writes traces, reports and sign-ins under tests/ui and screenshots while the
        // UI tests and screenshot scenes run; watching them reloads every open page mid-test.
        ignored: [
          '**/node_modules/**',
          '**/tests/ui/results/**',
          '**/tests/ui/report/**',
          '**/screenshots/results/**',
          '**/screenshots/.auth/**',
        ],
        interval: 100,
      },
      fs: {
        // The root node_modules too: fonts that workspace packages import live there (bun's store).
        allow: [
          searchForWorkspaceRoot(process.cwd()),
          WORKSPACE_ROOT,
          path.resolve(WORKSPACE_ROOT, '..', 'node_modules'),
        ],
      },
    },
    optimizeDeps: {
      // Do not prebundle firebase client SDK: Vite otherwise emits separate
      // firebase_app / firebase_auth deps that each embed @firebase/app, so
      // getAuth() throws "Component auth has not been registered yet".
      exclude: [
        ...getWorkspacePackageNames(),
        // Route registrars live in extension server entries imported from root.tsx.
        // Prebundling this into the client optimizer duplicates react-router.
        '@react-router/dev',
        '@react-router/dev/routes',
        '@google-cloud/storage',
        'jwa',
        'jsonwebtoken',
        'jose',
        'gtoken',
        'google-gax',
        'google-auth-library',
        'firebase',
        'firebase/app',
        'firebase/auth',
        '@firebase/app',
        '@firebase/auth',
        'firebase-admin',
        'crypto',
        '@curvenote/cdn',
        'node-fetch',
        // Server only (`waitUntil` in *.server files). Found partway through a session, it made
        // Vite re-optimize and reload every open page, which broke UI tests mid-run.
        '@vercel/functions',
      ],
    },
    ssr: {
      resolve: {
        conditions:
          mode === 'development'
            ? [SOURCE_CONDITION, ...defaultServerConditions]
            : [...defaultServerConditions],
      },
      // pg: Vite bundles linked workspace packages, and with them any dependency it can't
      // resolve from here, so an extension that uses pg directly would
      // bring it in, and its require('crypto') then resolves to the npm `crypto` placeholder
      // that @lumino/coreutils' peer dependency installs. pg is an SCMS dependency so that it
      // resolves at runtime.
      external: ['crypto', 'pg', ...SERVER_WORKSPACE_PACKAGES, '@napi-rs/canvas'],
      noExternal: [
        ...WORKSPACE_UI_PATTERNS,
        'lucide-react',
        'clsx',
        /@codemirror\/.*/,
        /@radix-ui\/.*/,
        // @curvenote/design imports Radix through this umbrella package; bundled like the
        // @radix-ui packages so both share one copy of each Radix context in dev.
        'radix-ui',
        /@heroicons\/.*/,
        /@headlessui\/.*/,
        // myst-transforms imports katex's raw ESM source ('katex/contrib/mhchem/mhchem.js'), which
        // katex's package.json doesn't mark as ESM. Node only loads it when it detects ESM syntax,
        // and Vercel's runtime doesn't. Bundling the whole chain lets Vite resolve it instead.
        'crossref-utils-sdk',
        'myst-to-jats',
        'myst-transforms',
        'katex',
        'posthog-js',
        '@posthog/react',
        // Bundled so only what we use is included. Left external, Node loads date-fns's entry,
        // which re-exports every function as its own file, and react-day-picker's
        // `date-fns/locale` import, which loads every locale: about 1,650 files on a cold start.
        'date-fns',
        'react-day-picker',
      ],
    },
    plugins: [
      // Rejects dot-segment paths while the raw request-target is still
      // visible. React Router registers its handler as a post-middleware, so
      // this pre-middleware runs ahead of it at any position in the array.
      rejectDotSegments(),
      reactRouter(),
      tsconfigPaths(),
      tailwindcss(),
      (appConfigVite as any).default(), // don't know why the default import is not working
      // Plugin to suppress sourcemap warnings for node_modules packages
      {
        name: 'suppress-sourcemap-warnings',
        enforce: 'pre',
        buildStart() {
          // Suppress sourcemap warnings from node_modules
          // These warnings occur when packages include sourcemap references
          // but don't include the source files in their distribution
          const originalWarn = console.warn;
          console.warn = (...args: any[]) => {
            const message = args[0]?.toString() || '';
            // Filter out sourcemap warnings from node_modules
            if (
              message.includes('Sourcemap for') &&
              message.includes('points to missing source files')
            ) {
              return; // Suppress this warning
            }
            originalWarn.apply(console, args);
          };
        },
      },
      ViteRestart({
        restart: [
          '.app-config.*',
          '../../packages/*/package.json',
          '../../packages/*/tsconfig.json',
          '../../packages/scms-server/dist/index.js',
          '../../packages/common/package.json',
          '../../packages/tsconfig/*.json',
          '../../ee/*/package.json',
          '../../ee/*/tsconfig.json',
          '../../extensions/*/packages/*/package.json',
          '../../extensions/*/packages/*/tsconfig.json',
        ],
      }),
    ],
    resolve: {
      conditions:
        mode === 'development'
          ? [SOURCE_CONDITION, 'development', 'import', 'module', 'default']
          : ['import', 'module', 'default'],
      dedupe: [
        'react',
        'react-dom',
        'react-router',
        '@curvenote/scms-core',
        'lucide-react',
        'firebase',
        '@firebase/app',
        '@firebase/auth',
        'posthog-js',
        '@posthog/react',
      ],
    },
  };
  return userConfig;
});
