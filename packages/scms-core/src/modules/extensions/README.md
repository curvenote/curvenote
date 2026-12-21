# The extension contract

What an SCMS extension can hook into, how the app finds it, and how to add a hook.

Both interfaces are in `packages/scms-core/src/modules/extensions/types.ts`. Below, `C` is a hook on
`ClientExtension` and `S` one added by `ServerExtension`, which extends it, so a server extension implements
both sets; all are optional except `registerNavigation`. Unqualified file names are in this folder. Example
extensions live at `extensions/<ext>/packages/<pkg>/src/{client,server}.ts`; `sites` is
`ee/sites/src/{client,server}.ts`. Private submodules are marked (private).

## Hooks

|     | Group       | Hook                              | Provides                                            | Base caller                                                                                             | Example                                 |
| --- | ----------- | --------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| C   | navigation  | `registerNavigation` (required)   | secondary menus for a mount point                   | `navigation.ts` `registerExtensionNavigation`                                                           | `sites`                                 |
| C   | navigation  | `getIcons`                        | icon components by id and tag                       | `icons.ts` `getExtensionIcon`                                                                           | `sites`                                 |
| C   | tasks/cards | `getTasks`                        | dashboard task cards                                | `tasks.ts`                                                                                              | an extension                            |
| C   | tasks/cards | `getWorkCreateOptions`            | "create new work" menu entries                      | `../workCreate/workCreateOptions.ts`                                                                    | an extension                            |
| C   | tasks/cards | `getTimelineItems`                | work/submission timeline rows                       | `timelineItems.ts`                                                                                      | an extension                            |
| C   | admin       | `getExtensionAdminCard`           | card body on Platform › Extensions                  | `platform/scms/app/routes/app/platform.extensions/ExtensionAdminTabContent.tsx`                         | `sites`                                 |
| C   | admin       | `getDesigns`                      | a tab on the system Design page                     | `platform/scms/app/routes/app/system.design/route.tsx`                                                  | an extension                            |
| C   | sign-in     | `getSignInDesigns`                | designs for the `/login` page                       | `signInDesigns.ts` `resolveSignInDesign`, from `platform/scms/app/routes/_auth/route.login._index.tsx`  | an extension                            |
| C   | workflows   | `getWorkflows`                    | workflow registrations                              | `workflows.ts`                                                                                          | an extension                            |
| C   | checks      | `getChecks`                       | check services and their React surfaces             | `checks.ts`                                                                                             | an extension                            |
| C   | forms       | `getFormTemplates`                | submission form templates + a default               | `forms.ts`                                                                                              | `sites`                                 |
| C   | emails      | `getEmailTemplates`               | React email templates keyed by event                | `email-templates.ts`                                                                                    | an extension                            |
| C   | analytics   | `getAnalyticsEvents`              | event names and descriptions                        | `analytics.ts`                                                                                          | `sites`                                 |
| S   | routes      | `registerRoutes`                  | route entries for a mount point                     | `scms-server/src/modules/extensions/routes.ts`, from `platform/scms/app/routes.ts`                      | `sites`                                 |
| S   | scopes      | `getScopes`                       | a `ScopeTree` of `ext:` scopes                      | `platform/scms/app/routes/app/system.roles/route.tsx`                                                   | an extension                            |
| S   | sites       | `getOperatedSites`                | site names this extension owns                      | `forms.ts`, `submitToSite.ts`                                                                           | an extension                            |
| S   | sites       | `getSiteSeeds`                    | installable site definitions                        | `platform/scms/app/routes/app/platform.extensions/extensionSites.server.ts`                             | an extension                            |
| S   | sites       | `submitToSite`                    | takes over submit-to-site                           | `submitToSite.ts` `resolveSubmitToSiteExtension`                                                        | an extension                            |
| S   | sites       | `getSiteSubmitScope`              | scope needed to submit to an external site          | `submitToSite.ts` `resolveSiteSubmitScope`                                                              | an extension                            |
| S   | work create | `createWorkVersion`               | extension-owned new-version flow                    | `../workCreate/workCreateOptions.ts`                                                                    | an extension                            |
| S   | work create | `resolveResumeDraftPath`          | where to resume a draft                             | `../workCreate/resumeDraft.ts`                                                                          | an extension                            |
| S   | timeline    | `resolveTimelineItems`            | server-decided timeline rows + payloads             | `timelineItems.ts`                                                                                      | an extension                            |
| S   | jobs        | `getJobs`                         | job types and handlers                              | `scms-server/src/modules/extensions/jobs.ts`, from `platform/scms/app/lib/job-queue-consumer.server.ts` | `sites`                                 |
| S   | config      | `getExtensionConfiguration`       | effective config (defaults to the app-config slice) | `platform/scms/app/routes/app/platform.extensions/route.tsx`                                            | an extension                            |
| S   | config      | `getSafeAdminConfig`              | config with secrets obfuscated                      | same route; see `sanitize-admin-config.ts`                                                              | `sites`                                 |
| S   | admin       | `getExtensionAdminActionHandlers` | named POST handlers for the admin tab               | same route                                                                                              | `sites`                                 |
| S   | design      | `getDesignLoaderData`             | loader data for its view on System › Design         | `checks.ts`                                                                                             | an extension                            |

