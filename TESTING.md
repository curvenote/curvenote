# Testing the SCMS

What the SCMS (core, `ee/sites` and the extensions) is tested with, and what a change to it has to
bring with it.

## The test layers

| Layer         | Where                                                                                                                                                                  | What it covers                                                                                                                                                           | Run it                                                                                      |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Persona sweep | YAML suites in `platform/scms/tests/e2e/suites/`, `ee/sites/tests/e2e/suites/` and `extensions/<ext>/packages/<pkg>/tests/e2e/suites/`, run by `tests/e2e/e2e.spec.ts` | Every route's loader and action, called over HTTP as each persona (signed out, a plain user, role holders, admins), with the status, redirect and response it should get | `bun run test:e2e` in `platform/scms`; one suite with `TEST_FILES=<suite> bun run test:e2e` |
| E2E specs     | `platform/scms/tests/e2e/*.spec.ts`                                                                                                                                    | Flows a single request can't show: data set up first, several requests in a row, what was stored                                                                         | `bun run test:e2e:specs` in `platform/scms`                                                 |
| Integration   | `platform/scms/tests/integration/`                                                                                                                                     | Server code against a real database, without HTTP                                                                                                                        | `bun run test:integration` in `platform/scms`                                               |
| UI            | `platform/scms/tests/ui/*.pw.ts` (Playwright)                                                                                                                          | Pages in a browser, signed in as each persona through the Firebase Auth emulator                                                                                         | `bun run test:ui` in `platform/scms`                                                        |
| Unit          | `*.test.ts` next to the code                                                                                                                                           | Functions and modules on their own                                                                                                                                       | `bun run test:scms` (SCMS), `bun run test` (the rest), at the root                           |

The persona sweep, the E2E specs, the integration tests and the UI tests need the local stack
(`bun run dx:up`). They reset only their own databases (`journals_test`, `journals_ui`), never the
dev database.

## Policy

### Every loader and action is in the persona sweep

- Every route with a loader or an action has persona sweep cases, in the suites of the package that
  owns the route: core routes in `platform/scms`, Curvenote sites routes in `ee/sites`, an
  extension's routes in that extension.
- The cases cover each persona the route treats differently: at least signed out, a signed-in user
  with no role on the resource, and each role that is allowed in. Where a role is refused, a case
  says so (401, 403, 404 or the redirect).
- Each intent an action handles and each query param a loader reads has a case as a persona the
  route lets in: a refused request (401, 403, a redirect to sign in) doesn't count toward them. Send
  an action's rows with `fetcher: true`, so the status is the action's own and not that of the
  page's loaders.
- Behaviour that needs data set up first, or a sequence of requests, goes in an E2E spec as well.
  Check what was stored, not only the status code: a redirect can hide a write the action made.

### Tests change in lock step with the code

A PR that adds, extends or changes a loader or an action brings its tests in the same PR:

- a new route: persona sweep cases for it;
- a change to who may do what: the expected statuses in every persona's suite, and a case for the
  persona that lost or gained access.

A PR that only refactors, with no change in behaviour, leaves the tests passing unchanged.

### UI tests at smoke level

A PR that adds or changes a page adds or updates its UI test at smoke level: the page renders for
the personas allowed to see it, its main controls are there, and the others are sent away. Deeper
UI journeys (creating, editing, multi-step flows) may come later.

### Run them locally

Run the tests you added or changed locally before you push: the checks on a pull request don't run
the tests that need the local stack.

### Unit tests

Add unit tests for functions and modules that can be tested on their own.
