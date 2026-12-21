# @curvenote/scms-sites-ext

## 0.39.0

### Minor Changes

- Thanks [@jarnett93](https://github.com/jarnett93)! - A site's Users & Access page has the new design: people in a table with search, a role filter, roles changed in place, people added several at a time, and changes undone from a notice. Member shows as Site Editor, and a site keeps at least one Admin. The service account has its own tab, built like API tokens: tokens expire by default, and each `site.serviceAccount.*` scope is enforced by its own action. The token table and dialogs are shared from `@curvenote/scms-core` (`userTokens`).

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Public form drafts are read only from the draft cookie and owned drafts can be saved or submitted only by their owner.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS screens use the `ui` cards, badges, text fields and hover card instead of the deprecated `primitives` ones. Save results on Site settings, kinds, forms, collections and file uploads show as toasts instead of a banner inside the card.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's buttons are the design library's Button. `ui.Button` and `ui.buttonVariants` come from `@curvenote/design/button`. A busy button is a disabled `ui.Button` with `<Spinner data-icon="inline-start" />` (from `@curvenote/design/spinner`) inside. The `action` variant becomes `outline`, the round 40px `icon` size becomes `icon-lg` with `rounded-full`, and the `tiny` size becomes `xs`. `ui.StatefulButton`, the `action` variant and the `tiny` size still work but are deprecated: they will be removed in a later release.

  System > Design has a Library tab that shows the design library's Button in every variant, size and state.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS dialogs are the design library's: 384px wide by default, the footer on a gray band, and a long one scrolls inside so it fits the window. Tall dialogs that scrolled a lot become sheets: `ui.SimpleDialog` takes `layout="sheet"`. Wide ones stay dialogs: `variant="wide"` is the library's widest dialog, 512px. Register DOI opens beside the page, from the new `ui.Sheet` (`SheetBody` scrolls, `SheetActions` is a dialog-style footer). Short wide ones (resume drafts, manage slugs) stay centered dialogs, 512px wide. `@curvenote/design` exports `./dialog` and `./sheet`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's badges, inputs, selects, checkboxes, radios, switches, textareas, labels and date picker come from `@curvenote/design`, which exports each of them on its own path (`@curvenote/design/badge`). Badges take the library's names (`warning` is `orange`, `success` is `green`, `neutral` is `secondary`, `primary` is `blue`, `outline-muted` is `outline`, `mono-light` is `ghost`, `mono-dark` is `default`) and its one size. The old names, `ui.BadgeSize` and the badge `size` prop still work but are deprecated: they will be removed in a later release. `ui.TextField` keeps its name and is built from the library's Field parts. The calendar moves to react-day-picker 9: `ui.pastDateCalendarBounds` returns `startMonth` and `endMonth`, and the caption layout is `dropdown`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's menus, tooltips, popovers, hover cards, toasts, alerts, cards, tabs, accordion, pagination, avatars and toggles come from `@curvenote/design`. Screens keep their `ui.*` names. Tooltips and hover cards keep their 800 ms delay, toasts stay in the bottom-right corner, and `SimpleAlert` and the toast helpers keep their API, built from the library's `Alert` and typed toasts. `TooltipArrow`, `HoverCardArrow` and the accordion trigger's `showChevron` and `chevronSize` are gone, and `PopoverArrow` draws nothing: the library's tooltip draws its own arrow, and its popovers and hover cards have none. `CardTitle` is still a level-3 heading, and `ToggleGroup` items stay joined (`spacing` 0).

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `safeCheckServiceRunDataUpdate` can write a run's status columns in the same update as its data. A check service can name `scopes`: the upload page, the work's checks page and timeline, My Works and a site's submission page offer it and show its runs only to users who hold them, even when its extension's checks are switched off, and the checks route and upload confirm won't dispatch it for anyone else.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 🐛 The submissions sort button and the inbox's filter links, column filters, group chips and layout toggle read the URL a listing is loading, like the shared listing controls, so a click while a change loads builds on it.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS listings take their search bar, filters and pagination from the design library: one Filter button at the end of the search opens every filter, the search is the library's input group, and pagination reads "Showing 1 to 20 of 54". scms-core adds `ListingFilter` and `ListingSortableHead` for the areas' tables, and imports the library directly instead of through new `ui` re-exports.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS site settings take their colors, tables and controls from the design library, and the user search dropdown uses the library's menu items.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Updates Vite to releases patched against the dev-server remote code execution vulnerability CVE-2026-140097.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's last screens that named Tailwind's grays and blues (the build page, status bar, page ground, video player, check reports…) draw from the theme's tokens, and Curvenote's theme no longer remaps Tailwind's gray, stone, slate and blue. Unclassed borders take the theme's `--border`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Core imports Accordion, Avatar, Calendar, Checkbox, Empty, Input, Label, Popover, RadioGroup, Spinner, Switch, Tabs, Textarea and Toggle from `@curvenote/design/<name>` instead of scms-core's `ui`. scms-core's `ui` no longer exports Avatar, Calendar, Empty, RadioGroup, Spinner or Toggle: import them from `@curvenote/design`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Updates React Router and its companion packages to 7.18.7 across the workspace, fixing the open redirect, CSRF bypass, XSS, and prototype pollution vulnerabilities.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The Compute page's upsell now uses the design-system empty state and new add-on copy, with Contact sales opening a prefilled request. Compute Hubs' empty registry uses the same empty state.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Branded emails load their images from the deployment's own public CDN (`api.knownBucketInfoMap.cdn.cdn`) instead of `cdn.curvenote.com`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upgrades fast-xml-parser to ^5.12.1, fixing two quadratic-time denial-of-service advisories: unterminated stop-node scanning (GHSA-474x-hrwr-fgx4) and the validator attribute scanner (GHSA-7cfw-w2rf-f3jc). Adds exploit regression tests for both inputs.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - DOI deposits set the Crossref batch registrant to the prefix owner instead of `Crossref`, preprint deposits name the Site as the posting server in `<institution>`, and the Register DOI panel shows the Site as a preprint's posting server.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Badges use the design library's badge with one color and one icon per status (`ui.StatusBadge`, `ui.SubmissionStatusBadge`). `getStatusButtonClasses` is removed.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The SCMS admin test email and the generic notification email are drawn in the new brand frame (`BrandEmail`), through `ScmsBrandEmail`, which every SCMS email will share. A deployment whose `app.branding.brand` names a partner gets that partner's look; every other deployment gets Curvenote's. The DOI emails are drawn through `ScmsBrandEmail` too, so they follow it and gain the email preferences link in their footer; `ScmsBrandEmail` takes a `tree` for a message with links, bold text or a quote. The partners' definitions move to `@curvenote/email` (`partners`). `BrandEmail` leaves out its heading when it is empty, for a message that brings its own, and its footer can link to email preferences and to unsubscribe separately.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Submissions and the Inbox use the design library's tokens and components: the Inbox's view (grouped or sorted) moves into its Filter, its table and badges come from the library, and the sorted view's sections fold away. All Submissions shows the DOI as a link and each submission's version count, which opens its history. Submission Detail marks each version with its status color, shows activity by default behind a switch, and shows the published version in brand purple.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A site's submission page shows check runs only to people with rights on the work (its authors, a system admin), never to someone who only administers the site. Those who see them get each check's own row, rather than a generic "completed" one.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Fixes Tailwind classes that did nothing (such as `text-md`, `pointer-not-allowed` and `py1`) now that lint checks every class in the SCMS and its packages.

- Updated dependencies:
  - @curvenote/scms-server@0.39.0
  - @curvenote/image-editor@0.3.0
  - @curvenote/scms-core@0.39.0
  - @curvenote/design@0.2.0
  - @curvenote/scms-db@0.39.0
  - @curvenote/common@0.14.1
  - @curvenote/email@0.2.1
  - @curvenote/check-definitions@0.20.2
  - @curvenote/cdn@0.14.1

## 0.38.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A site's journal can be set up by its ISSN, with the journal DOI optional: the Crossref search finds a journal by ISSN, a journal without DOI is registered by its ISSN, saving a new journal whose ISSN Crossref already has offers Crossref's journal instead, and a site on Curvenote's prefix can generate its journal DOI.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Extensions can declare a site that sends peer submissions to a partner, or the site that receives them. Only an extension enabled in `app.extensions` counts, and a receiving site that isn't installed yet answers 404, as if none were declared.

  The SCMS builds the body it sends to a partner for a submission version, keeps the exact text sent, and applies the partner's status messages in order, so an older message never overwrites a newer status.

  Submitting a version to a site that sends to a partner queues the send (`PEER_SUBMIT`), retried after 1 s, 5 s, 30 s and 120 s before the version is marked not sent. A receiving SCMS fetches a submission's files (`PEER_FETCH_FILES`), sends a staff status change to the partner (`PEER_STATUS`), and retries status messages that could not be delivered (`PEER_DELIVER`).

  A status change can ask the site's staff for notes for the author, a reason, or a DOI and link (`options.asks` on the transition). The text goes with the status message to the partner and is stored on the status change on both sides; the author sees it under the status line on their submission page. The receiving site's staff timeline doesn't show it yet.

  A receiving SCMS writes a status change and the message it sends in one transaction, as it does a finished files fetch and its message. A fetch stuck for 10 minutes can be picked up again, and one whose job dies is marked failed and reported to the partner. Received files with the same name and slot are both kept. Submit on a sending site that isn't set up to send (no usable partner origin, or a workflow with no not-sent transition) keeps the draft a draft and says so. Each received file gets 4 minutes to download and may be up to 100 MB, and a download that fails for a moment, or a files job cut off mid-download, is retried by the queue instead of failing the version.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The DOI row on a site submission says the work has no web version, so it can't get a DOI until one is built, instead of "Could not check the DOI requirements. Reload the page to try again." Register DOI returns the same reason instead of failing. The "readiness check failed" log shows the status (for example "404 Article was not found") instead of "undefined" when the CDN loader throws a response.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Staged uploads are verified at commit: a staged object is content-addressed by client claim (`<namespace>/<md5>` in the hashstore), and `POST /v1/uploads/commit`, the browser upload's complete step and `storeSubmissionAsset` (a submission's own images staged the same way) now compare the stored object's size and md5 — the provider's own digest when it is trustworthy (S3's ETag, GCS's md5Hash), the object's hashed bytes otherwise — against the declared values before copying anything into a used key, and apply the declared content type to the copy — re-checked against the slot's upload config at the complete step. A mismatching object is deleted so a later stage can re-upload it under the same md5, and a staged object replaced between the check and the copy is caught before its copy is used. A declared `size` must now be a non-negative integer at stage, commit and complete.
  The `uploadConfig` parameters stay optional for compatibility: a caller on the earlier signatures (no `uploadConfig`, or `{ md5, name }` for `storeSubmissionAsset`) compiles and runs as before — its staged bytes are still verified against the declared md5, with the slot match, size and content-type restrictions applying only to callers that pass the config.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A Crossref journal found by name or DOI saves as its card shows it: the card's ISSNs are normalized, an ISSN Crossref lists as both electronic and print is offered once, a record whose ISSNs have no type reads the first as print, as Crossref's deposit schema does, and the next as electronic, and the save is checked against the card's ISSNs rather than every ISSN Crossref lists.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - In the Register DOI dialog, where the DOI resolves to and the versioning are rows of the registration details list at the same size as the other rows, with more space between rows and between sections.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A workspace can send `/sites/<slug>` to a lab site on its own domain: `/sites/<slug>/<path>?<query>` answers a 302 to `https://<domain>/<path>?<query>`, and an unknown slug answers 404. Platform admins add, edit and delete these routes in the Sites card on Platform > Extensions, which shows for each route the site that has its domain, or warns when no site has it yet or the site is private. Routes are stored as `sites-router` rows in the Object table, so no migration is needed.