**Who sees a check.** A check service from `getChecks` may name `scopes`: a user is offered it, and sees its runs, only when they hold all of them. The work's layout, checks page, upload page, My Works list and a site's submission page filter on the server (`hiddenCheckServiceIds` over `getAllExtensionCheckServices`, so a check switched off keeps its runs hidden), and runs of a hidden check never reach the browser; the checks route and upload confirm refuse to dispatch one. A service without `scopes` is shown as before. This is how a check is kept to site administrators and opened to authors later by changing its scopes, not its code.

## Finding, loading and enabling an extension

`platform/scms/scripts/generate-extensions.js` scans `ee/*` and
`extensions/*/packages/*` for a package with a `./client` export, then writes
`platform/scms/app/extensions/client.ts` and `server.ts` (imports plus an `extensions` array),
regenerates `package.json` from `package.template.json` (extensions go in `optionalDependencies`), and writes
`turbo.extensions.generated.json`. It runs on install; the generated files are never hand-edited. `package.json`
is tracked, so Bun can resolve the workspace in a fresh clone: commit it, and `bun.lock`, when the template or
the set of extensions changes. `platform/scms/app/entry.server.tsx` then
calls `setAppExtensions(serverExtensions)`
(`packages/scms-server/src/extensions/registry.server.ts`, a module-level list read by
`getAppExtensions()`) and `registerExtensionsForNavigation(clientExtensions)` (`navigation.ts`). Routes take a
separate path: `app/routes.ts` awaits `registerExtensionRoutes(appConfig, extensions)` at module load, before
the app serves anything. Everything else imports the generated arrays directly, e.g. `import { extensions }
from '../../../extensions/server'`.

`app.extensions.<id>` in the deployment app config decides what is live. `getEnabledExtensionConfigs` and
`getExtensionConfig` (`utils.ts`) treat a **present** key as enabled unless `enabled: false`; an absent key
means off, even though the code is linked in. The capability booleans are `routes`, `navigation`, `task`,
`workflows`, `checks`, `dataModels`, `inboundEmail` (`ExtensionConfig` in `types.ts`).
`platform/scms/app/root.tsx` copies the ones set to `true` into a `capabilities` list for the client, so
`checks.ts` and `timelineItems.ts` each have a server-config and a client-config variant that must stay in
step. `getFormTemplates`, `getScopes`, `getJobs` and `getSiteSeeds` are gated only by the extension being
enabled. An extension also ships an `extension.schema.yml` at its package root, which `.app-config.schema.yml`
can pull in with a `$ref` under `app.extensions`, declaring no `required` fields.

## How the base asks "which extension handles this"

It never names one: it passes the whole array to a resolver that matches on data.
`resolveSubmitToSiteExtension` and `resolveSiteSubmitScope` (`submitToSite.ts`) match a site name against
`getOperatedSites`. `getSiteFormTemplate` (`forms.ts`) picks the operating extension's default template, falls
back to the default from an extension that operates no site, and throws if two claim the same default.
`workCreateOptions.ts` matches a create option by `id` and `metadataKey`; `checks.ts` matches a check run's
service id. `resolveSignInDesign` (`signInDesigns.ts`) matches `app.branding.signIn.design` against the ids
from `getSignInDesigns`, keeps the base's own `core` and `classic`, and falls back to `basic`, then
`core`, when nothing matches. The SCMS works out the sign-in state once and passes it in
(`SignInDesignProps`); the extension's design lays out its own buttons from it (`ProviderLoginUI`).
`ProviderLoginUI` draws `email.LoginUI` for `email`, which ignores `button`: a design wanting its own
email look renders `email.LoginUI` with `fields` itself. Firebase's password form is
`firebase.FirebasePasswordLoginUI` when `hasPassword`.

## Adding a hook

1. Add the optional method to `ClientExtension` or `ServerExtension` in `types.ts`, with a doc
   comment saying when the base calls it and what an empty return means.
2. Add the resolver or collector next to it (here, or
   `packages/scms-server/src/modules/extensions/` if it needs server-only imports). If
   it should be gated by an `ExtensionConfig` flag, add the flag and mirror it in `root.tsx`.
3. Call it from `platform/scms` (or `ee/sites`) with the generated `extensions` array,
   and implement it in one extension so there is a real caller.
4. Unit-test the resolver with made-up names, as `forms.test.ts` does (`ext`, `other-ext`).

## Shipping data that isn't TypeScript

Form templates are one `.yml` per template under the extension's `src/forms/`; its own
`generate:form-templates` script runs `packages/scms-core/scripts/generate-form-templates.ts`, which
validates against `formTemplateSchema` and writes `<name>.generated.ts` beside it for the client entry to
import. Site seeds are plain TypeScript typed `ExtensionSiteSeed`.
