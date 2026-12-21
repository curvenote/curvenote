# Submission forms

How a submission form template becomes a multi-step draft screen, and where each part lives.

## What a form template is

A template is one YAML file describing an ordered list of steps. Templates live in the extension that owns the
venue, under its `src/forms/`: `ee/sites/src/forms/curvenote-article.yml` (the fallback for sites no
extension operates). An extension
registers them from its client entry with `getFormTemplates()`, returning `{ templates, defaultTemplate }`;
`../modules/extensions/README.md` covers how the base picks one.

`schema.ts` (unqualified file names here are in this folder) holds the zod schema (`formTemplateSchema`). A
template has `id`, a positive integer `version`, `title`, an optional `submitUnavailable` message, and
`steps`. The step types are `kind-and-collection`, `files`, `questions`, `statements`, `checks` and `preview`.
The schema also enforces that `preview` is last, that question and statement ids are unique across the
template, that a question has at least two options, and that a files slot is not named `leave-out`. A question
option may carry `stop` text, which halts the flow when chosen.

`version` is stamped onto each draft but nothing reads it back: templates are resolved by `id` alone
(`getFormTemplate`), so there is no migration path between template versions in the code.

Validation happens when the YAML is compiled (below), in the template specs, and on every step save — but only
when the save is "complete" (the action passes `validate: intent !== 'finish-later'`), so a half-filled step
can still be parked.

## From template to screen to saved data

1. **Pick.** `getSiteFormTemplate` (`../modules/extensions/forms.ts`) resolves the site's template.
   `platform/scms/app/routes/app/works.new.site.$siteName/startFromScratch.server.ts` also requires
   `canStartFromUpload` (the template has a `files` step).
2. **Stamp.** `create.server.ts` in
   `packages/scms-server/src/backend/loaders/sites/submissions/drafts/` writes `{ form:
formTemplateStamp(template) }` into the draft work version's metadata.
3. **Load.** The loader is `loadDraft` in
   `platform/scms/app/routes/app/works.$workId.site.$siteName.submission.$submissionVersionId/draft.server.ts`.
   It reads the stamp (`access.server.ts`), resolves the template by id, and for a still-draft work version
   wraps it with `withNewWorkSteps` (`newWorkSteps.ts`), inserting a `details` step after the files step. The
   files step is where a new work's files arrive: one drop zone takes many files or a folder, and each file gets a
   slot guessed from the template slots' `role` (`fileRoles.ts`, `filesDrop.ts`). `parseStepIndex` reads the 1-based `?step=` query parameter.
4. **Render.** `DraftSubmission.tsx` draws the steps in the page with `FormSteps` (a list beside the form, a stepper above it on narrow pages) and the step with `FormFrame`; `DraftStep.tsx` switches on the step
   type. `kind-and-collection`, `files`, `questions`, `statements` and `checks` use `CategorizeStep`,
   `FilesStep`, `QuestionsStep`, `StatementsStep` and `ChecksStep` from `components/`. `preview` and `details`
   come from that route folder (`PreviewStep.tsx`, `DetailsStep.tsx`).
5. **Save.** The action is `draftAction` in the same `draft.server.ts`. Intents are `next`, `save`,
   `finish-later`, `submit`, `update-author-metadata` and `update-title`; `submitUnavailable` blocks `submit`.
   `saveDraftStep` switches on the step type and calls `sites.submissions.drafts.*`: `saveCategorize`
   (`categorize.server.ts`), `saveFiles` (`files.server.ts`), `saveQuestions` / `saveStatements`
   (`stepEntries.server.ts`), `saveWorkFields` (`workFields.server.ts`), plus `saveDetailsStep` in the route's
   `newWorkSteps.server.ts`. On a draft work version, `saveFiles` also moves each work file to the slot the author
   chose, so the manuscript check and metadata extraction read the chosen manuscript. Answers go back into the metadata `form` section
   through `stamp.ts`. `nextStepIndex` picks the redirect; `submit` calls `submit.server.ts`.

**Checks rows** are not stored with the form. `loadChecks` in `draft.server.ts` builds them per request:
`checksRows(readWorkFields(version), readKindChecks(kind?.checks))` — the check list comes from the site
submission kind the draft is filed under, the values from the work version. The editable side is
`checksEditing(version)` merged with `checksChoices(step)`, so the license list and the no-funding and
no-competing-interests wording come from the template.

## The modules here

`schema.ts` template and step zod schemas and the step config types · `steps.ts` step index in the URL,
last-step test, the `StepCheck` ok/refusal shape · `newWorkSteps.ts` adds `details` after the files step for a
brand-new work · `stamp.ts` reads and writes the `form` section of work-version metadata
(template stamp, files, questions and statements answers) · `categorize.ts` kind and collection options and
whether a choice is valid · `files.ts` file rows, slots, labels, certification · `fileFormats.ts`, `fileRoles.ts` guess each dropped file's role from its name and type · `droppedFiles.ts` names the files of a dropped folder · `filesDrop.ts` plans a drop: slots, upload slots, labels · `dropMessages.ts` the toasts and notes a drop shows · `questions.ts` `answer:<id>`
fields and answer validation · `statements.ts` `statement:<id>` checkboxes, storing the accepted text, not
just the id · `checks.ts` turns `@curvenote/check-definitions` results into `ChecksRow`s · `checksEditing.ts`
the editable values behind the checks step · `checksFields.ts` the `check:*` field names, `postedWorkFields`,
`missingFunderError` · `kindChecks.ts` parses a submission kind's check list · `workFields.ts`,
`workFieldsWriter.ts`, `workAuthors.ts` read and write title, authors, abstract, funding, license and
competing interests.

## Generated files

`packages/scms-core/scripts/generate-form-templates.ts`, run by each owning package's
`generate:form-templates` script, parses every `.yml` in the given folder with `formTemplateSchema` and writes
`<name>.generated.ts` beside it, which the client entry imports. Never edit a `.generated.ts` by hand: change
the YAML and re-run the script.

## Adding a field, a step type, or a per-venue list

- **A field on an existing step**: extend that step's schema in `schema.ts`, the component in `components/`,
  the posted-field parser (e.g. `checksFields.ts`, `questions.ts`) and the matching `drafts/*.server.ts` save.
- **A step type**: add a schema to the `formStepSchema` union and export its config type, add a component in
  `components/`, a branch in `DraftStep.tsx` and one in `saveDraftStep` (its `switch` ends in a `never` check,
  so a missing branch is a type error), and, if answers persist, storage in `stamp.ts`.
- **A per-venue list** (licenses, subject areas, statements, stop messages): only the template YAML in that
  venue's extension. A venue's own wording never goes in base code or base tests.

## Tests

Extend the unit tests beside each module (`*.test.ts`) and component (`components/*.spec.tsx`) first; run them
with `bun run --filter @curvenote/scms-core test`. `ee/sites/src/forms/templates.spec.ts` checks every YAML against the schema and its generated module. Route behavior is tested in
`.../works.$workId.site.$siteName.submission.$submissionVersionId/*.test.ts` (`bun run test:scms`), and whole draft walks in `platform/scms/tests/integration/submissions/*.spec.ts`, which
need the test database (`bun run --cwd platform/scms test:integration`). Base tests use made-up
names such as `test-site`.