- Updated dependencies:
  - @curvenote/scms-core@0.38.0
  - @curvenote/scms-server@0.38.0
  - @curvenote/scms-db@0.38.0
  - @curvenote/check-definitions@0.20.0
  - @curvenote/common@0.14.0
  - @curvenote/cdn@0.14.0

## 0.37.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - When a DOI registration attempt ends, the site admin who started it with Register or Retry gets an email: the DOI is registered (with Crossref's warning when there is one), or the registration did not complete, with the reason and a link to the submission. Both are drawn in the brand frame (`BrandEmail` from `@curvenote/email`, gradient edge), with the DOI, submission and site as details and the text written for each failure reason; `ee/sites` now depends on `@curvenote/email`, which is now in `packages/email`, so every deploy tree already carries it. A new `DOI_NOTIFY` job sends it, scheduled in the transaction that closes the registration. `DoiDeposit` gains `created_by_id` (who started the attempt) and `notified_at` (set before sending, so an attempt is emailed once); the migration must be applied before this code runs. A registration already in progress when this deploys has no recorded starter, so it ends without an email. Both emails are on the Email Test page (System › Email Test): type a failure code or Crossref's message and the preview shows the email written for it. The extension's client entry lists them and loads the templates on the first preview, so its build now splits chunks.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Compute hubs are now records in the database. System admins register BinderHubs and JupyterHubs in System > Compute Hubs, check their health from SCMS, and add each hub to the sites that may use it; a hub can only be removed from the registry once it is on no site. Sites get a Compute page (`/app/sites/<site>/compute`). Its table lists the hubs on the site, each with its description, URL, what uses it and its health; site admins choose which of them the site and each submission kind use, and change the `jupyter` settings for the whole site or for one kind. A site with no hub has no compute: unless its theme config names a server, the site API sends it with no `jupyter` settings, so themes don't fall back to mybinder.org. The site API patches the chosen hubs into `theme_config.jupyter` (`binderUrlOverride` or `dedicatedHub`), so what themes read is unchanged; a site that hasn't saved Site > Compute keeps the server in its theme config until it does. Compute comes with a site's plan: a system admin switches it on with Enable Compute in Site > Advanced. Until then, the Compute page tells site admins that compute isn't in their plan and opens the support dialog, with a message ready, to ask for it. Two new site scopes, `site:compute:read` and `site:compute:update`, go to site admins, and saves and hub changes are recorded on the activity log.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The DOI Registration page is shorter. Status and registration account are one **Registration** card that shows the method, the prefix and what a DOI looks like (`10.62329/kfmr3846`). On Curvenote's prefix it ends with one line pointing to Sales for an own prefix, instead of a second Enterprise box. "Start over" is now **Reset DOI setup**, and its dialog says what goes, that Submission Kinds stay, and that a reset only works before any DOI is registered. Setup shows an example DOI for each option and says the own prefix needs a Crossref account. The other cards keep one or two lines of explanation each.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The public submission form's action answers 404 for a form that doesn't exist on the site, before any intent runs. Its ORCID and ROR lookups no longer answer for a form nobody can open.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The SCMS jobs API now checks who may read, update, create and link each job, and previews and magic links only reach the submission and site they were created for.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Advanced is the last item in a site's administration menu.

- Updated dependencies:
  - @curvenote/scms-server@0.37.0
  - @curvenote/scms-db@0.37.0
  - @curvenote/scms-core@0.37.0
  - @curvenote/common@0.13.1
  - @curvenote/email@0.2.0
  - @curvenote/image-editor@0.2.1
  - @curvenote/check-definitions@0.19.2
  - @curvenote/cdn@0.13.1

## 0.36.0

### Patch Changes

- Updated dependencies:
  - @curvenote/scms-core@0.36.0
  - @curvenote/scms-server@0.36.0
  - @curvenote/common@0.13.0
  - @curvenote/cdn@0.13.0
  - @curvenote/check-definitions@0.19.1
  - @curvenote/scms-db@0.36.0

## 0.35.0

### Minor Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - `@curvenote/image-editor` is now in `packages/` (private until its first npm publish): it no longer needs `@curvenote/ui` (its tooltip and `cn` are its own), takes React 18 or 19, and asks for an image from another origin with CORS so it can be reframed. The submission SEO page uses it for the thumbnail (16:9) and banner (3:1): click or drop an image, frame it, and it uploads to the site's public folder. "Reset to submitted" shows the submitted image in its place while it's hovered, and the "Set here" badges are gone.

