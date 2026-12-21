# Testing SCMS routes and screens

Which runner picks up which file, where a route's test goes, and how existing tests fake the server.

What tests a change must have is policy, and lives in [TESTING.md](../../../TESTING.md). Where this page and that one differ, that one is right.

## Commands

SCMS scripts live in `platform/scms/package.template.json`; `package.json` is generated from it on install, so edit the template and
run `bun run install:workspace`. Run them from `platform/scms`, or the package through turbo with
`bun run test:scms` (= `test` = `test:unit`). All of them load `.env.test`.

| Command                                             | Config                          | Picks up                                                                                                                                      |
| --------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `test` / `test:unit`                                | `vitest.config.unit.mjs`        | `**/(tests\|app)/**/*.{test,spec}.?(c\|m)[jt]s?(x)`, less `tests/e2e` and `tests/integration`                                                 |
| `test:integration` (resets the test database first) | `vitest.config.integration.mjs` | `app/**/*.spec.ts` and `tests/integration/**/*.spec.ts`                                                                                       |
| `test:e2e`, `test:e2e:*`, `test:ci`                 | `vitest.config.ci.mjs`          | the named path only: `tests/e2e/e2e.spec.ts` is the persona sweep, `test:e2e:specs` is the rest of `tests/e2e` |

`vitest.config.ci.mjs` starts a dev server from `vitest.setup.ci.mjs`, so the e2e suites talk to a real app and a real
database over HTTP; the unit and integration configs both use the `node` environment. An `app/**/*.spec.ts` file is
collected by the unit run _and_ the integration run, so keep those mocked and put database-backed tests in
`tests/integration`. (`tests/integration/db-connectivity.test.ts` matches neither include, so no script runs it.)

Other packages run their own suite: `bun run --filter @curvenote/scms-core test`; never `bun run test --filter <pkg>`.

## A route's unit test

It sits beside the route file. Under `platform/scms/app/routes` the usual name is `route.test.ts` (57
`.test.*` files to 10 `.spec.*`), and a test for one helper takes that helper's name. Under `ee/sites/src`
it must be `route.spec.ts`: `ee/sites/vitest.config.mjs` includes only `src/**/*.spec.{ts,tsx}`.

The route imports its context and database helpers from `@curvenote/scms-server`, so tests mock that module and import
the route afterwards. Prisma is never real: mock `getPrismaClient` to return the one model the route touches. Two
styles are in use — replacing the whole module (`.../app/routes/app/works.$workId.upload.$workVersionId/route.test.ts`
lists every export its route uses), or `importOriginal()` with a few names overridden, lighter for a bigger surface:

```ts
const { dbDeleteDomain } = vi.hoisted(() => ({ dbDeleteDomain: vi.fn() }));
vi.mock('@curvenote/scms-server', () => ({
  withAppSiteContext: vi.fn(async (args: { request: Request }) => ({
    site: { id: 'site-a', name: 'site-a' },
    request: args.request,
  })),
  withValidFormData: vi.fn(async (_schema, formData: FormData, cb) =>
    cb(Object.fromEntries(formData)),
  ),
}));
vi.mock('./db.server.js', () => ({ dbDeleteDomain, dbGetDomains: vi.fn() }));
import { action } from './route.js';
```

The context mock is where access control gets faked: a guard test sets the context to the user it wants, then calls
the loader or action directly with a `Request` and `params`, casting the argument:

```ts
return action({
  request: new Request('http://localhost/app/sites/site-a/domains', {
    method: 'POST',
    body: formData,
  }),
  params: { siteName: 'site-a' },
} as never);
```

Assert on what comes back and on what was not called: a `data(...)` result as `{ init: { status: 404 }, data: {...} }`,
a thrown `httpError` with `await expect(...).rejects.toMatchObject({ status: 403 })`
(`platform/scms/app/routes/api/v1.jobs.$jobId.test.ts`), a redirecting route by its side effect
(`expect(update).not.toHaveBeenCalled()`).

## Component tests

Testing Library is not used anywhere in this repository; there are two patterns.

- Render to a string with `renderToStaticMarkup` from `react-dom/server` and assert on the HTML (nine files in the
  SCMS app, e.g. `platform/scms/app/routes/app/works._index/CreateWorkUpsell.test.tsx`). A component that
  renders in a portal, such as a Radix dialog, produces nothing this way, so that test mocks the wrapper.
- For state and effects, put `// @vitest-environment jsdom` on the file's first line and drive the component with
  `createRoot` and `act` (`.../app/routes/app/works.$workId.upload.$workVersionId/WorkDetailsSections.spec.tsx`).

## Tests in the packages

`packages/scms-core` and `packages/scms-server` use a `vitest.config.mjs` with `globals: true`,
the `node` environment and vitest's default includes, so both `*.test.*` and `*.spec.*` run; tests sit next to the
source they cover (`src/backend/context.submission.scoped.spec.ts`, `src/components/ui/expandable-text.test.tsx`).
`ee/sites` is the same but for its include, which keeps the compiled copies in `dist/` from running too.

Tests in `packages/scms-*` and `platform/scms` never name a real site type or extension: use
made-up names such as `test-site` or `site-a`, so each test reads as behavior every site gets.

## What CI runs

`.github/workflows/ci.yml` runs on pull requests to `main` and on pushes to `main` and `ci-*` branches. It has
three jobs: `lint` (`lint:format`, `lint`, `lint:circular`), `test` (builds the packages, then `bun run test`, every
package except `@curvenote/scms`, on Node 22, 24 and 26) and `scms` (`typecheck`, `bun run test:scms` and a
production build of the SCMS). In a public repository, a pull request's jobs are skipped until a maintainer adds the
`accepted` label.

The end-to-end, integration and UI suites don't run in CI: run them locally.