- Thanks [@rowanc1](https://github.com/rowanc1)! - A submission in a site opens under a menu of its own, in the site menu's place, with a way back to All Submissions: Overview (the page as it was), Versions (the versions listing on a page of its own) and SEO. The SEO page sets the description, thumbnail and banner that search, cards and shares show, each with a reset back to what the work was submitted with. The thumbnail and banner are the submission's own assets: always in the private bucket under `sub/<submissionId>/`, and copied to the public bucket while one of its versions is published (the publish and unpublish jobs move them, like a work version's files). Adds `Submission.description`, `thumbnail` and `banner` (migration `20261031120000_add_submission_description_thumbnail_banner`; the image columns hold storage paths), which the public site works API uses ahead of the work's own, plus `links.banner`. `SecondaryNav` takes `back` and `to`, and the submission version timeline JSON moved from `/versions` to `/timeline`.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A DOI registration that fails or is rescheduled now logs an error, so a stuck deposit or a Crossref outage shows in the error logs before the 72-hour horizon. When a failed job settles its deposit, the job message carries the failed job's last message as the cause, and network failures name their system error code. A refused cron tick logs whether `api.cron.secret` is unset or the Bearer secret doesn't match.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The journal setup dialog in DOI Registration finds the Site's Crossref journal by name or DOI, starting with the Site's title, so an admin no longer has to look up the journal DOI on Crossref. Each result shows its title, journal DOI and ISSNs, and a journal another Site uses shows disabled. "My journal isn't on Crossref yet" opens the form for a new journal.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Register DOI dialog asks whether each author without an ORCID is a person or an organization, and Register stays disabled until every highlighted author has an answer. Organizations go to Crossref as organization contributors. The site remembers each answer by the author's name, so the next submission with that author is already set and folded with the other settled authors. A name that differs only in capitals, spaces or punctuation is still asked, with the earlier answer shown as a hint. Retry on a failed registration opens the dialog first when an author still needs an answer. An author marked `collaboration: true` in the MyST source is always an organization. This replaces the warning that asked admins to edit the MyST source for a one-name author. Adds the `SiteDoiAuthor` table and `DOI_AUTHOR_TYPE` to `@curvenote/scms-core`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A newly registered DOI shows as a disabled link until doi.org resolves it, with a hover saying the DOI isn't available yet and can take a few minutes after registration. The row then switches to the doi.org link without a page reload. A DOI registered more than 30 minutes ago always shows the doi.org link.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The site menu's header and the submission menu's site mark show the site's favicon, which fits their small square, instead of cropping a wide logo into it. A site without a favicon still shows its logo.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A site's submission transitions now act only on that site's submissions: a transition naming a submission version from another site is treated as not found. A site can no longer move another site's submissions through its actions.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A site's domains page now acts only on that site's domains: the site comes from the page's URL, not a hidden form field, and deleting a domain or making it the default refuses a domain that belongs to another site with a 404.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove the classic collections page (`/app/sites/:siteName/collections-classic`) and its link from Collections, and the classic kinds page (`/app/sites/:siteName/kinds-classic`). The collections page set every collection on a private site to the `PRIVATE` workflow when saved.

- Updated dependencies:
  - @curvenote/scms-core@0.35.0
  - @curvenote/check-definitions@0.19.0
  - @curvenote/common@0.12.0
  - @curvenote/scms-server@0.35.0
  - @curvenote/scms-db@0.35.0
  - @curvenote/image-editor@0.2.0
  - @curvenote/cdn@0.12.0

## 0.34.0

### Patch Changes

- Updated dependencies:
  - @curvenote/common@0.11.1
  - @curvenote/scms-core@0.34.0
  - @curvenote/scms-server@0.34.0
  - @curvenote/check-definitions@0.18.2
  - @curvenote/cdn@0.11.1
  - @curvenote/scms-db@0.34.0

## 0.33.0

### Patch Changes

- Updated dependencies:
  - @curvenote/scms-core@0.33.0
  - @curvenote/scms-server@0.33.0
  - @curvenote/check-definitions@0.18.1
  - @curvenote/scms-db@0.33.0

## 0.32.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.18.0
  - @curvenote/scms-core@0.32.1
  - @curvenote/scms-server@0.32.1
  - @curvenote/scms-db@0.32.1

## 0.32.0

### Patch Changes

- Updated dependencies:
  - @curvenote/scms-core@0.32.0
  - @curvenote/scms-server@0.32.0
  - @curvenote/scms-db@0.32.0

## 0.31.0

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-core@0.31.0
  - @curvenote/scms-server@0.31.0
  - @curvenote/scms-db@0.31.0

## 0.30.1

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission with a live DOI now only locks its last published version: while another version stays published, the DOI keeps resolving to it, so any version can be unpublished or retracted with the usual confirmation. Every status change on the submission page is confirmed in a dialog instead of a browser confirm, and a system admin taking the last published version offline sees which DOI stops resolving.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Remove two status menus nothing renders since June: the old submissions list (`SubmissionList`, `SubmissionListItem`, `SubmissionActionsArea` and their transition hooks) and `VersionsListing`. Neither applied the registered DOI lock. Status changes happen only on the submission page, which does.

- Updated dependencies:
  - @curvenote/scms-core@0.30.1
  - @curvenote/scms-server@0.30.1
  - @curvenote/scms-db@0.30.1

## 0.30.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - DOI Registration has a Site type card: a Site Admin marks the Site as a Journal and sets up the
  journal its Journal Articles are registered under, picking it up from Crossref when Crossref
  already has it, or entering a new one that Crossref creates with the first article.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The submission page names a DOI that is still being registered only to members who can see DOIs. Other members still see unpublish as unavailable and can contact Curvenote, and the timeline shows them DOI registration events without the DOI or the failure details.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission with a DOI registered or being registered can no longer be unpublished or retracted, from the site, the API, the jobs endpoint or a queued job, and a Site with such DOIs can no longer be made private; a Curvenote system admin still can, after a warning that names the DOI on the submission page and counts the DOIs that break in the Site settings. The submission page and the Site settings show those actions as unavailable with a way to contact Curvenote, and a refused change now shows a message. DOI registration waits until an unpublish in progress finishes, and a private Site cannot register DOIs: it no longer shows Register, Retry or DOI Registration.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Show the publication date in the Register DOI dialog as the calendar day sent to Crossref. It was
  formatted from a UTC timestamp in the browser's timezone, so users west of UTC saw the day before.
  Publication dates stored with a time now show their UTC day everywhere (submission details,
  listing, DOI dialog), matching the deposit. Add `utcDayFromDate` to `@curvenote/scms-core` for the
  UTC calendar day of a `Date`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The Register DOI dialog lists missing authors, abstract and license as separate recommended-metadata
  warnings. Any license with a URL is now deposited, not only Creative Commons ones. MyST collaborations
  are deposited as Crossref organizations, and a person with a single name now blocks registration
  instead of being left out of the record.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Send PostHog events for the life of a DOI registration: `doi_registration_attempted`, `doi_registration_succeeded`, `doi_registration_failed` and `doi_registration_refused`. Adds `captureServerEvent` (never throws, short timeout) to `@curvenote/scms-server` and the `analytics.posthog.apiName` and `analytics.posthog.environment` options. A refused registration now carries a coarse `code`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Journal setup fixes: journal saves and removal no longer carry a version from the browser; Crossref ISSNs are compared normalized and a mismatch points at the field that differs; an unchanged save writes nothing; a locked journal reads as locked; the lookup offers Cancel before it finds anything; Curvenote's prefix is no longer called the Site's own.

- Updated dependencies:
  - @curvenote/common@0.11.0
  - @curvenote/scms-server@0.30.0
  - @curvenote/scms-core@0.30.0
  - @curvenote/cdn@0.11.0
  - @curvenote/check-definitions@0.17.6
  - @curvenote/scms-db@0.30.0

## 0.29.0

### Minor Changes

- [#1097](https://github.com/curvenote/curvenote/pull/1097) [`cdd9bb3`](https://github.com/curvenote/curvenote/commit/cdd9bb349f3f1f5c0c7eb1637ba4ddc85820f448) Thanks [@rowanc1](https://github.com/rowanc1)! - Add site admin UI for Typography (Google or uploaded fonts with live preview) and Domains & Redirects (ordered redirect rules with validation). Also adds font license metadata on Advanced, theme_config validation, and site design activity types.

### Patch Changes

- [#1106](https://github.com/curvenote/curvenote/pull/1106) [`c9ea28a`](https://github.com/curvenote/curvenote/commit/c9ea28a6f57a47331f424ba214e53d4f778af89c) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Declare `myst-to-jats` as a direct dependency so `build:scms` builds it. `crossref-utils-sdk` imports
  it, and in the monorepo it resolves to the workspace package, which Turbo did not build because no
  workspace package depended on it.
- Updated dependencies [[`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526), [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526), [`cdd9bb3`](https://github.com/curvenote/curvenote/commit/cdd9bb349f3f1f5c0c7eb1637ba4ddc85820f448), [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526)]:
  - @curvenote/common@0.10.0
  - @curvenote/scms-server@0.29.0
  - @curvenote/scms-core@0.29.0
  - @curvenote/cdn@0.10.0
  - @curvenote/check-definitions@0.17.5
  - @curvenote/scms-db@0.29.0

## 0.28.0

### Minor Changes

- [#1098](https://github.com/curvenote/curvenote/pull/1098) [`4b20cec`](https://github.com/curvenote/curvenote/commit/4b20cec34fc1ae71b276b7ed2e30540b4fbb2e7c) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Crossref deposit builder (`assembleDeposit` over crossref-utils-sdk). The submission detail DOI row checks deposit readiness, lists what is missing, and opens a Register DOI dialog summarising what Crossref would receive. Register is disabled and no DOI is reserved yet.

- [#1099](https://github.com/curvenote/curvenote/pull/1099) [`a6bcd5d`](https://github.com/curvenote/curvenote/commit/a6bcd5dcbf271ce3fb3728183fbaac0f11144780) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Register DOIs: the Register DOI dialog reserves a DOI under the site's prefix, stores the deposit XML and posts it to Crossref from a `CROSSREF_DEPOSIT` job. The submission DOI row shows the registration in progress, or unsuccessful with Retry. The result poll arrives in a later release.

- [#1099](https://github.com/curvenote/curvenote/pull/1099) [`749e4a3`](https://github.com/curvenote/curvenote/commit/749e4a36cd81e64c3b9591d807ecea26a8d5be23) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Show each step of a DOI registration in the submission DOI row: sending, waiting for Crossref,
  registered (with Crossref's warning, if any), or unsuccessful with a readable reason and Retry. The
  row refreshes itself while Crossref works, and the timeline shows the result with the same reason.
  A DOI registered on the submission now wins over the work's DOI in the site submissions list and on
  the work's submission page. The failed activity reads "DOI registration unsuccessful".

- [#1099](https://github.com/curvenote/curvenote/pull/1099) [`67959cf`](https://github.com/curvenote/curvenote/commit/67959cfc8ef1dacb33903ec08274244dae4fb2b3) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Follow a DOI deposit up with Crossref: a `CROSSREF_POLL` job reads the deposit's result, rescheduling
  itself until Crossref has processed it (72 hours at most), and settles the registration. On success
  it sets `Submission.doi`, so the DOI resolves through the platform lookup; on failure it keeps
  Crossref's message on the deposit.

- [#1099](https://github.com/curvenote/curvenote/pull/1099) [`3a0c253`](https://github.com/curvenote/curvenote/commit/3a0c253670582c49d2a04fc08f6338d2f3653420) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Choose which Submission Kinds can register DOIs, and as what: Site > DOI Registration gains an
  Eligible Submission Kinds card (Preprint for now) and a read-only Versioning policy card. Register
  and Retry refuse submissions of a kind that is not eligible, and every existing kind starts not
  eligible, so a site admin enables a kind before its submissions can register. Adds
  `SubmissionKind.doi_content_type`, `DoiRegistration.content_type` (backfilled to `PREPRINT`), and
  `DOI_CONTENT_TYPE` / `isDoiContentType` in scms-core.

- [#1096](https://github.com/curvenote/curvenote/pull/1096) [`a0a1436`](https://github.com/curvenote/curvenote/commit/a0a14367e750a3a306bba5714f0f67fb2d4aa4d2) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add the DOI registration foundation: `DoiRegistration`, `DoiDeposit` and `Submission.doi`,
  registration statuses and Crossref job types, a Crossref deposit and result client in the sites
  extension, DOI resolution through `Submission.doi` before work DOIs (also shown as the DOI in the
  site-work DTO), and a guard that keeps a Site's DOI setup from being unlinked or reset while it has
  registered DOIs.

- [#1084](https://github.com/curvenote/curvenote/pull/1084) [`b37915e`](https://github.com/curvenote/curvenote/commit/b37915e49a5de2bad6016a8b6a07daa8f95651fc) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add the site DOI configuration foundation: the `SiteDoiConfig` model, `site:doi`
  scopes for admins and members, Crossref config, and a Crossref client in the sites
  extension that looks up prefix owners and checks a depositor role.

- [#1087](https://github.com/curvenote/curvenote/pull/1087) [`c520f82`](https://github.com/curvenote/curvenote/commit/c520f82c12cd1dd6b6fd92f2b16fa4bbe57200c3) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add Site > DOI Registration: a site admin chooses Curvenote-managed registration or the
  site's own Crossref prefix (Enterprise, behind `site.data.doiCustomPrefixEnabled`), and a
  system admin links the Crossref role, which is validated against Crossref before the site
  becomes active. Adds `api.crossref.prefix` and `api.crossref.role` to the app config. The
  screen is gated per user by the `app:sites:doi:feature` scope, granted through a Role (e.g.
  `doi-preview`).

### Patch Changes

- [#1086](https://github.com/curvenote/curvenote/pull/1086) [`1178a42`](https://github.com/curvenote/curvenote/commit/1178a4293bc80226e0ecda52d02d602351852bc8) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Make tag assign, remove and create on the submission details page optimistic,
  allow changing several tags at once, and report failures with a toast.

- [#1095](https://github.com/curvenote/curvenote/pull/1095) [`7332122`](https://github.com/curvenote/curvenote/commit/7332122f5e234b8522bc3b91c415bdfc176d1478) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Show how many submissions use each tag on the site Tags page, and say how many
  submissions lose the tag in the delete confirmation. The count includes unlisted
  submissions, since deleting a tag removes it from all of them.
- Updated dependencies [[`749e4a3`](https://github.com/curvenote/curvenote/commit/749e4a36cd81e64c3b9591d807ecea26a8d5be23), [`3a0c253`](https://github.com/curvenote/curvenote/commit/3a0c253670582c49d2a04fc08f6338d2f3653420), [`a0a1436`](https://github.com/curvenote/curvenote/commit/a0a14367e750a3a306bba5714f0f67fb2d4aa4d2), [`e63c0eb`](https://github.com/curvenote/curvenote/commit/e63c0eb50ceeea766c3c2317ecb5ffafe7007bbf), [`b37915e`](https://github.com/curvenote/curvenote/commit/b37915e49a5de2bad6016a8b6a07daa8f95651fc), [`c520f82`](https://github.com/curvenote/curvenote/commit/c520f82c12cd1dd6b6fd92f2b16fa4bbe57200c3), [`7332122`](https://github.com/curvenote/curvenote/commit/7332122f5e234b8522bc3b91c415bdfc176d1478), [`1178a42`](https://github.com/curvenote/curvenote/commit/1178a4293bc80226e0ecda52d02d602351852bc8)]:
  - @curvenote/scms-core@0.28.0
  - @curvenote/scms-server@0.28.0
  - @curvenote/scms-db@0.28.0

## 0.27.0

### Patch Changes

- Updated dependencies [[`dd67dab`](https://github.com/curvenote/curvenote/commit/dd67daba6879da9bc245828fd93df298e769009b), [`b2adb3e`](https://github.com/curvenote/curvenote/commit/b2adb3e78e5a2f4c860eeea0cb50bf5098d79bdb)]:
  - @curvenote/scms-core@0.27.0
  - @curvenote/common@0.9.0
  - @curvenote/scms-server@0.27.0
  - @curvenote/check-definitions@0.17.4
  - @curvenote/scms-db@0.27.0

## 0.26.1

### Patch Changes

- Updated dependencies [[`abe82ca`](https://github.com/curvenote/curvenote/commit/abe82cae178600ef6b256cce0c6bb5e115df83d6)]:
  - @curvenote/scms-core@0.26.1
  - @curvenote/scms-server@0.26.1
  - @curvenote/scms-db@0.26.1

## 0.26.0

### Minor Changes

- [#1075](https://github.com/curvenote/curvenote/pull/1075) [`93e3133`](https://github.com/curvenote/curvenote/commit/93e3133b9102a5e4a831f24b1bbcf2808930402a) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add a site-admin Tags catalog: list, create, rename the display label, and
  delete editorial tags. Catalog writes stay on the admin page; `name` is
  immutable after create; delete cascades assignments.

- [#1076](https://github.com/curvenote/curvenote/pull/1076) [`9122852`](https://github.com/curvenote/curvenote/commit/912285217372d9faa14ffb45785fc1a0938360c8) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Filter the site-admin submissions listing by editorial tags via a Tags
  multi-select chip (`tagIds` CSV of catalog ids).

- [#1069](https://github.com/curvenote/curvenote/pull/1069) [`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add editorial tags on submissions: a site-scoped catalog, add and remove from
  the site-admin submission details page, display on the submissions listing, the
  catalog on `GET /v1/sites/:siteName`, and `submission_tags` on the published
  work payload.

### Patch Changes

- [#1077](https://github.com/curvenote/curvenote/pull/1077) [`e0184b9`](https://github.com/curvenote/curvenote/commit/e0184b9bafd53feadea8f5ed4db98fa87adcb6c6) Thanks [@rowanc1](https://github.com/rowanc1)! - Rework the site Website & Design page: the settings panel is now full height and scrolls on its own, unsaved changes block navigation with a save/discard/keep-editing dialog and are flagged per accordion section, the dirty state is derived from the values so reverting an edit clears it, and a toast confirms each save. Adds a favicon upload and a Footer section holding light and dark footer logo uploads, a tagline, drag-and-drop social links that work out their own icon from the URL, and up to three drag-and-drop footer link columns whose links can be reordered and moved between columns. Empty links, empty columns and blank social links are flagged on the field, the section and the Save button with a message naming what is wrong, and block saving; the same rules are enforced server-side. The preview sits in a browser frame, its regions can be clicked to jump to the matching field in the panel, and it renders a real footer — logo, tagline, social icons, footer link columns and the Curvenote brand bar — mirroring the theme's `JournalFooter`, and info tooltips describe how each field is used. The legacy classic design page and its route are removed. In `scms-core`, `FileDropzone` gains `inline` and `label` props for short dropzones, and `SimpleTooltipWithIcon` renders again (it was missing a return).

- Updated dependencies [[`e0184b9`](https://github.com/curvenote/curvenote/commit/e0184b9bafd53feadea8f5ed4db98fa87adcb6c6), [`93e3133`](https://github.com/curvenote/curvenote/commit/93e3133b9102a5e4a831f24b1bbcf2808930402a), [`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57)]:
  - @curvenote/scms-core@0.26.0
  - @curvenote/scms-server@0.26.0
  - @curvenote/common@0.8.0
  - @curvenote/check-definitions@0.17.3
  - @curvenote/scms-db@0.26.0

## 0.25.0

### Patch Changes

- [#1063](https://github.com/curvenote/curvenote/pull/1063) [`320c3fb`](https://github.com/curvenote/curvenote/commit/320c3fbc2d16b651bca684cb363f0b642cd29649) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Refresh the site-admin submission details page with a summary card and dialog-based editors for collection, kind, and slugs

- [#1067](https://github.com/curvenote/curvenote/pull/1067) [`b26572c`](https://github.com/curvenote/curvenote/commit/b26572c059c817872da8363e8edf266ff4be29d8) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Default site landing redirect now sends users to the submissions listing instead of the inbox placeholder.

- [#1072](https://github.com/curvenote/curvenote/pull/1072) [`e48a7d8`](https://github.com/curvenote/curvenote/commit/e48a7d870f62dbc572e1471b9f41b97b9ee25749) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a MEDIA section on the site-admin submission details page that shows the active work version thumbnail (or a No Thumbnail placeholder), resolving presence via CDN config in the page loader for correct SSR.

- Updated dependencies [[`959bcf4`](https://github.com/curvenote/curvenote/commit/959bcf4de568bb924974cd11949f08601105217a), [`7ceaaf4`](https://github.com/curvenote/curvenote/commit/7ceaaf4d7dea7fcfa168977d179ad085ea7952e4), [`320c3fb`](https://github.com/curvenote/curvenote/commit/320c3fbc2d16b651bca684cb363f0b642cd29649), [`e48a7d8`](https://github.com/curvenote/curvenote/commit/e48a7d870f62dbc572e1471b9f41b97b9ee25749)]:
  - @curvenote/scms-core@0.25.0
  - @curvenote/scms-server@0.25.0
  - @curvenote/scms-db@0.25.0

## 0.24.3

### Patch Changes

- Updated dependencies [[`ad989fe`](https://github.com/curvenote/curvenote/commit/ad989fe262369cfb19425b8d8191500d38718aec), [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79), [`ad989fe`](https://github.com/curvenote/curvenote/commit/ad989fe262369cfb19425b8d8191500d38718aec), [`1d7f83a`](https://github.com/curvenote/curvenote/commit/1d7f83a0f190228d9be7bc9b768b982352bc5e78), [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79), [`966468b`](https://github.com/curvenote/curvenote/commit/966468b6a5dfae0b5054409bdc6697c54dc257bf)]:
  - @curvenote/scms-core@0.24.3
  - @curvenote/scms-server@0.24.3
  - @curvenote/check-definitions@0.17.2
  - @curvenote/scms-db@0.24.3

## 0.24.2

### Patch Changes

- Updated dependencies [[`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181)]:
  - @curvenote/scms-core@0.24.2
  - @curvenote/scms-server@0.24.2
  - @curvenote/scms-db@0.24.2
  - @curvenote/check-definitions@0.17.1

## 0.24.1

### Patch Changes

- Updated dependencies [[`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022), [`84849b3`](https://github.com/curvenote/curvenote/commit/84849b3a9aef742acb7e5e297362e871a669c9a7)]:
  - @curvenote/common@0.7.0
  - @curvenote/scms-server@0.24.1
  - @curvenote/scms-core@0.24.1
  - @curvenote/check-definitions@0.17.0
  - @curvenote/scms-db@0.24.1

## 0.24.0

### Patch Changes

- [#985](https://github.com/curvenote/curvenote/pull/985) [`7c6db18`](https://github.com/curvenote/curvenote/commit/7c6db185b58ac0df272116169eb78b645e822136) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add Slack (and Segment) notifications when site admins create or delete a site service account, and when they create or delete tokens for that account. Shared event types live in scms-server; site-specific message/metadata helpers live in the sites extension.

- [#1012](https://github.com/curvenote/curvenote/pull/1012) [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Exclude DRAFT submission versions from the submission version timeline hover card API so My Works and site submission listings no longer show draft entries in the site submission popover.

- [#1027](https://github.com/curvenote/curvenote/pull/1027) [`32875f9`](https://github.com/curvenote/curvenote/commit/32875f964b4e3ce32c4a843ac062717777c2c67e) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add separate SYSTEM_SERVICE system role

- Updated dependencies [[`4a74c9e`](https://github.com/curvenote/curvenote/commit/4a74c9e3d116940fe5b277ca9c0c00c3985556d3), [`c5799cd`](https://github.com/curvenote/curvenote/commit/c5799cda9792c53edc7fed1945f6d833d186b3d1), [`dbd46ba`](https://github.com/curvenote/curvenote/commit/dbd46bad59784b91ce706f74bd6d16be9b26dda5), [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99), [`8fc27ba`](https://github.com/curvenote/curvenote/commit/8fc27ba2bb0f5af582e6a5aa79d592d833b15f78), [`b3f163e`](https://github.com/curvenote/curvenote/commit/b3f163e48e63f1da68a028387c84c345bc99fa1b), [`9b252f7`](https://github.com/curvenote/curvenote/commit/9b252f7246b13ccd6f39dd22e0e16da475c8272e), [`dbd46ba`](https://github.com/curvenote/curvenote/commit/dbd46bad59784b91ce706f74bd6d16be9b26dda5), [`86ba389`](https://github.com/curvenote/curvenote/commit/86ba3890e1921bfaa0eb39963d6c607f0358a90c), [`7c6db18`](https://github.com/curvenote/curvenote/commit/7c6db185b58ac0df272116169eb78b645e822136), [`24ddd4c`](https://github.com/curvenote/curvenote/commit/24ddd4c32ced773475965e60086e204b08b05395), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`4d4cdf9`](https://github.com/curvenote/curvenote/commit/4d4cdf9ba432cea9f5d8f6efc32dca4b1dde68fd), [`d9bdaf3`](https://github.com/curvenote/curvenote/commit/d9bdaf35369c330ae230f32301670e569f7229f7), [`4d4cdf9`](https://github.com/curvenote/curvenote/commit/4d4cdf9ba432cea9f5d8f6efc32dca4b1dde68fd), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`fa99ddf`](https://github.com/curvenote/curvenote/commit/fa99ddf09b0ccee30ffcf64191865aace53731ad), [`29275c0`](https://github.com/curvenote/curvenote/commit/29275c06b14df346ed903143f2dd8853e1a22256), [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912), [`a8a5f25`](https://github.com/curvenote/curvenote/commit/a8a5f2572865c1416fa7ab43e816d0f9fbe6f247), [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99), [`99c891c`](https://github.com/curvenote/curvenote/commit/99c891ca8f404c800595fa0a0ccc2149a873bb46), [`60d36e0`](https://github.com/curvenote/curvenote/commit/60d36e0cc769196b785ffea41f4e453f16a0a602), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912), [`32875f9`](https://github.com/curvenote/curvenote/commit/32875f964b4e3ce32c4a843ac062717777c2c67e)]:
  - @curvenote/scms-server@0.24.0
  - @curvenote/scms-core@0.24.0
  - @curvenote/scms-db@0.24.0

## 0.23.0

### Patch Changes

- Updated dependencies [[`c815443`](https://github.com/curvenote/curvenote/commit/c815443cda6ec2f0f6e9d2547f3c257d709b56ce), [`a01a2b6`](https://github.com/curvenote/curvenote/commit/a01a2b6b6063a494cd6e017290c02f5560ee8f8f), [`9848bab`](https://github.com/curvenote/curvenote/commit/9848bab45b66aeb61599c019e25803f504cb75d2), [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240)]:
  - @curvenote/scms-core@0.23.0
  - @curvenote/scms-server@0.23.0
  - @curvenote/scms-db@0.23.0

## 0.22.2

### Patch Changes

- Updated dependencies [[`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc), [`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc)]:
  - @curvenote/scms-db@0.22.2
  - @curvenote/scms-server@0.22.2
  - @curvenote/scms-core@0.22.2

## 0.22.1

### Patch Changes

- [#971](https://github.com/curvenote/curvenote/pull/971) [`30620e8`](https://github.com/curvenote/curvenote/commit/30620e8d66a2c77d0792ca9dab3eeaebc1f226fc) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Switch to the version timeline in place of the versions table and activities listing

- [#968](https://github.com/curvenote/curvenote/pull/968) [`ea5d68d`](https://github.com/curvenote/curvenote/commit/ea5d68df2ff79898db2e0feaea6c82788cf0bacb) Thanks [@github-actions](https://github.com/apps/github-actions)! - Submission version in the timeline only show version badges based on tags

- [#970](https://github.com/curvenote/curvenote/pull/970) [`8aede38`](https://github.com/curvenote/curvenote/commit/8aede38e3193b1b1664f402cdf8c4400e76ed944) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Show submission version tags as badges on submission detail version rows.

- [#967](https://github.com/curvenote/curvenote/pull/967) [`c58eaef`](https://github.com/curvenote/curvenote/commit/c58eaefad764aa995aaf46736241e6c46dc91d74) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removing the submissions-classic route

- Updated dependencies [[`30620e8`](https://github.com/curvenote/curvenote/commit/30620e8d66a2c77d0792ca9dab3eeaebc1f226fc), [`2faf9f0`](https://github.com/curvenote/curvenote/commit/2faf9f02ef08f2e21542f7e88b1af2c4da8084a7), [`0e03393`](https://github.com/curvenote/curvenote/commit/0e03393d823fd60a244023c24f4f557e85a00b82)]:
  - @curvenote/scms-core@0.22.1
  - @curvenote/scms-db@0.22.1
  - @curvenote/scms-server@0.22.1

## 0.22.0

### Patch Changes

- [#962](https://github.com/curvenote/curvenote/pull/962) [`30c5a87`](https://github.com/curvenote/curvenote/commit/30c5a87dc709d388ade8c01ecb6a5733076b4a6e) Thanks [@rowanc1](https://github.com/rowanc1)! - Fix navigation into a kind with the same slug as its site

- Updated dependencies [[`5bf11b9`](https://github.com/curvenote/curvenote/commit/5bf11b9b65b9b623675994a73571b03fa2eeb945), [`1ca8aa0`](https://github.com/curvenote/curvenote/commit/1ca8aa083aad3aca0ac922c75dbaa994f2f4fbc9), [`e8c6279`](https://github.com/curvenote/curvenote/commit/e8c6279b4fd9e194223ffae53b807efade98798d), [`b344f8b`](https://github.com/curvenote/curvenote/commit/b344f8b6ac8c9ea88fc48906f0774a5b4b979937)]:
  - @curvenote/scms-core@0.22.0
  - @curvenote/scms-server@0.22.0
  - @curvenote/check-definitions@0.16.5
  - @curvenote/scms-db@0.22.0

## 0.21.0

### Minor Changes

- [#951](https://github.com/curvenote/curvenote/pull/951) [`0f7463a`](https://github.com/curvenote/curvenote/commit/0f7463a14ad30824def89d97259a1b4289b04baa) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add version timeline hover popovers on works and submissions listings.
  - **Works listing** — a Timeline control opens a lazy-loaded work-version timeline with created/modified dates, work version tags, and compact site chips for linked submission versions (status ring + inline tag).
  - **Submissions listing** — status badges, version tags, and published/retracted chips open the submission-version timeline (publication date, tag, status, activity line).
  - **Shared `@curvenote/scms-core` UI** — `VersionTimelineHoverCard`, row renderers, client cache/revalidate hook, and JSON URL helpers reused by both surfaces.
  - **Trimmed API payloads** — `/app/works/:workId/versions` and `/app/sites/:siteName/submissions/:submissionId/versions` return at most eight visible entries plus dashed gap markers when versions are omitted; a footer link opens the full timeline on the work details or submission detail page.
  - **Selection rules** — submission timelines prioritise published versions and the first significant (oldest published, else inaugural) version; work timelines always show the first work version and prefer versions with submission versions, then published submission versions.

### Patch Changes

- [#948](https://github.com/curvenote/curvenote/pull/948) [`83d0a94`](https://github.com/curvenote/curvenote/commit/83d0a949d5ed4fd693ba9e39af4d1b63230072ed) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Optimizing query on main published article API route

- Updated dependencies [[`71a32de`](https://github.com/curvenote/curvenote/commit/71a32de6e318642bad1e02cc616d59ef0b51e878), [`83d0a94`](https://github.com/curvenote/curvenote/commit/83d0a949d5ed4fd693ba9e39af4d1b63230072ed), [`0f7463a`](https://github.com/curvenote/curvenote/commit/0f7463a14ad30824def89d97259a1b4289b04baa)]:
  - @curvenote/scms-server@0.21.0
  - @curvenote/scms-core@0.21.0
  - @curvenote/scms-db@0.21.0

## 0.20.2

### Patch Changes

- [#943](https://github.com/curvenote/curvenote/pull/943) [`202f5b7`](https://github.com/curvenote/curvenote/commit/202f5b7a1b913e64e54e545099d2e1886032708a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sites UI improvements

- Updated dependencies [[`f3f91b8`](https://github.com/curvenote/curvenote/commit/f3f91b80cde2486071abdc21f7f2cdd288526985), [`bbdb72b`](https://github.com/curvenote/curvenote/commit/bbdb72b024095408a010b97172010ac45fecba36), [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda), [`202f5b7`](https://github.com/curvenote/curvenote/commit/202f5b7a1b913e64e54e545099d2e1886032708a), [`dc9e4cd`](https://github.com/curvenote/curvenote/commit/dc9e4cded4d91502fa9a09e676adfe7f05655a2c), [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda)]:
  - @curvenote/scms-server@0.20.2
  - @curvenote/scms-db@0.20.2
  - @curvenote/scms-core@0.20.2

## 0.20.1

### Patch Changes

- Updated dependencies [[`ca501fc`](https://github.com/curvenote/curvenote/commit/ca501fc7a5da98692d483db8a5bc98d6f50d4ea2), [`94e9078`](https://github.com/curvenote/curvenote/commit/94e90780c1bd5fdcff575f5c06bacfef4ef26a13), [`0594630`](https://github.com/curvenote/curvenote/commit/05946301f9dcf369cef12870ea79022aafb069a8), [`8cb7468`](https://github.com/curvenote/curvenote/commit/8cb74684248ba8ad05e8b15d455e475360bf5f89)]:
  - @curvenote/scms-server@0.20.1
  - @curvenote/common@0.6.1
  - @curvenote/scms-core@0.20.1
  - @curvenote/check-definitions@0.16.3
  - @curvenote/scms-db@0.20.1

## 0.20.0

### Patch Changes

- [#922](https://github.com/curvenote/curvenote/pull/922) [`3546673`](https://github.com/curvenote/curvenote/commit/3546673f19e16c07ac3f229bb5144b54ae9f5548) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Date picker improvements

- Updated dependencies [[`93b9d35`](https://github.com/curvenote/curvenote/commit/93b9d35d3f9a33b97cbaca5ed6a86baa25ee54c4), [`3546673`](https://github.com/curvenote/curvenote/commit/3546673f19e16c07ac3f229bb5144b54ae9f5548), [`260dfd7`](https://github.com/curvenote/curvenote/commit/260dfd72a767833a3c76b3b7b21b0f15b9f61568), [`d3c9203`](https://github.com/curvenote/curvenote/commit/d3c92030cfd718b60d695f7510570a121819499c)]:
  - @curvenote/common@0.6.0
  - @curvenote/scms-server@0.20.0
  - @curvenote/scms-core@0.20.0
  - @curvenote/scms-db@0.20.0
  - @curvenote/check-definitions@0.16.2

## 0.19.1

### Patch Changes

- [#915](https://github.com/curvenote/curvenote/pull/915) [`f7a1741`](https://github.com/curvenote/curvenote/commit/f7a1741c0a6061fae719c6b6dc5808ebf7bbff1f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Site service account beta

- [#914](https://github.com/curvenote/curvenote/pull/914) [`b83e516`](https://github.com/curvenote/curvenote/commit/b83e516d5a41f81ddb5ee68d9b03503c48b64c23) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Search, filter and sort on the submissions listing

- [#916](https://github.com/curvenote/curvenote/pull/916) [`b92ffac`](https://github.com/curvenote/curvenote/commit/b92ffac686c8ed0fe4eb79101fbae4259e843d94) Thanks [@fwkoch](https://github.com/fwkoch)! - Fix kind creation in dashboard

- [#910](https://github.com/curvenote/curvenote/pull/910) [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improvements to HMR/DX

- [#910](https://github.com/curvenote/curvenote/pull/910) [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rework of submissions listing for better performance over large listings

- Updated dependencies [[`f7a1741`](https://github.com/curvenote/curvenote/commit/f7a1741c0a6061fae719c6b6dc5808ebf7bbff1f), [`b83e516`](https://github.com/curvenote/curvenote/commit/b83e516d5a41f81ddb5ee68d9b03503c48b64c23), [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df), [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df)]:
  - @curvenote/scms-server@0.19.1
  - @curvenote/scms-core@0.19.1
  - @curvenote/scms-db@0.19.1

## 0.19.0

### Minor Changes

- [#904](https://github.com/curvenote/curvenote/pull/904) [`64a3746`](https://github.com/curvenote/curvenote/commit/64a37464b4883123090e4310c5d6e2a6c69c36b8) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Significant overhaul of the sites UI, and data access patterns. Remove the sites inbox and added a placeholder pending new UI/UX.

### Patch Changes

- [#902](https://github.com/curvenote/curvenote/pull/902) [`e3070f2`](https://github.com/curvenote/curvenote/commit/e3070f2cf1a661a23481ab3183e4e8415eda065e) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Minimise db returns bu explicit minimal selects

- Updated dependencies [[`64a3746`](https://github.com/curvenote/curvenote/commit/64a37464b4883123090e4310c5d6e2a6c69c36b8), [`b21ff7d`](https://github.com/curvenote/curvenote/commit/b21ff7d0970dd4b5e5fba64278a014ebdeb39b8f), [`03834a3`](https://github.com/curvenote/curvenote/commit/03834a326320818fdc071bc0d4ef1e853038f441), [`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3), [`3439f63`](https://github.com/curvenote/curvenote/commit/3439f63cb5ae73ee8ac7b7f7c5d8c03783cd34af), [`d9cf56a`](https://github.com/curvenote/curvenote/commit/d9cf56a8c9a40c0d70b56c46e67cde8c91e55714), [`e3070f2`](https://github.com/curvenote/curvenote/commit/e3070f2cf1a661a23481ab3183e4e8415eda065e)]:
  - @curvenote/scms-server@0.19.0
  - @curvenote/scms-core@0.19.0
  - @curvenote/common@0.5.1
  - @curvenote/check-definitions@0.16.1
  - @curvenote/scms-db@0.19.0

## 0.18.0

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Works register CLI path and related API routes/loaders; submission listing and version flows; site advanced settings for service accounts and personal access tokens.

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`3e4de74`](https://github.com/curvenote/curvenote/commit/3e4de74556aaacbec9908bc05eb27d6323261e9f), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/check-definitions@0.16.0
  - @curvenote/common@0.5.0
  - @curvenote/scms-core@0.18.0
  - @curvenote/scms-server@0.18.0
  - @curvenote/scms-db@0.18.0

## 0.17.1

### Patch Changes

- Updated dependencies [[`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0)]:
  - @curvenote/scms-core@0.17.1
  - @curvenote/scms-server@0.17.1
  - @curvenote/check-definitions@0.15.2
  - @curvenote/common@0.4.3
  - @curvenote/scms-db@0.17.1

## 0.17.0

### Minor Changes

- [#878](https://github.com/curvenote/curvenote/pull/878) [`8e59ea2`](https://github.com/curvenote/curvenote/commit/8e59ea2a96d2512619a5628aacb62fb7a05fd7fd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removed redundant REVIEWER and AUTHOR site roles

- [#878](https://github.com/curvenote/curvenote/pull/878) [`8e59ea2`](https://github.com/curvenote/curvenote/commit/8e59ea2a96d2512619a5628aacb62fb7a05fd7fd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding MEMBER site role and moving SUBMITTER to a more restricted scope set only allowing new submissions and submission updates

- [#875](https://github.com/curvenote/curvenote/pull/875) [`47bd2a2`](https://github.com/curvenote/curvenote/commit/47bd2a24fb02cd16264263f97aeb34f32586df89) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removal of EDITOR role

### Patch Changes

- [#877](https://github.com/curvenote/curvenote/pull/877) [`a385414`](https://github.com/curvenote/curvenote/commit/a385414be7c8985c5b393cf5d509bbcf73f1097e) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix misleading text in collections UI

- Updated dependencies [[`8e59ea2`](https://github.com/curvenote/curvenote/commit/8e59ea2a96d2512619a5628aacb62fb7a05fd7fd), [`8e59ea2`](https://github.com/curvenote/curvenote/commit/8e59ea2a96d2512619a5628aacb62fb7a05fd7fd), [`47bd2a2`](https://github.com/curvenote/curvenote/commit/47bd2a24fb02cd16264263f97aeb34f32586df89)]:
  - @curvenote/scms-server@0.17.0
  - @curvenote/scms-core@0.17.0
  - @curvenote/scms-db@0.17.0

## 0.16.3

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.15.1
  - @curvenote/scms-core@0.16.3
  - @curvenote/scms-server@0.16.3
  - @curvenote/scms-db@0.16.3

## 0.16.2

### Patch Changes

- [#872](https://github.com/curvenote/curvenote/pull/872) [`05f08a7`](https://github.com/curvenote/curvenote/commit/05f08a7606a53b2ee10e48b131177f0015c4f5c6) Thanks [@github-actions](https://github.com/apps/github-actions)! - Added featured sites section

- Updated dependencies [[`d3978f1`](https://github.com/curvenote/curvenote/commit/d3978f16d4b0a839fa3476eec2b90ff2543b01f9)]:
  - @curvenote/scms-server@0.16.2
  - @curvenote/scms-core@0.16.2
  - @curvenote/check-definitions@0.1.3
  - @curvenote/scms-db@0.16.2

## 0.16.1

### Patch Changes

- Updated dependencies [[`cb2bd34`](https://github.com/curvenote/curvenote/commit/cb2bd348a95271abc22fc381277b6b4c3cb0e331)]:
  - @curvenote/scms-core@0.16.1
  - @curvenote/scms-server@0.16.1
  - @curvenote/scms-db@0.16.1

## 0.16.0

### Minor Changes

- [#849](https://github.com/curvenote/curvenote/pull/849) [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding the `checks-relay` service and it's supporting packages

- [#859](https://github.com/curvenote/curvenote/pull/859) [`087bb79`](https://github.com/curvenote/curvenote/commit/087bb79435b44d4d166cd8f9904d98845e564adf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Moving system roles to the database and enabling system admins to update these dynamically. This is a step towards integrating roless into a single consistent RBAC patterns, although further change will be required this step enables manual maigrations and role level feature flag implementation accross all user accounts

### Patch Changes

- [#842](https://github.com/curvenote/curvenote/pull/842) [`1828a5a`](https://github.com/curvenote/curvenote/commit/1828a5a9c59cc081062105a8ef5836a75e9e4b63) Thanks [@github-actions](https://github.com/apps/github-actions)! - Titles for videos are optional

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding finer grains scopes to scms app

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Allow extensions to expose defined scopes over ServerExtension interface

- Updated dependencies [[`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`a11ab4f`](https://github.com/curvenote/curvenote/commit/a11ab4f3c17518899903d86afa1536b005843d43), [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`fa79c02`](https://github.com/curvenote/curvenote/commit/fa79c02ccaf041ab9703638ae6a85e1ec878dfd7), [`6f63f5e`](https://github.com/curvenote/curvenote/commit/6f63f5ec90252a871aa850d1393526692af20c9a), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236), [`bee3418`](https://github.com/curvenote/curvenote/commit/bee3418d23a820b9d2343fd43332cf19fc71c245), [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a), [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`a3123a4`](https://github.com/curvenote/curvenote/commit/a3123a4efd088d78c28a5a10bbd1f6fb35aca76d), [`8beebc6`](https://github.com/curvenote/curvenote/commit/8beebc6f48492661fa8585cf3f1f1a9f3d5c81ec), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236), [`087bb79`](https://github.com/curvenote/curvenote/commit/087bb79435b44d4d166cd8f9904d98845e564adf), [`1828a5a`](https://github.com/curvenote/curvenote/commit/1828a5a9c59cc081062105a8ef5836a75e9e4b63), [`8d52b54`](https://github.com/curvenote/curvenote/commit/8d52b5486dda7e70cbe65d6e4d68e9186d10907f), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236)]:
  - @curvenote/scms-core@0.16.0
  - @curvenote/scms-server@0.16.0
  - @curvenote/scms-db@0.16.0

## 0.15.6

### Patch Changes

- Updated dependencies [[`26a0cf2`](https://github.com/curvenote/curvenote/commit/26a0cf21061b72c8544efcad4add5d8c4f95a309), [`f9911d7`](https://github.com/curvenote/curvenote/commit/f9911d7a6fac6669d76e46850f2529d4e3280cbe)]:
  - @curvenote/scms-server@0.15.6
  - @curvenote/scms-core@0.15.6
  - @curvenote/scms-db@0.15.6

## 0.15.5

### Patch Changes

- Updated dependencies [[`3f9d0ae`](https://github.com/curvenote/curvenote/commit/3f9d0aebde855ab9df12e020f12f01b16a52928d), [`010d781`](https://github.com/curvenote/curvenote/commit/010d7818a46e7265b47ca1959154901ccc79549c), [`a350156`](https://github.com/curvenote/curvenote/commit/a35015615fa37b752938ea93e02a066584740414), [`3025543`](https://github.com/curvenote/curvenote/commit/302554357f2233caad98fd9d28dfe7cad82397e1)]:
  - @curvenote/scms-server@0.15.5
  - @curvenote/scms-core@0.15.5
  - @curvenote/scms-db@0.15.5

## 0.15.4

### Patch Changes

- Updated dependencies [[`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34), [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34), [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34), [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34)]:
  - @curvenote/scms-server@0.15.4
  - @curvenote/scms-core@0.15.4
  - @curvenote/scms-db@0.15.4

## 0.15.3

### Patch Changes

- Updated dependencies [[`2c4308c`](https://github.com/curvenote/curvenote/commit/2c4308c5e40da28044f7528728a09804b4cff166), [`6d5955f`](https://github.com/curvenote/curvenote/commit/6d5955f55f20b306703d0a387ae930c9a3c19a69)]:
  - @curvenote/scms-server@0.15.3
  - @curvenote/scms-core@0.15.3
  - @curvenote/scms-db@0.15.3

## 0.15.2

### Patch Changes

- [#815](https://github.com/curvenote/curvenote/pull/815) [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1) Thanks [@fwkoch](https://github.com/fwkoch)! - Improve account linking toasts

- [#815](https://github.com/curvenote/curvenote/pull/815) [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1) Thanks [@fwkoch](https://github.com/fwkoch)! - Invalidate oauth2 cookies

- Updated dependencies [[`0549478`](https://github.com/curvenote/curvenote/commit/0549478873a8ba42f31fda6a013b63c0c156169d), [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1), [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1), [`f1b4256`](https://github.com/curvenote/curvenote/commit/f1b425684e1f7c8d59c8a584dffe0be562447e6d)]:
  - @curvenote/scms-core@0.15.2
  - @curvenote/scms-server@0.15.2
  - @curvenote/scms-db@0.15.2

## 0.15.1

### Patch Changes

- Updated dependencies [[`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297), [`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297)]:
  - @curvenote/scms-server@0.15.1
  - @curvenote/scms-core@0.15.1
  - @curvenote/scms-db@0.15.1

## 0.15.0

### Minor Changes

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sugnififcant updgrade to support extension checks interfaces and new SCMS Work degigns

### Patch Changes

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Activity feeds for Export to PDF and Start CHECKS; centralized activity type labels
  - **scms-db**: New activity types `EXPORT_TO_PDF_STARTED` and `CHECK_STARTED` (Prisma schema + migration).
  - **scms-server**: `createWorkActivity()` for work-scoped timeline activities.
  - **scms-core**: `ACTIVITY_TYPE_LABELS`, `getActivityTypeLabel()`, and `formatCheckKind()` for shared activity labels; used by sites and platform.
  - **scms-sites-ext**: Activity feed uses `getActivityTypeLabel` from scms-core (removed local `ACTIVITY_TYPES`).
  - **scms**: Work details timeline logs Export to PDF and Check started activities; timeline uses `getActivityTypeLabel` from scms-core.

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extensions page and admin config: full-width cards, getSafeAdminConfig (ServerExtension), getExtensionAdminCard (ClientExtension), platform sanitizer and obfuscateSecret to avoid exposing secrets. Sites extension implements admin card and safe config.

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extensions page: reduced card padding, two-column grid for default and custom cards, admin cards render full content including title (extensionName/ExtensionIcon props), ExtensionCardBodyFallback extracted to own file.

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - Add signin/signup from submission forms

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - New form UI

- Updated dependencies [[`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72)]:
  - @curvenote/scms-db@0.15.0
  - @curvenote/scms-server@0.15.0
  - @curvenote/scms-core@0.15.0
  - @curvenote/common@0.4.0

## 0.14.4

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-core@0.14.4
  - @curvenote/scms-server@0.14.4
  - @curvenote/scms-db@0.14.4

## 0.14.3

### Patch Changes

- [`34afcc7`](https://github.com/curvenote/curvenote/commit/34afcc7dd6b165f50b0e956b75230dfc1c03e998) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Force package bump because of CI release failure on 0.14.2

- Updated dependencies [[`34afcc7`](https://github.com/curvenote/curvenote/commit/34afcc7dd6b165f50b0e956b75230dfc1c03e998)]:
  - @curvenote/scms-core@0.14.3
  - @curvenote/scms-db@0.14.3
  - @curvenote/scms-server@0.14.3

## 0.14.2

### Patch Changes

- [#783](https://github.com/curvenote/curvenote/pull/783) [`cced401`](https://github.com/curvenote/curvenote/commit/cced40124322a6c92de1783824cb213e8251c809) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix misleading error message

- [#787](https://github.com/curvenote/curvenote/pull/787) [`534825a`](https://github.com/curvenote/curvenote/commit/534825aef6a58ea34d012cc318fcb84057afb649) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove site link from SiteCard, add primary domain to site branding area in secondary nav

- Updated dependencies [[`ac62dd3`](https://github.com/curvenote/curvenote/commit/ac62dd3ea84be2609acef0519ea2ba8080a2533c)]:
  - @curvenote/scms-core@0.14.2
  - @curvenote/scms-server@0.14.2
  - @curvenote/scms-db@0.14.2

## 0.14.1

### Patch Changes

- [#778](https://github.com/curvenote/curvenote/pull/778) [`89be77d`](https://github.com/curvenote/curvenote/commit/89be77de9d7a3fd47618d24393cd23ff98423aa1) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Simplified the magic link functionality

- [#762](https://github.com/curvenote/curvenote/pull/762) [`d03740b`](https://github.com/curvenote/curvenote/commit/d03740b7eafaa0d457d71c2ab2c019ff27624090) Thanks [@fwkoch](https://github.com/fwkoch)! - 📋 Basic forms for submissions to sites, site admin facing so far.

- Updated dependencies [[`14db863`](https://github.com/curvenote/curvenote/commit/14db86352774df714a757b79be6b14491aaf4f5a), [`89be77d`](https://github.com/curvenote/curvenote/commit/89be77de9d7a3fd47618d24393cd23ff98423aa1), [`d03740b`](https://github.com/curvenote/curvenote/commit/d03740b7eafaa0d457d71c2ab2c019ff27624090), [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4), [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4), [`5e288f6`](https://github.com/curvenote/curvenote/commit/5e288f60e542aaf07b6823380199503f14e0e025)]:
  - @curvenote/scms-core@0.14.1
  - @curvenote/scms-server@0.14.1
  - @curvenote/scms-db@0.14.1

## 0.14.0

### Minor Changes

- [#769](https://github.com/curvenote/curvenote/pull/769) [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upgrade to Prisma ORM v7

### Patch Changes

- Updated dependencies [[`198d139`](https://github.com/curvenote/curvenote/commit/198d1393790a2a259d4c27036611f1117a2bdc94), [`97e5053`](https://github.com/curvenote/curvenote/commit/97e505314971983fe3a4d8c2c5844c7f29bfbed3), [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0), [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0)]:
  - @curvenote/scms-core@0.14.0
  - @curvenote/scms-server@0.14.0
  - @curvenote/scms-db@0.14.0

## 0.0.2

### Patch Changes

- Updated dependencies [[`b423ca5`](https://github.com/curvenote/curvenote/commit/b423ca58429a279ce2589038d9fb5ae314893461), [`84fbc25`](https://github.com/curvenote/curvenote/commit/84fbc25be6b3b4aab07edb40ebf7a7dfa186c3ba), [`33f29c6`](https://github.com/curvenote/curvenote/commit/33f29c6841b1943a8780dde2de1306973db9b79a)]:
  - @curvenote/scms-core@0.13.2
  - @curvenote/scms-server@0.13.2
