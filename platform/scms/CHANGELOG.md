# @curvenote/scms

## 0.39.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - My Account can use the picture of a linked Google, GitHub or Bluesky account as the profile photo. The image editor offers photos from other sources and can be opened from outside. A source's `load` receives an abort signal, `words.sources` words the heading above them, and `PHOTO` (the default photo words) is exported.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A deployment can name a theme with `app.branding.theme`, where the build includes one. Unset, the SCMS keeps its own look. The SCMS's fonts now come from the theme's `--cn-font-sans` and `--cn-font-heading`, with Roboto when no theme sets them.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System → Database, a new read-only page for system administrators: whether this server's connection to the database is encrypted and verified, the certificate the database presented, and the CA, `sslmode` and `uselibpqcompat` the app is configured with. `@curvenote/scms-db` exports `checkDatabaseTls`, which reads the TLS state of a connection from the pool the app already uses. The page asks for the new `system:database:read` scope, which ADMIN holds by default; the migration `20261211120000_database_scope` grants it on existing databases, so a deploy must apply migrations for an administrator to keep seeing the System menu item.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `/login` now has designs: the SCMS works out the sign-in state and a design draws the page and lays out its own buttons. The new Core design, the plain sign-in for Curvenote's open core (Curvenote logo, "Welcome to Curvenote", a "Continue with …" button per provider, email behind its own button, Curvenote's terms, black and white in light and dark), is the default; `classic` keeps the previous page: a deployment that should keep its own logo, title and splash on `/login` sets `app.branding.signIn.design: classic` when it upgrades. Extensions can supply more designs through `getSignInDesigns` (a design receives the `SignInState` and draws providers with `ProviderLoginUI`), picked with `app.branding.signIn.design`. With no `app.signin.mode`, every provider that allows sign-in now shows, and a sign-in error shows above the form as well as in a toast. Each provider's `LoginUI` takes a `button`, and the email and password forms take `fields`, so a design can draw its own buttons while the LoginUI keeps the sign-in logic. The email `LoginUI` also takes `codeDialog`, so a design can put its own logo and colors on the code dialog. A blank `app.branding.signIn.termsUrl` or `privacyUrl` is ignored, so Curvenote's legal page shows instead. Each sign-in provider's module now carries its label and mark, and scms-core exports `SIGN_IN_PROVIDERS` (every provider, in the order a design lists them), `providerLabel`, `ProviderMark` and an `ExternalLink` (a new tab, underlined unless the caller's class says otherwise), which the Core design draws from and other designs can.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's frame and side menus are built from the design library: the double sidebar (the main menu and the section's menu, each collapsing to a rail of icons and remembered in a cookie), its menu items, and the library's breadcrumbs in the page's bar. On a phone the menus open from a bar at the top. The SCMS no longer uses `@curvenote/app-shell`. `SecondaryNav` and the menu headers (`WorkHeader`, `SiteHeader`) now draw inside the app's `AppFrame`, as every `/app` route already does. `@curvenote/design` exports `breadcrumb`, `collapsible`, `sidebar`, `double-sidebar` and `sidebar-cookie` on their own paths, the double sidebar's panels stick to the top in a page that scrolls the window, the phone menu closes when a router link is chosen, and `DoubleSidebarMain` takes `keyboardShortcut`.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Update the Anthropic SDK to v1 and stop sending removed sampling parameters in Messages API requests.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `GET /v1/sites/:siteName` no longer returns a private site's details and landing content to anyone. A caller without `site:read` on the site or its site token gets 404, and the private answer is never cached by the CDN. Public sites answer as before. `withSecureSiteContext` takes `{ privateNotFound: true }` for this.

- Thanks [@jarnett93](https://github.com/jarnett93)! - The SCMS draws its frame from the design library's tokens: the side menus are the sidebar color (off-white beside a white page in light mode, a darker ink than the page in dark), the active menu item is the sidebar's accent, and the page and its bars are the background. Page titles are the library's heading 2 and descriptions its paragraph, from the library's type scale, which the SCMS's theme now names. `@curvenote/design` exports `./separator`.

- Thanks [@jarnett93](https://github.com/jarnett93)! - A site's Users & Access page has the new design: people in a table with search, a role filter, roles changed in place, people added several at a time, and changes undone from a notice. Member shows as Site Editor, and a site keeps at least one Admin. The service account has its own tab, built like API tokens: tokens expire by default, and each `site.serviceAccount.*` scope is enforced by its own action. The token table and dialogs are shared from `@curvenote/scms-core` (`userTokens`).

- Thanks [@jarnett93](https://github.com/jarnett93)! - Email confirmation design pass: a wrong code says "Check it and try again" instead of offering a resend that isn't available yet; the Linked Accounts code dialog can send a new code, with the same countdown as the others; the Curvenote Editor sign-in is called "Email and password", not "Firebase Email"; Linked Accounts' row menus name the address for screen readers; and My Account's menu says why the primary address can't be removed. Linked Accounts' code dialog takes its resend countdown from the server, and a code dialog or the email sign-in page sent with its boxes empty asks for the code instead of showing a validation error, without using up a try.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Work detail routes no longer crash with a 500 (Postgres 22021) when a path param isn't a well-formed id or slug: `withSecureWorkContext` and `withAppWorkContext` reject a malformed `workId` with 404 before hitting the database, and the upload and site submission/resume routes do the same for their id and site-name params. The shared error boundary no longer shows an error's message or stack trace outside development.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS screens use the `ui` cards, badges, text fields and hover card instead of the deprecated `primitives` ones. Save results on Site settings, kinds, forms, collections and file uploads show as toasts instead of a banner inside the card.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's buttons are the design library's Button. `ui.Button` and `ui.buttonVariants` come from `@curvenote/design/button`. A busy button is a disabled `ui.Button` with `<Spinner data-icon="inline-start" />` (from `@curvenote/design/spinner`) inside. The `action` variant becomes `outline`, the round 40px `icon` size becomes `icon-lg` with `rounded-full`, and the `tiny` size becomes `xs`. `ui.StatefulButton`, the `action` variant and the `tiny` size still work but are deprecated: they will be removed in a later release.

  System > Design has a Library tab that shows the design library's Button in every variant, size and state.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS loads the design library's `components.css`, scans the library's components for their classes, and depends on `@curvenote/design` from `scms-core`, ready to show library components one at a time.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS dialogs are the design library's: 384px wide by default, the footer on a gray band, and a long one scrolls inside so it fits the window. Tall dialogs that scrolled a lot become sheets: `ui.SimpleDialog` takes `layout="sheet"`. Wide ones stay dialogs: `variant="wide"` is the library's widest dialog, 512px. Register DOI opens beside the page, from the new `ui.Sheet` (`SheetBody` scrolls, `SheetActions` is a dialog-style footer). Short wide ones (resume drafts, manage slugs) stay centered dialogs, 512px wide. `@curvenote/design` exports `./dialog` and `./sheet`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's badges, inputs, selects, checkboxes, radios, switches, textareas, labels and date picker come from `@curvenote/design`, which exports each of them on its own path (`@curvenote/design/badge`). Badges take the library's names (`warning` is `orange`, `success` is `green`, `neutral` is `secondary`, `primary` is `blue`, `outline-muted` is `outline`, `mono-light` is `ghost`, `mono-dark` is `default`) and its one size. The old names, `ui.BadgeSize` and the badge `size` prop still work but are deprecated: they will be removed in a later release. `ui.TextField` keeps its name and is built from the library's Field parts. The calendar moves to react-day-picker 9: `ui.pastDateCalendarBounds` returns `startMonth` and `endMonth`, and the caption layout is `dropdown`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's menus, tooltips, popovers, hover cards, toasts, alerts, cards, tabs, accordion, pagination, avatars and toggles come from `@curvenote/design`. Screens keep their `ui.*` names. Tooltips and hover cards keep their 800 ms delay, toasts stay in the bottom-right corner, and `SimpleAlert` and the toast helpers keep their API, built from the library's `Alert` and typed toasts. `TooltipArrow`, `HoverCardArrow` and the accordion trigger's `showChevron` and `chevronSize` are gone, and `PopoverArrow` draws nothing: the library's tooltip draws its own arrow, and its popovers and hover cards have none. `CardTitle` is still a level-3 heading, and `ToggleGroup` items stay joined (`spacing` 0).

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `POST /v1/login` no longer gives a session token to a disabled or pending account, or one waiting for approval, and answers a missing account with 401 instead of 404. API routes, the ETL routes, the job routes, upload commits, CDN signing and job tokens now refuse accounts waiting for approval too, as they already refused disabled and pending ones.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `safeCheckServiceRunDataUpdate` can write a run's status columns in the same update as its data. A check service can name `scopes`: the upload page, the work's checks page and timeline, My Works and a site's submission page offer it and show its runs only to users who hold them, even when its extension's checks are switched off, and the checks route and upload confirm won't dispatch it for anyone else.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - On a submission form's Checks step, the integrity checks group is now titled "Additional Checks" and says check results aren't sent to the site with the submission, with an info icon. The Summary no longer shows that group, and `ChecksDigest` no longer takes an `integrity` prop. `ChecksGroup` takes an optional description.

- Thanks [@fwkoch](https://github.com/fwkoch)! - The SCMS config no longer requires `api.analyticsSecret`, which no code reads. A config that still sets it keeps validating.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System › Database tells the browser nothing that identifies the database. The loader returns an explicit shape, built field by field: the server certificate's subject becomes which kind of Supabase host it named (shared pooler, dedicated pooler, or not a Supabase host) rather than the name itself, `sslmode` and `uselibpqcompat` reach the page only as values pg knows or as `unrecognized`, and no warning repeats a raw value, so a password with an unencoded `?` in it cannot ride along in the query string. A verification failure is reported as its code alone (`checkDatabaseTls` in `@curvenote/scms-db`), never as a message naming the host. The page's responses are `Cache-Control: private, no-store`, and the TLS check is cached for ten seconds per pool in each server instance, with concurrent loads sharing one check, so reloading the page cannot hold several of the app's pool connections at once.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - System > Design no longer has a Library tab.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS listings take their search bar, filters and pagination from the design library: one Filter button at the end of the search opens every filter, the search is the library's input group, and pagination reads "Showing 1 to 20 of 54". scms-core adds `ListingFilter` and `ListingSortableHead` for the areas' tables, and imports the library directly instead of through new `ui` re-exports.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The works screens (dashboard, My Works, drafts, a work's files, users and submission pages) and the upload, document preview and new-work wizard parts draw with the design library's tokens and components instead of Tailwind grays and blues. The Files table is the library's table, the work's role picker is the library's select, and the "Submitted to" bar shows each status as the library's status badge.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Platform admin screens (Users, Onboarding, Workflows, Extensions, Messages, Analytics events) take their colors from the design library's tokens, and Workflows draws its states and flags as library badges.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - System admin screens take their colors, tables and controls from the design library. Tables are the library's table, native selects are its `NativeSelect` (now exported as `@curvenote/design/native-select`), status pills are library badges, and warnings in dialogs are alerts.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Account and sign-in screens take their colors from the design tokens: My Account, Linked Accounts, API tokens, login, signup, link accounts, awaiting approval, new account, unsubscribe, the 404 and 500 pages and the error boundary. The three email code dialogs share one layout, every code message says "6-digit", a wrong code's error is hidden while the next code is checked, and "Email confirmed" stays until Continue or Done instead of closing after 1.8 seconds.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Updates Vite to releases patched against the dev-server remote code execution vulnerability CVE-2026-140097.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's last screens that named Tailwind's grays and blues (the build page, status bar, page ground, video player, check reports…) draw from the theme's tokens, and Curvenote's theme no longer remaps Tailwind's gray, stone, slate and blue. Unclassed borders take the theme's `--border`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Core imports Accordion, Avatar, Calendar, Checkbox, Empty, Input, Label, Popover, RadioGroup, Spinner, Switch, Tabs, Textarea and Toggle from `@curvenote/design/<name>` instead of scms-core's `ui`. scms-core's `ui` no longer exports Avatar, Calendar, Empty, RadioGroup, Spinner or Toggle: import them from `@curvenote/design`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Harden pdf.js document loading against legacy JavaScript evaluation and update pdf.js to 6.5.438.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upgrade DOMPurify to 3.5.1 through a workspace override, fixing its SAFE_FOR_TEMPLATES reparse vulnerabilities for the Mermaid, PostHog and Sanity dependency chains.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Updates React Router and its companion packages to 7.18.7 across the workspace, fixing the open redirect, CSRF bypass, XSS, and prototype pollution vulnerabilities.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The Compute page's upsell now uses the design-system empty state and new add-on copy, with Contact sales opening a prefilled request. Compute Hubs' empty registry uses the same empty state.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 🧭 The steps of a submission draft now sit in the page next to the form (above it on narrow screens) instead of in the side menu, which keeps the site header and the back link. The draft page keeps the work's own menu, with the site selected, instead of a nested "Submission" menu.

  🐛 Clicking a finished step in the draft now saves the step you are on first, as leaving the page already did, so its unsaved answers are no longer dropped.

  ✨ A submission draft remembers the furthest step its author reached (`furthestStepIndex`, `FormSteps` takes `furthestStep`), so going back keeps the later steps done and clickable.

  🏷️ The header above a submission draft's steps shows the work version being submitted (for example "Version 2") instead of a second "Draft" badge; the work menu still marks the site as a draft.

  🧭 The steps list now sits beside the form from a content width of 768px (about a 1440px window with both menus open) instead of 1024px, and the draft's footer keeps Back, Save and close and Next together on one line, below the note when the row is too narrow.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - `/v1/config` applies the same inactive-account policy as the secured API context: disabled, pending and awaiting-approval accounts receive 401.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - A credential belonging to a disabled, pending or awaiting-approval account no longer elevates on the user-identity paths the insecure contexts leave open: unpublished and embargoed work thumbnails, and the submission preview and private-site details on `/build/:jobId`. Those callers now read as anonymous.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Legacy site, work and submission route contexts now apply the same inactive-account policy as the secured API context: disabled, pending and awaiting-approval accounts receive 401 before resource lookup, authorization or mutations. Anonymous public reads remain available, while public reads made with inactive credentials are refused.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Keeps an account marked ready for approval on `/awaiting-approval` even when a hand-edited row is no longer pending, preventing a redirect loop with `/app`.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Bounds API and form validation error serialization (`MAX_VALIDATION_ERROR_ISSUES`, `MAX_VALIDATION_ERROR_MESSAGE_LENGTH`) so invalid array bodies cannot amplify a small request into a very large 400 response. Upload stage and commit file metadata also bound `path` and `content_type` lengths through shared `@curvenote/common` constants.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - `POST /v1/uploads/commit` caps its `files` array at `MAX_UPLOAD_COMMIT_FILES` (4096, exported from `@curvenote/common`): each entry costs a staged-object HEAD check and a copy into the CDN, so an uncapped array was an unbounded storage fan-out per request. `POST /v1/uploads/stage` gets the same bound (`MAX_UPLOAD_STAGE_FILES`, 4096): each entry costs a HEAD check and a presigned URL per miss. Over the cap either request is a 400 before any storage call. The CLI and the task converter commit a larger deploy in chunks (`chunkUploadCommitFiles`) and stage it in chunks too (`chunkUploadStageFiles`): `POST /v1/uploads/stage` takes an optional `cdnKey`, and the clients send back the key the first chunk minted, so the whole deploy still commits under one key.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Branded emails load their images from the deployment's own public CDN (`api.knownBucketInfoMap.cdn.cdn`) instead of `cdn.curvenote.com`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A partner's emails show that partner's own support address.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The sign-in code, welcome (and account approved) and submission published emails are drawn in the brand frame through `ScmsBrandEmail`, in Curvenote's look or the deployment's partner look. The sign-in email names the address it was sent to and keeps the code out of the inbox preview; the published email lists the article, the site and its link. Subjects follow the designs (`Welcome to <platform>`, `Your <platform> account is approved`, `Published: <title>`) and come from shared helpers in `@curvenote/scms-core` (`signInEmailSubject`, `welcomeEmailSubject`, `publishedEmailSubject`). The sign-in email leaves out the email preferences link (`ScmsBrandEmail` takes `preferencesLink={false}`), since it is sent whatever the preferences. The admin Email Test page can preview the sign-in email.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Badges use the design library's badge with one color and one icon per status (`ui.StatusBadge`, `ui.SubmissionStatusBadge`). `getStatusButtonClasses` is removed.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Every corner size in the SCMS follows a loaded theme's corners, so library cards (`rounded-xl`) are square under the Curvenote theme like the rest. Without a theme the corners stay as they were.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS colors are stored as full colors and the design library's animations and variants load. Screens look the same; popovers now slide in as their classes ask, collapsible sections slide open and closed, and a few dialogs open in 200 ms instead of 150 ms.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The site access, work access, sign-up approval request and help request emails are drawn in the brand frame through `ScmsBrandEmail`. Access emails say who added the person, to what and with which role (capitalized), with a fallback when the inviter is unknown; the site email uses the site's title. The approval request links to the user in the admin users list, and the help request quotes the message with a button to email the user; neither shows the email preferences link. Subjects come from new helpers in `@curvenote/scms-core` (`siteRoleEmailSubject`, `workRoleEmailSubject`, `approvalRequestEmailSubject`, `helpRequestEmailSubject`); the compute upsell keeps its own subject. The admin Email Test page can preview the help request. `EmailContent` takes `placeholders={false}` so `ScmsBrandEmail` draws text such as a user's help message as written, braces included.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A site's submission page shows check runs only to people with rights on the work (its authors, a system admin), never to someone who only administers the site. Those who see them get each check's own row, rather than a generic "completed" one.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Fixes Tailwind classes that did nothing (such as `text-md`, `pointer-not-allowed` and `py1`) now that lint checks every class in the SCMS and its packages.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Set `X-Content-Type-Options: nosniff` on every `/v1` response and return API errors as `application/json` without reflecting the request URL.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A work's "Submitted to" bar is one row again: the design library's card stacks its children and adds a gap and a ring, so the bar now turns those off.

- Updated dependencies:
  - @curvenote/scms-server@0.39.0
  - @curvenote/image-editor@0.3.0
  - @curvenote/scms-core@0.39.0
  - @curvenote/design@0.2.0
  - @curvenote/scms-db@0.39.0
  - @curvenote/check-ui@2.2.5
  - @curvenote/scms-doc-preview@0.39.0
  - @curvenote/common@0.14.1
  - @curvenote/blocks@1.6.4
  - @curvenote/check-definitions@0.20.2
  - @curvenote/cdn@0.14.1

## 0.38.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Two SCMS instances can trust each other's requests: each one signs requests with its own key and publishes the public keys at `/.well-known/jwks.json`, and a peer verifies them against the other instance's published keys. The new `Peer` table holds the trusted instances, and System › Peers lists them, adds a partner by origin for each direction, activates or deactivates it, tests the connection and stops it. A partner is Active or Inactive, and a new one starts Inactive. The `peer-keygen` script generates an instance's key pair.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS answers a partner's submissions (`/v1/peer/submission-receiver/submissions`), status questions (`/v1/peer/submission-receiver/status`) and status messages (`/v1/peer/submission-sender/webhook`). Each reads only the partner's signed note, never a session. An accepted submission queues the fetch of its files. A status message finds its site from the submission it names, and a stranger gets the same 401 `not-trusted` whether or not that submission exists.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - On a submission that started from a finished version of a work, authors can add files on the Files step. Submitting then asks for confirmation and saves the files in a new version of the work, and the steps menu shows which draft version it is. When files can't be added, Files says why, that the listed files can still be sent, and links to the work page.

- Thanks [@fwkoch](https://github.com/fwkoch)! - `GET /v1/relations/subjects?relation=<term>` lists the distinct subjects of a work relation across public sites, such as every preprint with a review on a site (`?relation=hasReview&object_site=<site>`). Each subject is a hosted work or an identifier, with how many matching objects it has, the newest publication date at either end of its edges, and a link to its relations. It filters by `object_site` and `subject_site`, sorts by `latest_desc` or `latest_asc`, and paginates in the database. `scms-server` exports `works.dbListRelationSubjects`, and `works.dbLatestPublicRowsForWorks` and `works.publicWorkFormatter`, which moved there from the `/v1/relations` route.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission draft's Files step takes many files or a whole folder in one drop zone. Each file gets a slot guessed from its name and type, which the author can change; only a .docx or .pdf can be the manuscript. Saving the step moves a new work's files to the chosen slots, so the manuscript check and metadata extraction read the manuscript the author picked. A Files slot in a form template can name its role (manuscript, figure, supplementary). A file the author marks Do not send (before, Leave out) shows greyed out. A template's Files step can hide the label column with `labels: false`; labels are still generated from file names and saved, and a file moved to another slot gets a label no other file there has.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Starting a submission to a site again (its dashboard card or Create new) opens the resume dialog when the author has a draft in progress, instead of creating another work. The dialog lists their drafts, most recently changed first, with the step where each stopped. From there they resume one, delete one or all of them, or create a new submission. Drafts past Details and drafts opened with Submit To count too, and saving a draft's step now counts as a change to it. When deleting a draft from a resume dialog fails, in PMC and Foundry too, the dialog now says why in an error toast.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A link metadata cache: what doi.org says about DOIs we don't host (titles, authors, dates) is kept in a new `LinkMetadata` table, one row per normalized DOI with doi.org's raw CSL-JSON, a status and an expiry from `api.linkMetadata.ttlMinutes` (found rows never expire by default). Requests to doi.org carry `User-Agent: Curvenote-SCMS (mailto:support@curvenote.com)` unless `api.linkMetadata.contactEmail` names another address. `register-works` queues the DOIs at the ends of its edges on every call, dry runs included, as `FETCH_LINK_METADATA` jobs of up to 50 keys, so a harvest fills the cache for edges already ingested. Identifier items in `/v1/relations` and `/v1/relations/subjects` gain `external`, an `ExternalWorkDTO` (new in `@curvenote/common`) shaped like a hosted work, or null; `/v1/relations` sets it for the DOI asked about when we don't host it. `scms-server` exports the `links` loaders.

- Thanks [@fwkoch](https://github.com/fwkoch)! - Link metadata fetches from doi.org share a limit across every SCMS instance: 5 requests a second by default (`api.linkMetadata.requestsPerSecond`), counted in `RateLimitCounter`, and at most 3 at once per instance. A fetch waits for room within its deadline (an API response's 1.5-second budget, or about 3.5 minutes in a job); a DOI still waiting then is put off without being written, and queued again, and `FETCH_LINK_METADATA` results count it as `deferred`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System › Migrate has a Work distribution section: pick user, site, month or week and a date range, and see works created, versions, submissions, works submitted and submissions by status, with a totals row.

### Patch Changes

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - 🛡️ The dev server rejects request paths containing `.` or `..` segments (including percent-encoded forms like `%2e%2e`) with 400 before they reach routing, so a request addressed to `/v1/*` cannot escape the API namespace and hit document/SPA routes in local dev and the CI e2e server.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - On the Checks step of a submission, every row can be edited in place with a plain text button: passing rows get Edit, the open row gets Close where you clicked, the four author checks share one Authors row, and a bar with Cancel and Save appears once something changed. Opening another row asks before discarding unsaved changes, and the authors editor opens straight on the author cards and saves with the same Save.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - 🔥 System › Migrate: the legacy migration controls (site/collection/kind integrity, work owner and submission work backfills, default domain management) and the page's action are removed. The page keeps its `system:migrate:run` gate and its System menu entry.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A site that sends its submissions to a partner refuses submissions and new versions over the API, which `curvenote submit` uses, with 409 and a message to use the site's submission form. Before, the version waited as pending and was never sent.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - When a site asks for changes, the author's submission page shows the request like a review comment (who asked, when, and their note) and, below it, a next-step box. When the workflow names that next step, the box has the Create new version button, the same one as on the Work page (Resume Draft Version when a draft exists). Opening the version after a newer one was sent points to that newer version instead.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Extensions can declare a site that sends peer submissions to a partner, or the site that receives them. Only an extension enabled in `app.extensions` counts, and a receiving site that isn't installed yet answers 404, as if none were declared.

  The SCMS builds the body it sends to a partner for a submission version, keeps the exact text sent, and applies the partner's status messages in order, so an older message never overwrites a newer status.

  Submitting a version to a site that sends to a partner queues the send (`PEER_SUBMIT`), retried after 1 s, 5 s, 30 s and 120 s before the version is marked not sent. A receiving SCMS fetches a submission's files (`PEER_FETCH_FILES`), sends a staff status change to the partner (`PEER_STATUS`), and retries status messages that could not be delivered (`PEER_DELIVER`).

  A status change can ask the site's staff for notes for the author, a reason, or a DOI and link (`options.asks` on the transition). The text goes with the status message to the partner and is stored on the status change on both sides; the author sees it under the status line on their submission page. The receiving site's staff timeline doesn't show it yet.

  A receiving SCMS writes a status change and the message it sends in one transaction, as it does a finished files fetch and its message. A fetch stuck for 10 minutes can be picked up again, and one whose job dies is marked failed and reported to the partner. Received files with the same name and slot are both kept. Submit on a sending site that isn't set up to send (no usable partner origin, or a workflow with no not-sent transition) keeps the draft a draft and says so. Each received file gets 4 minutes to download and may be up to 100 MB, and a download that fails for a moment, or a files job cut off mid-download, is retried by the queue instead of failing the version.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A workflow can declare the stops of the author's status tracker, each with the states it holds and a short sub-status for each state. The tracker then draws those stops, with the sub-status before the date ("In progress · Since Nov 25"), in amber for a warning state and in red for an error state, after which it stops. A stop not reached yet shows only its name, in grey. Workflows that declare none draw the tracker as before.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Checks step shows one list in the kind's order, and a row stays in its place once it is fixed. Every author row opens the author editor: Review when it passes, Edit authors when it doesn't. A new ORCID row names each author without an ORCID. In the Summary, Checks keeps one line saying what is missing. The CLI's ORCID check now counts an ORCID of only spaces as missing. To add the ORCID check to an existing site, an admin adds `authors-have-orcid` with `optional: true` to a kind in the site's kind settings. An optional check in the kind shows a Recommended tag in Checks and no longer counts as missing in the steps menu or Summary. The draft form hides the Integrity block when no integrity check ran on the version.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - POST /v1/works and POST /v1/works/:workId/versions bound the free-form body fields — authors, author_details, contains and date get count/length caps, author_details and metadata a serialized-size cap — and read at most maxBytes.createWork (4 MiB) of JSON, refusing larger bodies with 413. Every other non-jobs JSON body is capped too: a new maxBytes.jsonBody group (4 MiB) is enforced inside ensureJsonBodyFromMethod, the ETL register-work(s) reads, and PATCH /v1/works/:workId/versions/:workVersionId/contains, whose contains array now also gets count/length caps.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Staged uploads are verified at commit: a staged object is content-addressed by client claim (`<namespace>/<md5>` in the hashstore), and `POST /v1/uploads/commit`, the browser upload's complete step and `storeSubmissionAsset` (a submission's own images staged the same way) now compare the stored object's size and md5 — the provider's own digest when it is trustworthy (S3's ETag, GCS's md5Hash), the object's hashed bytes otherwise — against the declared values before copying anything into a used key, and apply the declared content type to the copy — re-checked against the slot's upload config at the complete step. A mismatching object is deleted so a later stage can re-upload it under the same md5, and a staged object replaced between the check and the copy is caught before its copy is used. A declared `size` must now be a non-negative integer at stage, commit and complete.
  The `uploadConfig` parameters stay optional for compatibility: a caller on the earlier signatures (no `uploadConfig`, or `{ md5, name }` for `storeSubmissionAsset`) compiles and runs as before — its staged bytes are still verified against the declared md5, with the slot match, size and content-type restrictions applying only to callers that pass the config.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - GET /v1/checks/:checkId/docs answers a clean 404 when the fetch to checks.curvenote.com fails, instead of an unhandled 500 leaking the raw error.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - A `uri` work-relation identifier must now be an http or https URL of at most 2,048 characters, with no credentials in it (`https://example.org@evil.com`): `normalizeWorkRelationIdentifier` rejects anything else, so `POST /v1/etl/register-works` refuses `javascript:` and other non-web schemes instead of storing them, and the work details timeline renders a stored `uri` identifier through the same check — a non-web value shows as text rather than reaching `href`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - 💄 The log out screen no longer sits on a white panel: it shows on the page background like the other sign-in screens, in light and dark mode.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - PostHog session recordings start behind a capture proxy that doesn't serve `/static/`, such as Pluto. The SCMS and `@curvenote/analytics-posthog` bundle posthog-js's lazy recorder and tracing headers instead of fetching `/static/lazy-recorder.js` and `/static/tracing-headers.js` from `api_host`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A ping that fails before its signature checks out gets one answer, 401 `not-trusted`, whether its origin isn't a partner or its signature doesn't match, so a stranger can't map an SCMS's partners. A partner's row is checked for Active only after its signature verifies. Test connection says "`<host>` doesn't trust this SCMS yet (not added, or the keys don't match)". `refusalForCaller` in `scms-peer` gives the answer a caller sees for any refusal.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The SCMS builds again: the `/v1/works` request body schemas moved out of the route module, so the server package no longer lands in the client bundle.

- Thanks [@fwkoch](https://github.com/fwkoch)! - Work listings and the relations API keep working on a site with more than 1,000 works. The cache of signed private CDN links now drops the entry used longest ago when it is full, rather than failing every response that includes a work it hadn't yet signed with a 500 (`ECACHEFULL`).

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - `httpError` bounds the reason phrase it writes to the HTTP status line (256 chars): caller-supplied content — like the staged-upload paths `POST /v1/uploads/commit` used to concatenate — can no longer grow the status line until clients refuse the response. The full message still rides in the JSON body, and the commit route now reports `Missing staged uploads: N file(s)` there with the paths in `missing`.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - 🛡️ Vercel edge rewrites any request path containing a `.`/`..` segment (raw or percent-encoded) to a new `/v1/dot-segments` route that returns 400, so a `/v1/*` request can never escape the API namespace on deployed environments either.

- Updated dependencies:
  - @curvenote/scms-core@0.38.0
  - @curvenote/scms-server@0.38.0
  - @curvenote/scms-sites-ext@0.38.0
  - @curvenote/scms-db@0.38.0
  - @curvenote/scms-peer@0.3.0
  - @curvenote/check-definitions@0.20.0
  - @curvenote/common@0.14.0
  - @curvenote/render-base@2.3.0
  - @curvenote/app-shell@0.1.3
  - @curvenote/scms-doc-preview@0.38.0
  - @curvenote/cdn@0.14.0
  - @curvenote/check-ui@2.2.4

## 0.37.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can sign people in with a six-digit code or link sent by email, behind the new `auth.email` config; Settings › Linked accounts turns it on after confirming an address. Sessions now carry a revocable `User.session_version`, and every provider's `returnTo` must be a same-site path. Adds the `EmailSignIn` table and the email sign-in template for the code and link.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can verify users' email addresses with a code: a `verify-email` signup step, and Confirm in Settings › My Account. An `email` linked account is pending until its address is verified, and the verified one is the user's new `User.primary_email`. Signed-in users aren't asked to verify: they confirm an address in My Account when they choose to. My Account shows the address as Confirmed or Not confirmed, and Confirm sends a code and checks it on the server.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS users can have several email addresses, each an `email` linked account: Settings › My Account adds one and confirms it with a code, makes a confirmed one primary, and removes any but the primary. Any confirmed address signs in by email, and Linked Accounts lists each one. Adding an address first asks for a code sent to one already confirmed on the account.

  Confirming addresses is off unless `app.emailVerification.enabled` is set: until then My Account lists the addresses with no way to add or confirm one.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Compute hubs are now records in the database. System admins register BinderHubs and JupyterHubs in System > Compute Hubs, check their health from SCMS, and add each hub to the sites that may use it; a hub can only be removed from the registry once it is on no site. Sites get a Compute page (`/app/sites/<site>/compute`). Its table lists the hubs on the site, each with its description, URL, what uses it and its health; site admins choose which of them the site and each submission kind use, and change the `jupyter` settings for the whole site or for one kind. A site with no hub has no compute: unless its theme config names a server, the site API sends it with no `jupyter` settings, so themes don't fall back to mybinder.org. The site API patches the chosen hubs into `theme_config.jupyter` (`binderUrlOverride` or `dedicatedHub`), so what themes read is unchanged; a site that hasn't saved Site > Compute keeps the server in its theme config until it does. Compute comes with a site's plan: a system admin switches it on with Enable Compute in Site > Advanced. Until then, the Compute page tells site admins that compute isn't in their plan and opens the support dialog, with a message ready, to ask for it. Two new site scopes, `site:compute:read` and `site:compute:update`, go to site admins, and saves and hub changes are recorded on the activity log.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System and Platform pages with several views list them in a menu of their own instead of tabs on the page, with a row back to System Settings or Platform: System › Roles (Custom Roles, System Roles), Jobs (Jobs, Queues), Cron (Cron jobs, Config), Design (Core and each extension's designs), and Platform › Extensions (each extension and External Sites). The views stay on the same addresses, picked by `?tab=`, so links such as `/app/system/jobs?tab=queues` still work. `@curvenote/scms-core` adds `PageViewsLayout`, `usePageView` and `REPLACES_SECTION_MENU` for pages like these, and menu items take `active` for when the address alone can't tell.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `isAnonUnholdableScope` (the ANON role never holds `site:` or `work:` scopes) moves to `@curvenote/scms-core`, so the System Roles editor and the server read one rule; `@curvenote/scms-server` still exports it.

  System → Roles → System Roles edits every system role's scopes in one matrix: a scope per row, a role per column, groups collapsed and in alphabetical order. Each cell shows whether the role holds the scope and whether that matches its code default, and refuses what the save action refuses (`system:*` on a role other than ADMIN or SYSTEM_SERVICE, site and work scopes on ANON, and `machine:*`, `job:read` and `job:update` on any role). Strings on a role that no group lists appear under "Needs attention". Saving shows what each role gains and loses, and blocks a save that would take the lockout scopes off ADMIN. A save or reset made from an old copy of a role (someone changed the role after the page loaded) is refused with a 409, so it can't silently drop the other change. The comma-separated text field and the "Known scopes" chips are gone.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A work has a Files page, between Work Details and Checks, listing what any of its versions holds: its Curvenote web package, which opens to list the package's pages and the files it exports, and the files uploaded with it, with their slot and size. A version menu picks the version. On Work Details, a stack of icons above the timeline shows which kinds of content the latest version holds (web package, PDF, Word, image, video, spreadsheet, notebook, zip, other); each says how many files of its kind there are, and the stack links to Files.

  `VersionMenu` moves into `@curvenote/scms-core`, and the submission view's version menu is built on it. `hasMystCdnPackage` is renamed `workContainsMyst`, and the Work Details icons, the Files page and the package contents route all use it to decide whether a version has a web package.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System Cron answers a caller's mistake with a 4xx instead of a 500: toggling, running or deleting a cron job that doesn't exist is a 404 (a missing id is a 400), and a tick URL that isn't allowed is a 400.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Deleting a draft from My Works or the Foundry launcher answers 404 when the work isn't there or isn't yours, and 400 when it can't be deleted (it has submissions or non-draft versions), instead of 500.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Platform onboarding answers 400 for a form it refuses (missing fields, a bad ORCID, a duplicate, an unknown form action) and 500 when creating the user fails, instead of 200 with an error.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `POST /v1/ping` answers 400 with the validation issues for a body without an event, instead of 500.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A sign-up step that refuses its input (account details that don't validate, a provider that isn't configured) now answers 400 with the error and stays on that step. Before, the refusal was dropped: the page answered 200 and moved on to the next step.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - My Works lists a work again once you start a submission for it: a DRAFT submission version no longer hides the work. A work with one work version and one submission whose versions are all INCOMPLETE stays hidden, and the Drafts page lists exactly the works My Works hides, so the two pages never show the same work.

  My Works is paginated on the server, with search (title, authors or DOI), a site filter and a sort (by created or modified date, newest or oldest first) in the URL, like the submissions listing; it used to load only the 50 newest works. The Drafts page loads 25 draft works at a time, with Load more. Both pages' rules are SQL in `@curvenote/scms-server` (`draftWorkSql`, `dbListMyWorkIds`, `dbListDraftWorkIds`).

  `ui.ListingSortMenu` options take an optional `icon`, shown beside the option and on the button while it is chosen.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - My Works' search box says "Search by title, authors, or DOI..." again, and screen readers announce it as "Search works" rather than "Search submissions".

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - New sites start with no Jupyter settings in their theme config, from the system Add Site page and from the sites list, so compute and Launch Jupyter are off until an admin turns them on from the site's Compute page.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - My Account keeps the image a profile photo was framed from, so it can be reframed later: opening the photo editor shows the whole image, framed as it was saved, not the 256 px crop. The original is stored beside the photo as a WebP of at most 2048 px, with its framing in `User.data.profile`, and is deleted with the photo. Photos saved before this have no original and open as before.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A profile photo is stored as the server re-encodes it, not as the browser uploaded it: a WebP no bigger than 256 px, turned upright, with its metadata (camera, location) dropped. Photos saved from Safari, whose editor uploads PNG, are now as small as everyone else's. Photos already stored are unchanged.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The SCMS jobs API now checks who may read, update, create and link each job, and previews and magic links only reach the submission and site they were created for.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - My Works: the list is no longer split into role sections. A Role filter chooses between All, Owned by me, Collaborating on and Viewing (the `roles` URL param, filtered on the server by your highest role on each work), and the list follows the chosen sort alone.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - My Works: the loader takes its valid `roles` from one list instead of the Role filter's labels. My Works and Drafts no longer load or send each work's role, which nothing reads.

- Updated dependencies:
  - @curvenote/scms-sites-ext@0.37.0
  - @curvenote/scms-server@0.37.0
  - @curvenote/scms-db@0.37.0
  - @curvenote/scms-core@0.37.0
  - @curvenote/common@0.13.1
  - @curvenote/image-editor@0.2.1
  - @curvenote/app-shell@0.1.2
  - @curvenote/scms-doc-preview@0.37.0
  - @curvenote/check-definitions@0.19.2
  - @curvenote/cdn@0.13.1

## 0.36.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The submission draft lists its steps in a Submission menu beside the main one, with the site, a Draft badge, the work version and a row back to the work. Finished steps are ticked, later ones are shown but not clickable, and Checks says how many items are missing. The form sits on the page without a card, each block in its own panel; on Checks each missing item opens in place with its own Save, and the Summary is one panel with a row per step. App shell menu items can be shown but not clickable (`disabled`).

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - My Account and Linked Accounts from the profile demo. My Account edits the display name, the username (checked as it's typed and kept unique) and the profile photo, stored in the private bucket under `users/<userId>/profile/`. It also holds the email notifications setting: Email Preferences is a section of My Account now, and its old address and the user menu's item open that section. The user menu also shows the user's photo, or their initials. Linked Accounts can make another linked account the primary sign-in, and never unlinks the primary or the only one. Unsubscribe emails link to My Account's email section.

- Thanks [@rowanc1](https://github.com/rowanc1)! - `GET /v1/sites/:siteName/works` returns `submission_tags` on each item: the submission's editorial tags (`name` and `label`, ordered by label), the same list `GET /v1/sites/:siteName/works/:workIdOrSlug/published` returns. `tags` is unchanged and still carries the version and work version tags.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission draft shows its form beside the Submission steps menu again. The form was drawn one screen below the menu, so every step looked blank until you scrolled.

- Thanks [@rowanc1](https://github.com/rowanc1)! - `GET /v1` names the API as Curvenote SCMS and reports the running build version. The response keeps `version: "v1"` and adds `name: "Curvenote SCMS"` and `build_version` (the same value the app shows as "Build Version" in the status bar and the "Powered by Curvenote" popover), so clients pointed at a custom SCMS endpoint can show which SCMS and version they are talking to.

- Updated dependencies:
  - @curvenote/app-shell@0.1.1
  - @curvenote/scms-core@0.36.0
  - @curvenote/scms-server@0.36.0
  - @curvenote/common@0.13.0
  - @curvenote/scms-sites-ext@0.36.0
  - @curvenote/cdn@0.13.0
  - @curvenote/scms-doc-preview@0.36.0
  - @curvenote/check-ui@2.2.3
  - @curvenote/check-definitions@0.19.1
  - @curvenote/scms-db@0.36.0

## 0.35.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Work archiving is behind a new feature flag, `app:works:archive:feature`, granted by the `work-archive-preview` feature flag role. Without it, users see no Archive menu, no Archived badge on a work's page or icon in My Works, and no archive or unarchive entries in a work's timeline, and the work route refuses the `archive` and `unarchive` intents with a 403. Owners still need `work:archive` on the work.

- Thanks [@rowanc1](https://github.com/rowanc1)! - A submission in a site opens under a menu of its own, in the site menu's place, with a way back to All Submissions: Overview (the page as it was), Versions (the versions listing on a page of its own) and SEO. The SEO page sets the description, thumbnail and banner that search, cards and shares show, each with a reset back to what the work was submitted with. The thumbnail and banner are the submission's own assets: always in the private bucket under `sub/<submissionId>/`, and copied to the public bucket while one of its versions is published (the publish and unpublish jobs move them, like a work version's files). Adds `Submission.description`, `thumbnail` and `banner` (migration `20261031120000_add_submission_description_thumbnail_banner`; the image columns hold storage paths), which the public site works API uses ahead of the work's own, plus `links.banner`. `SecondaryNav` takes `back` and `to`, and the submission version timeline JSON moved from `/versions` to `/timeline`.

- Thanks [@fwkoch](https://github.com/fwkoch)! - Work owners can archive and unarchive a work from its more-actions menu. `Work.archived` is a new boolean column, and each change is recorded as a `WORK_ARCHIVED` or `WORK_UNARCHIVED` activity with no work version, which the timeline shows under the version that was latest at the time. The new `work:archive` scope is granted to work owners (and, as for every work scope, system admins). `works.setArchived` in `@curvenote/scms-server` checks that scope, writes the change and its activity, and sends a `WORK_ARCHIVED` or `WORK_UNARCHIVED` analytics event. A work already in that state is left unchanged. Archived works show an archive icon in My Works and a badge on their page; nothing is hidden or filtered yet.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `PATCH /v1/jobs/:jobId` with a user token now updates only that user's own job (or any job for a system admin); another user's token gets a 403. A handshake token still updates only its own job, and a CANCELLED job can no longer be updated, like a COMPLETED or FAILED one.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A DOI registration that fails or is rescheduled now logs an error, so a stuck deposit or a Crossref outage shows in the error logs before the 72-hour horizon. When a failed job settles its deposit, the job message carries the failed job's last message as the cause, and network failures name their system error code. A refused cron tick logs whether `api.cron.secret` is unset or the Bearer secret doesn't match.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The work version upload page now requires a role that can update the work, not just the upload feature flag. The loader redirects users without `work:id:update` on the work back to My Works, and every upload intent refuses them with a 403 and rejects a work version that does not belong to the work in the URL with a 404.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The sign-up steps now refuse a user who has finished signing up: a user who is no longer pending is redirected to the app, and one already awaiting approval is sent to the awaiting-approval page.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - GET /v1/sites?hostname= returns a private site only to a caller that sends the site's private-site hostname token, which the theme now sends when it looks its site up by hostname. Public sites are returned as before.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extensions can provide site seeds with `getSiteSeeds`: Platform › Extensions shows each site's status and submission counts on the extension's tab, or an install button while the site is missing. `dbCreateSite` now honors `restricted`, takes a kind's title and description from its `content`, and keeps the workflows it is given on a private site: System › Add site sets `PRIVATE` itself.

- Updated dependencies:
  - @curvenote/scms-core@0.35.0
  - @curvenote/check-definitions@0.19.0
  - @curvenote/scms-sites-ext@0.35.0
  - @curvenote/common@0.12.0
  - @curvenote/scms-server@0.35.0
  - @curvenote/scms-db@0.35.0
  - @curvenote/scms-doc-preview@0.35.0
  - @curvenote/cdn@0.12.0
  - @curvenote/check-ui@2.2.2

## 0.34.0

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The SCMS server starts faster. The storage SDKs (GCS, Azure, S3), Pub/Sub, firebase-admin, the Anthropic SDK, the ATProto packages and react-email now load when they're first used rather than at startup, and date-fns and react-day-picker are bundled so only what's used is included. A cold import of the server build loads about 1,700 files instead of about 5,700.

- Updated dependencies:
  - @curvenote/common@0.11.1
  - @curvenote/scms-core@0.34.0
  - @curvenote/scms-server@0.34.0
  - @curvenote/scms-doc-preview@0.34.0
  - @curvenote/scms-sites-ext@0.34.0
  - @curvenote/check-definitions@0.18.2
  - @curvenote/cdn@0.11.1
  - @curvenote/scms-db@0.34.0

## 0.33.0

### Patch Changes

- Updated dependencies:
  - @curvenote/app-shell@0.1.0
  - @curvenote/scms-core@0.33.0
  - @curvenote/scms-server@0.33.0
  - @curvenote/scms-sites-ext@0.33.0
  - @curvenote/scms-doc-preview@0.33.0
  - @curvenote/check-definitions@0.18.1
  - @curvenote/scms-db@0.33.0

## 0.32.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.18.0
  - @curvenote/scms-sites-ext@0.32.1
  - @curvenote/scms-core@0.32.1
  - @curvenote/scms-server@0.32.1
  - @curvenote/check-ui@2.2.1
  - @curvenote/scms-db@0.32.1
  - @curvenote/scms-doc-preview@0.32.1

## 0.32.0

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Submitting a work to a site from its details page opens a "Submit to a venue" dialog with a search box and the list of venues. It always sends the latest completed version, so the dialog names that version and no longer lists its checks or files.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Title and author extraction works again for PDF uploads on Vercel. The PDF preview now loads `@napi-rs/canvas` in a way Vercel bundles, PDFs with little first-page text fall back to officeparser instead of failing, and each preview and extraction step, including the ones that skip or fail, is logged.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Uploads that do not complete now fail the submit, deploy or push instead of reporting success. The CLI raises an error when a file is still incomplete after its retries, and when the server reports that files failed to copy into place; the upload commit API now lists those files in `failed`.

- Updated dependencies:
  - @curvenote/scms-core@0.32.0
  - @curvenote/scms-doc-preview@0.32.0
  - @curvenote/scms-server@0.32.0
  - @curvenote/scms-sites-ext@0.32.0
  - @curvenote/scms-db@0.32.0
  - @curvenote/check-ui@2.1.0

## 0.31.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Pages on any website can read a public site's published content from the v1 API: the site, its works, collections, kinds, published works and DOI lookups answer `GET` and `OPTIONS` from any origin. Cross-origin calls are anonymous, and private sites stay same-origin.

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-core@0.31.0
  - @curvenote/scms-server@0.31.0
  - @curvenote/scms-db@0.31.0
  - @curvenote/scms-doc-preview@0.31.0
  - @curvenote/scms-sites-ext@0.31.0

## 0.30.1

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The build page's checks use the in-repo `@curvenote/check-ui` 2.x instead of 0.6 from npm, and SCMS moves `@myst-theme/providers` and `myst-to-react` from 0.17 to 1.x. Vite dedupes both so `check-ui` renders with SCMS's React 18 copies. Tailwind now scans `check-ui` and `myst-to-react` again: their paths pointed at a `node_modules` folder that no longer exists since the single root install.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System admins no longer get `app:works:web-article-generation` by default, so uploading a Word file as a system admin no longer starts a web conversion. The Web Version timeline row, its preview link and Retry now follow the same rule as starting the conversion: only users granted the scope see them, and being a system admin is not enough. Grant the scope under **System → Roles** where it is wanted.

- Updated dependencies:
  - @curvenote/scms-core@0.30.1
  - @curvenote/scms-server@0.30.1
  - @curvenote/scms-sites-ext@0.30.1
  - @curvenote/scms-db@0.30.1
  - @curvenote/scms-doc-preview@0.30.1

## 0.30.0

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The SCMS declares `@google-cloud/pubsub`, which some extensions import. The server build now leaves it external instead of bundling it, so its `require('crypto')` loads Node's built-in rather than the empty `crypto` package that the npm registry also hosts.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS and the preview theme declare the Tailwind CSS plugins their stylesheets load (`tailwind-scrollbar` and `tw-animate-css`), so a fresh install compiles their CSS instead of failing to resolve the plugin.

- Updated dependencies:
  - @curvenote/common@0.11.0
  - @curvenote/scms-server@0.30.0
  - @curvenote/scms-sites-ext@0.30.0
  - @curvenote/scms-core@0.30.0
  - @curvenote/cdn@0.11.0
  - @curvenote/scms-doc-preview@0.30.0
  - @curvenote/check-definitions@0.17.6
  - @curvenote/scms-db@0.30.0

## 0.29.0

### Minor Changes

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Show Web Version timeline status from converter jobs with `target: web` (queued / building / failed with Retry, or Ready with View). Retry re-enqueues the same conversion_type as the failed job (Word-to-web or Foundry MyST).

### Patch Changes

- [#1108](https://github.com/curvenote/curvenote/pull/1108) [`8ad5cfc`](https://github.com/curvenote/curvenote/commit/8ad5cfc021713757c9e6e30a70e42041afe14a45) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Bundle `crossref-utils-sdk`, `myst-to-jats`, `myst-transforms` and `katex` into the SCMS server build.
  `myst-transforms` imports katex's raw ESM `mhchem` source, which Vercel's Node runtime loaded as
  CommonJS and crashed on at startup.

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Link converter jobs at enqueue (drop Job.payload JSONB scan), send only sanitized linked-job fields to the browser, guard web Retry against in-flight jobs, and harden dockerAwareFetch (signal/Request headers) while sharing it for signed URL downloads.

- Updated dependencies [[`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526), [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526), [`cdd9bb3`](https://github.com/curvenote/curvenote/commit/cdd9bb349f3f1f5c0c7eb1637ba4ddc85820f448), [`c9ea28a`](https://github.com/curvenote/curvenote/commit/c9ea28a6f57a47331f424ba214e53d4f778af89c), [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526)]:
  - @curvenote/common@0.10.0
  - @curvenote/scms-server@0.29.0
  - @curvenote/scms-core@0.29.0
  - @curvenote/scms-sites-ext@0.29.0
  - @curvenote/cdn@0.10.0
  - @curvenote/scms-doc-preview@0.29.0
  - @curvenote/check-definitions@0.17.5
  - @curvenote/scms-db@0.29.0

## 0.28.0

### Patch Changes

- Updated dependencies [[`4b20cec`](https://github.com/curvenote/curvenote/commit/4b20cec34fc1ae71b276b7ed2e30540b4fbb2e7c), [`a6bcd5d`](https://github.com/curvenote/curvenote/commit/a6bcd5dcbf271ce3fb3728183fbaac0f11144780), [`749e4a3`](https://github.com/curvenote/curvenote/commit/749e4a36cd81e64c3b9591d807ecea26a8d5be23), [`67959cf`](https://github.com/curvenote/curvenote/commit/67959cfc8ef1dacb33903ec08274244dae4fb2b3), [`3a0c253`](https://github.com/curvenote/curvenote/commit/3a0c253670582c49d2a04fc08f6338d2f3653420), [`a0a1436`](https://github.com/curvenote/curvenote/commit/a0a14367e750a3a306bba5714f0f67fb2d4aa4d2), [`e63c0eb`](https://github.com/curvenote/curvenote/commit/e63c0eb50ceeea766c3c2317ecb5ffafe7007bbf), [`b37915e`](https://github.com/curvenote/curvenote/commit/b37915e49a5de2bad6016a8b6a07daa8f95651fc), [`c520f82`](https://github.com/curvenote/curvenote/commit/c520f82c12cd1dd6b6fd92f2b16fa4bbe57200c3), [`1178a42`](https://github.com/curvenote/curvenote/commit/1178a4293bc80226e0ecda52d02d602351852bc8), [`7332122`](https://github.com/curvenote/curvenote/commit/7332122f5e234b8522bc3b91c415bdfc176d1478), [`1178a42`](https://github.com/curvenote/curvenote/commit/1178a4293bc80226e0ecda52d02d602351852bc8)]:
  - @curvenote/scms-sites-ext@0.28.0
  - @curvenote/scms-core@0.28.0
  - @curvenote/scms-server@0.28.0
  - @curvenote/scms-doc-preview@0.28.0
  - @curvenote/scms-db@0.28.0

## 0.27.0

### Patch Changes

- Updated dependencies [[`dd67dab`](https://github.com/curvenote/curvenote/commit/dd67daba6879da9bc245828fd93df298e769009b), [`b2adb3e`](https://github.com/curvenote/curvenote/commit/b2adb3e78e5a2f4c860eeea0cb50bf5098d79bdb)]:
  - @curvenote/scms-core@0.27.0
  - @curvenote/common@0.9.0
  - @curvenote/scms-server@0.27.0
  - @curvenote/scms-sites-ext@0.27.0
  - @curvenote/cdn@0.9.0
  - @curvenote/scms-doc-preview@0.27.0
  - @curvenote/check-definitions@0.17.4
  - @curvenote/scms-db@0.27.0

## 0.26.1

### Patch Changes

- Updated dependencies [[`abe82ca`](https://github.com/curvenote/curvenote/commit/abe82cae178600ef6b256cce0c6bb5e115df83d6)]:
  - @curvenote/scms-core@0.26.1
  - @curvenote/scms-sites-ext@0.26.1
  - @curvenote/scms-server@0.26.1
  - @curvenote/scms-db@0.26.1
  - @curvenote/scms-doc-preview@0.26.1

## 0.26.0

### Patch Changes

- Updated dependencies [[`e0184b9`](https://github.com/curvenote/curvenote/commit/e0184b9bafd53feadea8f5ed4db98fa87adcb6c6), [`93e3133`](https://github.com/curvenote/curvenote/commit/93e3133b9102a5e4a831f24b1bbcf2808930402a), [`9122852`](https://github.com/curvenote/curvenote/commit/912285217372d9faa14ffb45785fc1a0938360c8), [`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57)]:
  - @curvenote/scms-sites-ext@0.26.0
  - @curvenote/scms-core@0.26.0
  - @curvenote/scms-server@0.26.0
  - @curvenote/common@0.8.0
  - @curvenote/scms-doc-preview@0.26.0
  - @curvenote/cdn@0.8.0
  - @curvenote/check-definitions@0.17.3
  - @curvenote/scms-db@0.26.0

## 0.25.0

### Minor Changes

- [#1065](https://github.com/curvenote/curvenote/pull/1065) [`959bcf4`](https://github.com/curvenote/curvenote/commit/959bcf4de568bb924974cd11949f08601105217a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add configurable dashboard task section ordering via deploy config, export shared `TaskCardNewBadge` for task cards, and align Check My Work NEW badge positioning.

### Patch Changes

- [#1067](https://github.com/curvenote/curvenote/pull/1067) [`b26572c`](https://github.com/curvenote/curvenote/commit/b26572c059c817872da8363e8edf266ff4be29d8) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Default site landing redirect now sends users to the submissions listing instead of the inbox placeholder.

- [#1072](https://github.com/curvenote/curvenote/pull/1072) [`e48a7d8`](https://github.com/curvenote/curvenote/commit/e48a7d870f62dbc572e1471b9f41b97b9ee25749) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a MEDIA section on the site-admin submission details page that shows the active work version thumbnail (or a No Thumbnail placeholder), resolving presence via CDN config in the page loader for correct SSR.

- Updated dependencies [[`959bcf4`](https://github.com/curvenote/curvenote/commit/959bcf4de568bb924974cd11949f08601105217a), [`7ceaaf4`](https://github.com/curvenote/curvenote/commit/7ceaaf4d7dea7fcfa168977d179ad085ea7952e4), [`320c3fb`](https://github.com/curvenote/curvenote/commit/320c3fbc2d16b651bca684cb363f0b642cd29649), [`b26572c`](https://github.com/curvenote/curvenote/commit/b26572c059c817872da8363e8edf266ff4be29d8), [`e48a7d8`](https://github.com/curvenote/curvenote/commit/e48a7d870f62dbc572e1471b9f41b97b9ee25749)]:
  - @curvenote/scms-core@0.25.0
  - @curvenote/scms-server@0.25.0
  - @curvenote/scms-sites-ext@0.25.0
  - @curvenote/scms-doc-preview@0.25.0
  - @curvenote/scms-db@0.25.0

## 0.24.3

### Patch Changes

- [#1059](https://github.com/curvenote/curvenote/pull/1059) [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Route draft resume and create-new-version flows through extension `resumePath` / `formPathIncludes`, and render markdown descriptions in the create-work dropdown

- [#1062](https://github.com/curvenote/curvenote/pull/1062) [`ad989fe`](https://github.com/curvenote/curvenote/commit/ad989fe262369cfb19425b8d8191500d38718aec) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Resolve extension timeline rows on the server via `resolveTimelineItems` (opaque payloads), drop host Foundry metadata passthrough, and rename timeline item props so they are not confused with platform `Context`

- [#1059](https://github.com/curvenote/curvenote/pull/1059) [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Allow document preview fetch handlers to scope phase A/B work to an optional `targetPath` (main manuscript) instead of always processing every preview candidate

- [#1057](https://github.com/curvenote/curvenote/pull/1057) [`b89fd1a`](https://github.com/curvenote/curvenote/commit/b89fd1ae33328e29d21030d6255937a53bbe0cf6) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove the unused `/app/discovery` people-listing route and its e2e coverage

- [#1054](https://github.com/curvenote/curvenote/pull/1054) [`1d7f83a`](https://github.com/curvenote/curvenote/commit/1d7f83a0f190228d9be7bc9b768b982352bc5e78) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove unused `api.integrations` JWK signing path (`createIntegrationToken` / `verifyIntegrationToken`, `GET /v1/keys`, and related config schema / key-generation scripts)

- [#1060](https://github.com/curvenote/curvenote/pull/1060) [`bc854e8`](https://github.com/curvenote/curvenote/commit/bc854e882c9a973074a474f255251beb4fd68cd4) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove unused `api.vercel.cron` app-config setting

- [#1059](https://github.com/curvenote/curvenote/pull/1059) [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix CDN object signing against local MinIO / path-style private CDN URLs by resolving the storage bucket via `knownBucketFromCDN` with a private-CDN hostname fallback (`resolveBucketForCdn`)

- [#1055](https://github.com/curvenote/curvenote/pull/1055) [`966468b`](https://github.com/curvenote/curvenote/commit/966468b6a5dfae0b5054409bdc6697c54dc257bf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extract upload document preview, metadata extraction, and related UI into shared packages

  - Add `@curvenote/scms-doc-preview` for the manuscript preview/extract/thumbnail server pipeline
  - Add a thin Anthropic client and work-version metadata/checks helpers to `@curvenote/scms-server`
  - Move reusable upload/preview UI and adapters into `@curvenote/scms-core`
  - Keep the upload route as a thin loader/action composition shell

- Updated dependencies [[`ad989fe`](https://github.com/curvenote/curvenote/commit/ad989fe262369cfb19425b8d8191500d38718aec), [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79), [`ad989fe`](https://github.com/curvenote/curvenote/commit/ad989fe262369cfb19425b8d8191500d38718aec), [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79), [`1d7f83a`](https://github.com/curvenote/curvenote/commit/1d7f83a0f190228d9be7bc9b768b982352bc5e78), [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79), [`966468b`](https://github.com/curvenote/curvenote/commit/966468b6a5dfae0b5054409bdc6697c54dc257bf)]:
  - @curvenote/scms-core@0.24.3
  - @curvenote/scms-doc-preview@0.24.3
  - @curvenote/scms-server@0.24.3
  - @curvenote/scms-sites-ext@0.24.3
  - @curvenote/check-definitions@0.17.2
  - @curvenote/scms-db@0.24.3

## 0.24.2

### Patch Changes

- [#1051](https://github.com/curvenote/curvenote/pull/1051) [`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Coordinate dependency security and alignment updates across SCMS and CLI:

  - Pin transitive security overrides (undici, body-parser, fast-uri, ip-address, and related)
  - Bump mermaid / DOMPurify and Prisma 7.9.1 (+ Hono node-server floor)
  - Upgrade CLI `jsonwebtoken` to v9
  - Unify `react-router` / `@react-router/*` on 7.18.2
  - Align vitest v4 and dotenv v17 holdouts

- Updated dependencies [[`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181)]:
  - @curvenote/scms-core@0.24.2
  - @curvenote/scms-server@0.24.2
  - @curvenote/scms-db@0.24.2
  - @curvenote/scms-sites-ext@0.24.2
  - @curvenote/check-definitions@0.17.1

## 0.24.1

### Patch Changes

- [#1033](https://github.com/curvenote/curvenote/pull/1033) [`84849b3`](https://github.com/curvenote/curvenote/commit/84849b3a9aef742acb7e5e297362e871a669c9a7) Thanks [@fwkoch](https://github.com/fwkoch)! - Cross site DOI resolution

- [#1030](https://github.com/curvenote/curvenote/pull/1030) [`a5653c9`](https://github.com/curvenote/curvenote/commit/a5653c9e866d95d2dba4c79bb54d2786a506794d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Limit logo width on auth/landing layouts

- [#1030](https://github.com/curvenote/curvenote/pull/1030) [`077b7b9`](https://github.com/curvenote/curvenote/commit/077b7b97cfea290027d00f16cbe80209fe24c18d) Thanks [@github-actions](https://github.com/apps/github-actions)! - No job specific handshake aud check yet

- Updated dependencies [[`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022), [`84849b3`](https://github.com/curvenote/curvenote/commit/84849b3a9aef742acb7e5e297362e871a669c9a7)]:
  - @curvenote/cdn@0.7.0
  - @curvenote/common@0.7.0
  - @curvenote/scms-server@0.24.1
  - @curvenote/scms-core@0.24.1
  - @curvenote/scms-sites-ext@0.24.1
  - @curvenote/check-definitions@0.17.0
  - @curvenote/scms-db@0.24.1

## 0.24.0

### Minor Changes

- [#1014](https://github.com/curvenote/curvenote/pull/1014) [`b3f163e`](https://github.com/curvenote/curvenote/commit/b3f163e48e63f1da68a028387c84c345bc99fa1b) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add extension-owned submit-to-site delegation. Extensions may declare operated sites and an optional `submitToSite` handler; core routes by declaration (delegate or fail, no fallback).

- [#1011](https://github.com/curvenote/curvenote/pull/1011) [`60d36e0`](https://github.com/curvenote/curvenote/commit/60d36e0cc769196b785ffea41f4e453f16a0a602) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add platform work-version cloning for new draft versions. Introduce `cloneDraftWorkVersionFromSource` with an injectable `seedMetadataFromSource` hook (flow-agnostic base seeder in core), reference-copied files, and best-effort document preview cache seeding; lift preview cache helpers into `@curvenote/scms-core`. Article create-new-version clones from the latest non-draft predecessor and uses an article seeder that keeps frontmatter while dropping inherited files, upload analysis, and preview thumbnail listings (selected thumbnail still inherits via `workVersion.thumbnail`). Draft resume is relaxed and routes PMC drafts to deposit vs article upload. Upload UI shows inherited thumbnails with a pinned Current tile and accepts stored thumbnail keys on confirm. Extract `shouldDeleteUploadedFileFromStorage` as the single policy for multi-version file removal, with unit and handler tests. Resume-draft dialogs show `v{n}` version tags on list items; tune `VersionTagBadge` padding for readability.

### Patch Changes

- [#1018](https://github.com/curvenote/curvenote/pull/1018) [`c9236d0`](https://github.com/curvenote/curvenote/commit/c9236d0b14397c909672b0245d42c01c31cb76c1) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Decoupling first page preview from thumbnail extraction

- [#1003](https://github.com/curvenote/curvenote/pull/1003) [`9b252f7`](https://github.com/curvenote/curvenote/commit/9b252f7246b13ccd6f39dd22e0e16da475c8272e) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add an expandable system cron create form with Zod validation, live schedule preview, relative target paths, auto-derived scoped-handshake scopes, and submit toasts. Add `/v1/loopback` as a scoped-handshake test endpoint for cron jobs.

- [#985](https://github.com/curvenote/curvenote/pull/985) [`41c2b80`](https://github.com/curvenote/curvenote/commit/41c2b80a6c0c39d12f79a91a8a116e1097d2500d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fixed jumpy check next version button

- [#1016](https://github.com/curvenote/curvenote/pull/1016) [`dbd46ba`](https://github.com/curvenote/curvenote/commit/dbd46bad59784b91ce706f74bd6d16be9b26dda5) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Limit work upload manuscript slot to a single file until multi-file handling improves: set `multiple: false` and `maxFiles: 1`, update upload page copy, and use singular dropzone helper text when multi-upload is disabled.

- [#1021](https://github.com/curvenote/curvenote/pull/1021) [`fa99ddf`](https://github.com/curvenote/curvenote/commit/fa99ddf09b0ccee30ffcf64191865aace53731ad) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a fast pdfjs path for PDF figure extraction during upload phase B (thumbnail gallery), with a 99-page scan cap and existing 24-figure limit. Skip tiny/oversized rasters before BMP materialization, dedupe repeated XObject paints, and show a PDF-specific gallery busy message. Remove the redundant All Figures preview tab, move `resolvePreviewImagePresence` to a client-safe module, and retry thumbnail extraction when phase B returns no figures.

- [#1002](https://github.com/curvenote/curvenote/pull/1002) [`4d4cdf9`](https://github.com/curvenote/curvenote/commit/4d4cdf9ba432cea9f5d8f6efc32dca4b1dde68fd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Persist upload analysis facts during manuscript preview and metadata extraction. Record image presence from document previews and title/author/affiliation presence from extracted frontmatter under `metadata.upload.analysis`, keyed by a manuscript source signature. Wire the derived eligibility context into upload check cards so extensions can enable or disable checks based on confident upload facts.

- [#1020](https://github.com/curvenote/curvenote/pull/1020) [`36359b6`](https://github.com/curvenote/curvenote/commit/36359b62152b3d37591e6c0ab71faafc44d14dda) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Document reduced check-extension Slack event coverage: terminal-only milestones, no retry sweep pings.

- [#992](https://github.com/curvenote/curvenote/pull/992) [`2bf2f63`](https://github.com/curvenote/curvenote/commit/2bf2f63147d4d173c8e4971f296af438834dceb1) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove `app.checks.eulaCronSecret` from core app-config schema so text-integrity EULA cron configuration stays in the extension.

- [#988](https://github.com/curvenote/curvenote/pull/988) [`86ba389`](https://github.com/curvenote/curvenote/commit/86ba3890e1921bfaa0eb39963d6c607f0358a90c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove the `(work_id, site_id)` unique constraint migration and Prisma `@@unique`. Submit-to-site now serializes concurrent first-time submits with a PostgreSQL advisory transaction lock instead of relying on a database unique index.

- [#985](https://github.com/curvenote/curvenote/pull/985) [`7c6db18`](https://github.com/curvenote/curvenote/commit/7c6db185b58ac0df272116169eb78b645e822136) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add Slack (and Segment) notifications when site admins create or delete a site service account, and when they create or delete tokens for that account. Shared event types live in scms-server; site-specific message/metadata helpers live in the sites extension.

- [#1017](https://github.com/curvenote/curvenote/pull/1017) [`24ddd4c`](https://github.com/curvenote/curvenote/commit/24ddd4c32ced773475965e60086e204b08b05395) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Updates work version clone function to allow for different seeing patterns

- [#1010](https://github.com/curvenote/curvenote/pull/1010) [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve the submit-to-site popover check review panel. Surface the latest run of each check kind on the selected version and any older versions (not newer ones), show a `v{n}` badge when that run came from a different version, use `VersionTagBadge` in the version picker, truncate long status labels with a tooltip while keeping the left column width fixed, and style the send trigger as a ghost button with a primary icon.

- [#1006](https://github.com/curvenote/curvenote/pull/1006) [`d9bdaf3`](https://github.com/curvenote/curvenote/commit/d9bdaf35369c330ae230f32301670e569f7229f7) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a route-local author metadata summary for the upload flow. `AuthorMetadataForm` defaults to a read-only `AuthorSummaryView` (names, affiliations, ORCID, corresponding icon) with an Edit toggle into the shared `AuthorField` editor. Normalize ORCID URLs from extracted MyST frontmatter to canonical ids so summary badges render reliably. Tidy the add-author ORCID placeholder input by removing the dashed card wrapper and boxed combo trigger.

- [#1006](https://github.com/curvenote/curvenote/pull/1006) [`d9bdaf3`](https://github.com/curvenote/curvenote/commit/d9bdaf35369c330ae230f32301670e569f7229f7) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add escape hatches to the upload metadata-extract busy states. After 20s of preview generation, the document preview offers a "skip the preview" link that abandons the unpack and suppresses the follow-on auto-extraction so the user can proceed manually. After 15s of AI extraction, the metadata form offers a "skip AI extraction" link that clears the overlay for manual entry. Both reset when a fresh upload starts a new preview generation, and an explicit re-run overrides a prior skip. Removing the last manuscript file from the upload area now also stops any in-flight preview and extraction busy state immediately. A skipped preview shows a dedicated "Preview skipped" state with a "retry preview" link that restarts generation and the follow-on auto-extraction.

- [#1015](https://github.com/curvenote/curvenote/pull/1015) [`a2b616d`](https://github.com/curvenote/curvenote/commit/a2b616dcc9a9e058ae4abfa3ce8fda099c2f504a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add Segment analytics for the upload metadata flow and extension check platform glue. Track document preview and metadata extraction lifecycle events (started, completed, failed) with `uploadFlowTrigger` for auto vs manual retry/rerun, plus `extractedImageCount` on successful previews when figure extraction ran. On upload confirm, emit checks analytics only for check services whose extensions register upload-confirmed events. Wire checks page viewed and `analyticsTrigger` passthrough for extension check actions via generic extension analytics catalogs.

- [#1006](https://github.com/curvenote/curvenote/pull/1006) [`d9bdaf3`](https://github.com/curvenote/curvenote/commit/d9bdaf35369c330ae230f32301670e569f7229f7) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rework the upload metadata-extract document preview. Surface manuscript files in a dedicated preview card with scroll-capped content, code-point-safe tab title truncation, and explicit loading, error, and empty states. Use a hybrid character-budget first-page truncation for non-paged ASTs (notably DOCX) so previews gather enough front matter without walking unbounded tiny nodes.

- [#1012](https://github.com/curvenote/curvenote/pull/1012) [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upload form polish: lay out upload check option cards in a single column below the `sm` breakpoint, and show the thumbnail row/grid layout toggle only when the gallery overflows in row mode.

- [#1006](https://github.com/curvenote/curvenote/pull/1006) [`d9bdaf3`](https://github.com/curvenote/curvenote/commit/d9bdaf35369c330ae230f32301670e569f7229f7) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve the upload metadata-extract workflow. Auto-trigger extraction on a fresh 0→N manuscript upload when work details are still empty, retry when the fetcher returns idle after upload, and expose re-run and clear controls on the metadata form. Keep the active preview tab aligned as files are added or removed, and streamline the metadata form card layout for the upload route.

- [#1021](https://github.com/curvenote/curvenote/pull/1021) [`fa99ddf`](https://github.com/curvenote/curvenote/commit/fa99ddf09b0ccee30ffcf64191865aace53731ad) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rename version-scoped document preview cache Object ids from `docx:preview:v3:` to `upload:preview:` (PDF and DOCX alike). Delete legacy `docx:preview:v3`, `docx:preview:v2`, and md5-only rows on confirm-work cleanup, draft work deletion, and preview artifact removal. When cloning a draft version, seed preview cache from legacy source rows when the new-prefix row is absent.

- [#1025](https://github.com/curvenote/curvenote/pull/1025) [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Gate the "Web Version Created" work timeline item (and its preview JWT) on `app:works:web-article-generation`, matching the scope that controls web converter dispatch.

- [#1009](https://github.com/curvenote/curvenote/pull/1009) [`a8a5f25`](https://github.com/curvenote/curvenote/commit/a8a5f2572865c1416fa7ab43e816d0f9fbe6f247) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Move checks dispatch from global `app:works:checks:dispatch` to per-work `work:checks:dispatch` for owners and contributors, grant all work roles `work:checks:read`, and gate checks UI visibility on `app:works:checks:feature`. Viewers can see check results and timelines but cannot run checks, retry failed runs, or trigger third-party report flows; platform routes reject dispatch intents without the work scope. Extension activity mounts receive `canDispatchChecks` and omit action paths for read-only users.

- [#1025](https://github.com/curvenote/curvenote/pull/1025) [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rename `app.webVersionPreviewUrl` to `app.workVersionPreviewUrl`. Hardcode preview JWT audiences (`scms-preview` for submissions, `scms-work-preview` for work versions) beside the existing scope constants in preview token minting.

- [#1008](https://github.com/curvenote/curvenote/pull/1008) [`99c891c`](https://github.com/curvenote/curvenote/commit/99c891ca8f404c800595fa0a0ccc2149a873bb46) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve work user access controls and scope consistency. Rename the work users read scope to `work:users:read`, grant viewers read access to the work users list, and gate the "Who can access this?" menu item on that scope. On the work users page, show role removal controls and the add-user form only for users with `work:users:update` (owners and system admins); contributors and viewers can still read the list to identify owners.

- [#1012](https://github.com/curvenote/curvenote/pull/1012) [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve the work checks page. Show `v{n}` version badges on timeline headers, latest-run card footers, and the Check Latest Version button; order check sections alphabetically by extension name; compute the latest version number in the loader so the CTA no longer falls back to `v0`; and tighten activity card padding. Add `sortExtensionCheckServicesByExtensionName` in core for stable section ordering.

- [#1010](https://github.com/curvenote/curvenote/pull/1010) [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve My Works listing metadata and timeline affordances. Broaden the activity pill to the latest work- or submission-level event, reorder the right column to date then activity then timeline (baseline-aligned and centered), show the timeline link only when a work has multiple versions, and add `v{n}` badges to the work-details version timeline headers. Includes an Activity `(work_id, date_created)` index for efficient listing queries.

- [#1027](https://github.com/curvenote/curvenote/pull/1027) [`32875f9`](https://github.com/curvenote/curvenote/commit/32875f964b4e3ce32c4a843ac062717777c2c67e) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add separate SYSTEM_SERVICE system role

- Updated dependencies [[`4a74c9e`](https://github.com/curvenote/curvenote/commit/4a74c9e3d116940fe5b277ca9c0c00c3985556d3), [`c5799cd`](https://github.com/curvenote/curvenote/commit/c5799cda9792c53edc7fed1945f6d833d186b3d1), [`dbd46ba`](https://github.com/curvenote/curvenote/commit/dbd46bad59784b91ce706f74bd6d16be9b26dda5), [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99), [`8fc27ba`](https://github.com/curvenote/curvenote/commit/8fc27ba2bb0f5af582e6a5aa79d592d833b15f78), [`b3f163e`](https://github.com/curvenote/curvenote/commit/b3f163e48e63f1da68a028387c84c345bc99fa1b), [`9b252f7`](https://github.com/curvenote/curvenote/commit/9b252f7246b13ccd6f39dd22e0e16da475c8272e), [`dbd46ba`](https://github.com/curvenote/curvenote/commit/dbd46bad59784b91ce706f74bd6d16be9b26dda5), [`86ba389`](https://github.com/curvenote/curvenote/commit/86ba3890e1921bfaa0eb39963d6c607f0358a90c), [`7c6db18`](https://github.com/curvenote/curvenote/commit/7c6db185b58ac0df272116169eb78b645e822136), [`24ddd4c`](https://github.com/curvenote/curvenote/commit/24ddd4c32ced773475965e60086e204b08b05395), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`4d4cdf9`](https://github.com/curvenote/curvenote/commit/4d4cdf9ba432cea9f5d8f6efc32dca4b1dde68fd), [`d9bdaf3`](https://github.com/curvenote/curvenote/commit/d9bdaf35369c330ae230f32301670e569f7229f7), [`4d4cdf9`](https://github.com/curvenote/curvenote/commit/4d4cdf9ba432cea9f5d8f6efc32dca4b1dde68fd), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`fa99ddf`](https://github.com/curvenote/curvenote/commit/fa99ddf09b0ccee30ffcf64191865aace53731ad), [`29275c0`](https://github.com/curvenote/curvenote/commit/29275c06b14df346ed903143f2dd8853e1a22256), [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912), [`a8a5f25`](https://github.com/curvenote/curvenote/commit/a8a5f2572865c1416fa7ab43e816d0f9fbe6f247), [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99), [`99c891c`](https://github.com/curvenote/curvenote/commit/99c891ca8f404c800595fa0a0ccc2149a873bb46), [`60d36e0`](https://github.com/curvenote/curvenote/commit/60d36e0cc769196b785ffea41f4e453f16a0a602), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912), [`32875f9`](https://github.com/curvenote/curvenote/commit/32875f964b4e3ce32c4a843ac062717777c2c67e)]:
  - @curvenote/scms-server@0.24.0
  - @curvenote/scms-core@0.24.0
  - @curvenote/scms-db@0.24.0
  - @curvenote/scms-sites-ext@0.24.0

## 0.23.0

### Minor Changes

- [#978](https://github.com/curvenote/curvenote/pull/978) [`c815443`](https://github.com/curvenote/curvenote/commit/c815443cda6ec2f0f6e9d2547f3c257d709b56ce) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a create-work flow registry with `WorkCreateOption`, metadata resolution, and a `CreateWorkDropdown` on My Works. Route create-new-version via extension handlers based on work metadata, and skip the upload redirect for draft PMC deposit routes in the works layout.

- [#982](https://github.com/curvenote/curvenote/pull/982) [`a01a2b6`](https://github.com/curvenote/curvenote/commit/a01a2b6b6063a494cd6e017290c02f5560ee8f8f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add cron-backed platform automation for scheduled jobs and check retries. This introduces CronJob schema and admin UI, scoped cron callback authentication, scheduled job promotion, cron-driven queue drain, queue pause/resume controls, CheckServiceRun retry columns, and related job-queue hardening for automated execution.

- [#980](https://github.com/curvenote/curvenote/pull/980) [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add scope-gated submit-to-site from the work details page. Users with `app:works:submit-to-site` can pick a work version and submit to an available SCMS site from the Submitted to bar; others see guidance with a link to contact support for early access.

- [#980](https://github.com/curvenote/curvenote/pull/980) [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Document extension `createWorkVersion` contains contract. Manual POST `/v1/works` defaults omitted `contains` to `["myst"]` on work and first version; site form versions store explicit `[]`.

### Patch Changes

- [#979](https://github.com/curvenote/curvenote/pull/979) [`cde3654`](https://github.com/curvenote/curvenote/commit/cde365407f69643c19c05e8b95078350f9abb4c5) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Hide DOI field in work details when unset (resolved from version or work-level DOI)

- [#977](https://github.com/curvenote/curvenote/pull/977) [`9848bab`](https://github.com/curvenote/curvenote/commit/9848bab45b66aeb61599c019e25803f504cb75d2) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Show latest check run summaries on the My Works listing and Work Timeline popover, and add an extension slot for compact work list check summary content.

- [#979](https://github.com/curvenote/curvenote/pull/979) [`cde3654`](https://github.com/curvenote/curvenote/commit/cde365407f69643c19c05e8b95078350f9abb4c5) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Hide license field in work details when undefined

- [#984](https://github.com/curvenote/curvenote/pull/984) [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Items relating to site submissions wiihtin the work item secondary navigation are not nested under a submissions expandable mentu item

- [#984](https://github.com/curvenote/curvenote/pull/984) [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Polish My Works check and submission badges: align work-list chip sizing, lighten site submission badge borders, tighten stacked checks timeline layout, and load the text-integrity design manifest from configured service status.

- Updated dependencies [[`c815443`](https://github.com/curvenote/curvenote/commit/c815443cda6ec2f0f6e9d2547f3c257d709b56ce), [`a01a2b6`](https://github.com/curvenote/curvenote/commit/a01a2b6b6063a494cd6e017290c02f5560ee8f8f), [`9848bab`](https://github.com/curvenote/curvenote/commit/9848bab45b66aeb61599c019e25803f504cb75d2), [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240)]:
  - @curvenote/scms-core@0.23.0
  - @curvenote/scms-server@0.23.0
  - @curvenote/scms-db@0.23.0
  - @curvenote/scms-sites-ext@0.23.0

## 0.22.2

### Patch Changes

- [#974](https://github.com/curvenote/curvenote/pull/974) [`7c1c787`](https://github.com/curvenote/curvenote/commit/7c1c78731d99f739dc0dda7bedeaea57eca1f2d2) Thanks [@github-actions](https://github.com/apps/github-actions)! - Show persisted work-version tags in the work details timeline instead of automatic sequential version badges.

- [#975](https://github.com/curvenote/curvenote/pull/975) [`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Give the public works listing/search endpoint (`/api/v1/sites/:siteName/works`)
  its own dedicated database connection pool so its heavy listing/search/count
  queries draw from a separate connection budget and cannot exhaust the shared
  app-wide pool (and vice versa). `scms-db` now exposes
  `getNamedLowLevelPrismaClient(name, …)` for per-name isolated clients/pools, and
  `scms-server` adds `getWorksListingPrismaClient()` which uses the same database
  and identical per-pool tuning as the default client. The whole endpoint path,
  including the shared subject lookups, is routed through the dedicated pool.

  Note: each named pool adds up to its own `max` connections to the backend, so
  the total connection budget is now the sum across pools — size accordingly
  against the database / pooler limits.

- [#975](https://github.com/curvenote/curvenote/pull/975) [`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a site/status-scoped `SubmissionSearch` projection for the public works
  listing free-text search. Searchable text (title, authors, DOI, affiliations)
  is `unaccent`-normalised and matched with Postgres full-text search plus a
  pg_trgm fuzzy fallback, scoped by `site_id`/`status` first so the expensive
  match runs only within a single site. Trigger-maintained from
  `SubmissionVersion`/`WorkVersion`/`Work`. The projection is the default search
  path; set `WORKS_SEARCH_PROJECTION_DISABLED=true` as a kill-switch to fall back
  to the legacy ILIKE path instantly without a redeploy.

  The rollout is split across three migrations so each step holds only a short
  lock: DDL (`…120000`), a separate idempotent backfill of existing rows
  (`…120050`), then the `CONCURRENTLY` GIN/btree indexes (`…120100`). If the
  backfill migration times out it can be completed manually via psql using the
  resumable, batched `prisma/scripts/backfill-submission-search.sql`, after which
  `prisma migrate resolve --applied …120050` lets the deploy continue to the
  indexes.

  The listing total now avoids the `Submission`/`SubmissionVersion` join count
  where possible: when search/subject already resolves an id set (and no
  collection/kind/date filter applies) the count is the id-set size, and an
  unfiltered browse count is served directly from the projection
  (`COUNT(DISTINCT submission_id)` via a new `(site_id, status, submission_id)`
  btree).

- Updated dependencies [[`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc), [`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc)]:
  - @curvenote/scms-db@0.22.2
  - @curvenote/scms-server@0.22.2
  - @curvenote/scms-sites-ext@0.22.2
  - @curvenote/scms-core@0.22.2

## 0.22.1

### Patch Changes

- [#971](https://github.com/curvenote/curvenote/pull/971) [`30620e8`](https://github.com/curvenote/curvenote/commit/30620e8d66a2c77d0792ca9dab3eeaebc1f226fc) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Switch to the version timeline in place of the versions table and activities listing

- [#969](https://github.com/curvenote/curvenote/pull/969) [`a6c0f96`](https://github.com/curvenote/curvenote/commit/a6c0f961c9df73d5135a14293b893d7bd812f673) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Added version chip to Version Timeline

- Updated dependencies [[`30620e8`](https://github.com/curvenote/curvenote/commit/30620e8d66a2c77d0792ca9dab3eeaebc1f226fc), [`ea5d68d`](https://github.com/curvenote/curvenote/commit/ea5d68df2ff79898db2e0feaea6c82788cf0bacb), [`8aede38`](https://github.com/curvenote/curvenote/commit/8aede38e3193b1b1664f402cdf8c4400e76ed944), [`2faf9f0`](https://github.com/curvenote/curvenote/commit/2faf9f02ef08f2e21542f7e88b1af2c4da8084a7), [`0e03393`](https://github.com/curvenote/curvenote/commit/0e03393d823fd60a244023c24f4f557e85a00b82), [`c58eaef`](https://github.com/curvenote/curvenote/commit/c58eaefad764aa995aaf46736241e6c46dc91d74)]:
  - @curvenote/scms-core@0.22.1
  - @curvenote/scms-sites-ext@0.22.1
  - @curvenote/scms-db@0.22.1
  - @curvenote/scms-server@0.22.1

## 0.22.0

### Patch Changes

- [#960](https://github.com/curvenote/curvenote/pull/960) [`b344f8b`](https://github.com/curvenote/curvenote/commit/b344f8b6ac8c9ea88fc48906f0774a5b4b979937) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Replace the internal job dispatch transport with **Supabase pgmq** as the single queue (no provider abstraction / mock queue): enqueue via `pgmq.send`, drain via `POST /v1/jobs/push-to-drain`. The enqueue wake is fired by Postgres itself — a `pg_net` `AFTER INSERT` trigger on `pgmq.q_job` calls push-to-drain — so the app does not self-call push-to-drain after enqueue; `pg_cron` remains the 30-second backup. Because the wake comes from the database, `"_JobQueueDrainConfig"` must be populated for jobs to drain promptly.

  Add pgmq **dead-lettering**: when a message's `read_ct` exceeds `MAX_JOB_QUEUE_DELIVERY_ATTEMPTS`, the drain archives it to `pgmq.a_job`, handles the terminal transport failure (including `JOB_FAILED_DEFAULT` cleanup when appropriate), and stops redelivering it, so a poison message can never block the queue.

  Add a **Queues** tab to the **System → Jobs** admin page (`/app/system/jobs?tab=queues`) to manage the drain config without raw SQL: save the drain endpoint, push `api.queueConsumerSecret` into `"_JobQueueDrainConfig"`, see whether the stored secret matches app-config, and view a live tail of pending/in-flight pgmq messages. Backed by `peekJobQueue()` and server helpers (`getJobQueueDrainStatus`, `setJobQueueDrainUrl`, `pushJobQueueDrainSecretFromConfig`, `getJobQueueTail`). The tab also gains a **Drain now** button that processes up to 10 messages in-process (bypassing the `pg_net`/HTTP wake) for manual backlog recovery and testing.

  The local-dev and test database seeds auto-populate `"_JobQueueDrainConfig"` from app-config (`api.url` + `api.queueConsumerSecret`), so `bun run dev:db:reset` / `bun run test:db:reset` no longer require a manual trip to the Queues tab after each reset. The seed realigns the stored secret with app-config while preserving any custom drain url.

  Local development runs the same pgmq + `pg_net` stack as staging/prod. The local Docker Postgres is built from `docker/postgres/Dockerfile` (postgres:16 + pgmq + pg_net + pg_cron), and the dev seed targets `api.tasksCallbackUrl` (`host.docker.internal`) so the `pg_net` enqueue-wake fired inside the container reaches the dev server on the host. The image binds the `pg_net` and `pg_cron` background workers to the `journals` db (`pg_net.database_name` / `cron.database_name`) — without this the workers attach to the default `postgres` db and silently never drain the `journals` queue. **Requires a one-time local rebuild:** `bun run db:rebuild` then `bun run dev:db:reset`.

  `send` honors the dispatch `idempotencyKey` (the `job_id`). Because pgmq has no native idempotency, it skips the enqueue when a message for the same job is already pending or in-flight in `pgmq.q_job`, serialized by a transaction-scoped advisory lock keyed on the job id. This prevents a retried enqueue (e.g. a client retry of `POST /v1/jobs` with the same `id`, where `ensureJobRow` already skipped the insert) from adding a second pgmq message and letting two drains run the same job concurrently.

- [#961](https://github.com/curvenote/curvenote/pull/961) [`30ddb2d`](https://github.com/curvenote/curvenote/commit/30ddb2defdf7cfc0075f764a954c41e17c7e1fc0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Preserve upload preview cache rows when persisting the durable thumbnail listing fails during confirm-work finalisation.

- Updated dependencies [[`5bf11b9`](https://github.com/curvenote/curvenote/commit/5bf11b9b65b9b623675994a73571b03fa2eeb945), [`1ca8aa0`](https://github.com/curvenote/curvenote/commit/1ca8aa083aad3aca0ac922c75dbaa994f2f4fbc9), [`30c5a87`](https://github.com/curvenote/curvenote/commit/30c5a87dc709d388ade8c01ecb6a5733076b4a6e), [`e8c6279`](https://github.com/curvenote/curvenote/commit/e8c6279b4fd9e194223ffae53b807efade98798d), [`b344f8b`](https://github.com/curvenote/curvenote/commit/b344f8b6ac8c9ea88fc48906f0774a5b4b979937)]:
  - @curvenote/scms-core@0.22.0
  - @curvenote/scms-server@0.22.0
  - @curvenote/scms-sites-ext@0.22.0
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
  - @curvenote/scms-sites-ext@0.21.0
  - @curvenote/scms-core@0.21.0
  - @curvenote/scms-db@0.21.0

## 0.20.2

### Patch Changes

- [#938](https://github.com/curvenote/curvenote/pull/938) [`f3f91b8`](https://github.com/curvenote/curvenote/commit/f3f91b80cde2486071abdc21f7f2cdd288526985) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extend free-text search on the public works listing (`GET /v1/sites/:siteName/works?q=...`) to match affiliation names from `WorkVersion.metadata['frontmatter.myst'].affiliations`.
  - **Index:** add `work_version_affiliations_search_text(metadata)` GIN trigram index on `WorkVersion` via `CREATE INDEX CONCURRENTLY` (large-table safe), extracting each affiliation's `name` (with `institution` fallback).
  - **Query:** add an `OR` branch to `dbSearchSubmissionIds` alongside existing title, author, and DOI predicates; omit the affiliation branch when every query token is a common boilerplate stopword (university, department, school, etc.).
  - **Tests:** integration coverage for Harvard/Wyss-style affiliation metadata; unit tests for the extractor and stopword gate.

  ***

- [#940](https://github.com/curvenote/curvenote/pull/940) [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Speed up site DOI resolution under load (`GET /v1/sites/:siteName/doi/:first/:second`).
  - **Query:** start from btree-backed `WorkVersion.doi` / `Work.doi` equality, join to published `SubmissionVersion` rows scoped by `site_id`, then hydrate the DTO by primary key — avoids Prisma `OR` duplicating `WorkVersion` joins and rooting the plan at `SubmissionVersion`.
  - **Index:** partial `(work_version_id, date_created DESC) WHERE status = 'PUBLISHED'` via `CREATE INDEX CONCURRENTLY` for the latest-published probe after DOI lookup.
  - **Index:** `WorkVersion.work_id` btree (`20260610160000`) so the Work-level DOI fallback probes versions by FK instead of seq-scanning the table.
  - **Query:** Work-level DOI branch uses `work_id IN (SELECT … FROM Work WHERE doi = ?)` so the planner can use `WorkVersion_work_id_idx`.

- [#943](https://github.com/curvenote/curvenote/pull/943) [`202f5b7`](https://github.com/curvenote/curvenote/commit/202f5b7a1b913e64e54e545099d2e1886032708a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sites UI improvements

- [#936](https://github.com/curvenote/curvenote/pull/936) [`dc9e4cd`](https://github.com/curvenote/curvenote/commit/dc9e4cded4d91502fa9a09e676adfe7f05655a2c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Speed up exact subject filtering on the public works listing (`GET /v1/sites/:siteName/works?subject=...`).
  - **Index:** add `work_version_subject_normalized(metadata)` expression index on `WorkVersion` via `CREATE INDEX CONCURRENTLY` (large-table safe) for case- and whitespace-insensitive equality on `metadata['frontmatter.myst'].subject`.
  - **Query:** rewrite `fetchSubmissionIdsBySubject` to start from matching work versions and join back through `SubmissionVersion` (status) to `Submission` (site), instead of scanning every submission on the site with an `EXISTS` subquery that evaluates JSON extraction per row.

- [#937](https://github.com/curvenote/curvenote/pull/937) [`45d6209`](https://github.com/curvenote/curvenote/commit/45d6209573a6e5c6c60d4312c1185585a0377c43) Thanks [@github-actions](https://github.com/apps/github-actions)! - Speed up free-text search on the public works listing (`GET /v1/sites/:siteName/works?q=...`).

  Rewrite `dbSearchSubmissionIds` to UNION single-field trigram probes on `WorkVersion` / `Work`, then join back to submissions by `site_id`, instead of a correlated `EXISTS` that looped once per submission on large sites.

  Replace Prisma `submission.count()` (correlated `EXISTS` + `COUNT(*)` subquery) with raw `COUNT(DISTINCT …)` over an inner join to `SubmissionVersion` for the listing `total` field.

- Updated dependencies [[`f3f91b8`](https://github.com/curvenote/curvenote/commit/f3f91b80cde2486071abdc21f7f2cdd288526985), [`bbdb72b`](https://github.com/curvenote/curvenote/commit/bbdb72b024095408a010b97172010ac45fecba36), [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda), [`202f5b7`](https://github.com/curvenote/curvenote/commit/202f5b7a1b913e64e54e545099d2e1886032708a), [`dc9e4cd`](https://github.com/curvenote/curvenote/commit/dc9e4cded4d91502fa9a09e676adfe7f05655a2c), [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda)]:
  - @curvenote/scms-server@0.20.2
  - @curvenote/scms-db@0.20.2
  - @curvenote/scms-core@0.20.2
  - @curvenote/scms-sites-ext@0.20.2

## 0.20.1

### Patch Changes

- [#895](https://github.com/curvenote/curvenote/pull/895) [`ca501fc`](https://github.com/curvenote/curvenote/commit/ca501fc7a5da98692d483db8a5bc98d6f50d4ea2) Thanks [@dependabot](https://github.com/apps/dependabot)! - Uniformly return version on public SiteWork endpoints

- [#926](https://github.com/curvenote/curvenote/pull/926) [`94e9078`](https://github.com/curvenote/curvenote/commit/94e90780c1bd5fdcff575f5c06bacfef4ef26a13) Thanks [@stevejpurves](https://github.com/stevejpurves)! - WorkVersion `subject` read from new frontmatter location

- [#932](https://github.com/curvenote/curvenote/pull/932) [`0594630`](https://github.com/curvenote/curvenote/commit/05946301f9dcf369cef12870ea79022aafb069a8) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upload form and flow improvements

- Updated dependencies [[`ca501fc`](https://github.com/curvenote/curvenote/commit/ca501fc7a5da98692d483db8a5bc98d6f50d4ea2), [`94e9078`](https://github.com/curvenote/curvenote/commit/94e90780c1bd5fdcff575f5c06bacfef4ef26a13), [`0594630`](https://github.com/curvenote/curvenote/commit/05946301f9dcf369cef12870ea79022aafb069a8), [`8cb7468`](https://github.com/curvenote/curvenote/commit/8cb74684248ba8ad05e8b15d455e475360bf5f89)]:
  - @curvenote/scms-server@0.20.1
  - @curvenote/common@0.6.1
  - @curvenote/scms-core@0.20.1
  - @curvenote/scms-sites-ext@0.20.1
  - @curvenote/check-definitions@0.16.3
  - @curvenote/cdn@0.6.1
  - @curvenote/scms-db@0.20.1

## 0.20.0

### Minor Changes

- [#920](https://github.com/curvenote/curvenote/pull/920) [`211c288`](https://github.com/curvenote/curvenote/commit/211c288d3b369b0713cd982735e20fea58c99f12) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `q`, `sort`, `from`, and `to` query params to the public works listing endpoint (`GET /v1/sites/:siteName/works`). `q` runs a case-insensitive substring search across each work version's title, authors, and DOI (backed by the existing pg_trgm indexes); `sort` toggles publication-date ordering (`published_desc` default / `published_asc`); `from`/`to` apply an inclusive `date_published` window. Pagination links now preserve these params.

### Patch Changes

- [#922](https://github.com/curvenote/curvenote/pull/922) [`3546673`](https://github.com/curvenote/curvenote/commit/3546673f19e16c07ac3f229bb5144b54ae9f5548) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Date picker improvements

- [#921](https://github.com/curvenote/curvenote/pull/921) [`260dfd7`](https://github.com/curvenote/curvenote/commit/260dfd72a767833a3c76b3b7b21b0f15b9f61568) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Optimise the site DOI endpoint (`GET /v1/sites/:site/doi/:first/:second`).
  - **Correctness:** the no-tag path is now scoped to the requesting site. Previously it resolved a DOI published on _any_ site, so a DOI could leak a work from a different site; it now 404s like the tag path.
  - **Indexes:** added btree indexes on `Work.doi`, `WorkVersion.doi`, and `SubmissionVersion.work_version_id` (the existing trigram GIN indexes only serve `LIKE`/search, and the FK was unindexed), so DOI equality lookups and the DOI→published-version join no longer sequential-scan.
  - **Query:** unified the tag and no-tag paths into a single `SubmissionVersion`-rooted lookup over a shared `where` builder, letting `ORDER BY date_created DESC` + `LIMIT 1` short-circuit at the first match.
  - **Payload:** a narrower select (`siteWorkDtoSelect`) drops the `submitted_by` → `User` join and the submission-version bookkeeping columns the DTO never reads; `formatSiteWorkDTO` now accepts the narrower `SiteWorkDtoInput` (existing callers pass a structural superset and are unaffected).
  - **Caching:** the route now sets Vercel cache headers — semi-static for successful lookups and a burst-protection preset for 404s — so the CDN absorbs repeat traffic (including DOI-scanner probes) instead of the origin/DB.

- Updated dependencies [[`93b9d35`](https://github.com/curvenote/curvenote/commit/93b9d35d3f9a33b97cbaca5ed6a86baa25ee54c4), [`3546673`](https://github.com/curvenote/curvenote/commit/3546673f19e16c07ac3f229bb5144b54ae9f5548), [`260dfd7`](https://github.com/curvenote/curvenote/commit/260dfd72a767833a3c76b3b7b21b0f15b9f61568), [`d3c9203`](https://github.com/curvenote/curvenote/commit/d3c92030cfd718b60d695f7510570a121819499c)]:
  - @curvenote/common@0.6.0
  - @curvenote/scms-server@0.20.0
  - @curvenote/scms-core@0.20.0
  - @curvenote/scms-sites-ext@0.20.0
  - @curvenote/scms-db@0.20.0
  - @curvenote/cdn@0.6.0
  - @curvenote/check-definitions@0.16.2

## 0.18.2

### Patch Changes

- [#913](https://github.com/curvenote/curvenote/pull/913) [`9f151e3`](https://github.com/curvenote/curvenote/commit/9f151e3309f2e87be3e3f78109918c0be64b13ed) Thanks [@fwkoch](https://github.com/fwkoch)! - Increase work title length

- [#915](https://github.com/curvenote/curvenote/pull/915) [`f7a1741`](https://github.com/curvenote/curvenote/commit/f7a1741c0a6061fae719c6b6dc5808ebf7bbff1f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Site service account beta

- [#914](https://github.com/curvenote/curvenote/pull/914) [`b83e516`](https://github.com/curvenote/curvenote/commit/b83e516d5a41f81ddb5ee68d9b03503c48b64c23) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Search, filter and sort on the submissions listing

- [#910](https://github.com/curvenote/curvenote/pull/910) [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improvements to HMR/DX

- [#915](https://github.com/curvenote/curvenote/pull/915) [`f7a1741`](https://github.com/curvenote/curvenote/commit/f7a1741c0a6061fae719c6b6dc5808ebf7bbff1f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sites filter

- [#910](https://github.com/curvenote/curvenote/pull/910) [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rework of submissions listing for better performance over large listings

- Updated dependencies [[`f7a1741`](https://github.com/curvenote/curvenote/commit/f7a1741c0a6061fae719c6b6dc5808ebf7bbff1f), [`b83e516`](https://github.com/curvenote/curvenote/commit/b83e516d5a41f81ddb5ee68d9b03503c48b64c23), [`b92ffac`](https://github.com/curvenote/curvenote/commit/b92ffac686c8ed0fe4eb79101fbae4259e843d94), [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df), [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df)]:
  - @curvenote/scms-server@0.19.1
  - @curvenote/scms-core@0.19.1
  - @curvenote/scms-sites-ext@0.19.1
  - @curvenote/scms-db@0.19.1

## 0.18.1

### Patch Changes

- [#904](https://github.com/curvenote/curvenote/pull/904) [`64a3746`](https://github.com/curvenote/curvenote/commit/64a37464b4883123090e4310c5d6e2a6c69c36b8) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Significant overhaul of the sites UI, and data access patterns. Remove the sites inbox and added a placeholder pending new UI/UX.

- [#908](https://github.com/curvenote/curvenote/pull/908) [`6a2db33`](https://github.com/curvenote/curvenote/commit/6a2db33c8e52dc12b558e492ce69faa21e160679) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Enforce strict paginaton on v1/sites/{site}/works route

- [#902](https://github.com/curvenote/curvenote/pull/902) [`e3070f2`](https://github.com/curvenote/curvenote/commit/e3070f2cf1a661a23481ab3183e4e8415eda065e) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Minimise db returns bu explicit minimal selects

- Updated dependencies [[`64a3746`](https://github.com/curvenote/curvenote/commit/64a37464b4883123090e4310c5d6e2a6c69c36b8), [`b21ff7d`](https://github.com/curvenote/curvenote/commit/b21ff7d0970dd4b5e5fba64278a014ebdeb39b8f), [`03834a3`](https://github.com/curvenote/curvenote/commit/03834a326320818fdc071bc0d4ef1e853038f441), [`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3), [`3439f63`](https://github.com/curvenote/curvenote/commit/3439f63cb5ae73ee8ac7b7f7c5d8c03783cd34af), [`d9cf56a`](https://github.com/curvenote/curvenote/commit/d9cf56a8c9a40c0d70b56c46e67cde8c91e55714), [`e3070f2`](https://github.com/curvenote/curvenote/commit/e3070f2cf1a661a23481ab3183e4e8415eda065e)]:
  - @curvenote/scms-sites-ext@0.19.0
  - @curvenote/scms-server@0.19.0
  - @curvenote/scms-core@0.19.0
  - @curvenote/common@0.5.1
  - @curvenote/check-definitions@0.16.1
  - @curvenote/cdn@0.5.1
  - @curvenote/scms-db@0.19.0

## 0.18.0

### Minor Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Introduce `IStorageProvider` with GCS, Azure Blob, and S3 implementations; refactor storage backend and uploads; signed uploads expose `protocol` (`gcs-resumable` | `put`) for browser, tasks, and CLI; add `api.storage` config (legacy GCS keyfile still supported).

### Patch Changes

- [#891](https://github.com/curvenote/curvenote/pull/891) [`3e4de74`](https://github.com/curvenote/curvenote/commit/3e4de74556aaacbec9908bc05eb27d6323261e9f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - By default, draft submissions are not listed

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Works register CLI path and related API routes/loaders; submission listing and version flows; site advanced settings for service accounts and personal access tokens.

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`3e4de74`](https://github.com/curvenote/curvenote/commit/3e4de74556aaacbec9908bc05eb27d6323261e9f), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/check-definitions@0.16.0
  - @curvenote/blocks@1.6.3
  - @curvenote/common@0.5.0
  - @curvenote/cdn@0.5.0
  - @curvenote/scms-core@0.18.0
  - @curvenote/scms-server@0.18.0
  - @curvenote/scms-db@0.18.0
  - @curvenote/scms-sites-ext@0.18.0

## 0.17.1

### Patch Changes

- Updated dependencies [[`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0)]:
  - @curvenote/scms-core@0.17.1
  - @curvenote/cdn@0.4.3
  - @curvenote/scms-sites-ext@0.17.1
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

- Updated dependencies [[`8e59ea2`](https://github.com/curvenote/curvenote/commit/8e59ea2a96d2512619a5628aacb62fb7a05fd7fd), [`a385414`](https://github.com/curvenote/curvenote/commit/a385414be7c8985c5b393cf5d509bbcf73f1097e), [`8e59ea2`](https://github.com/curvenote/curvenote/commit/8e59ea2a96d2512619a5628aacb62fb7a05fd7fd), [`47bd2a2`](https://github.com/curvenote/curvenote/commit/47bd2a24fb02cd16264263f97aeb34f32586df89)]:
  - @curvenote/scms-server@0.17.0
  - @curvenote/scms-sites-ext@0.17.0
  - @curvenote/scms-core@0.17.0
  - @curvenote/scms-db@0.17.0

## 0.16.3

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.15.1
  - @curvenote/scms-sites-ext@0.16.3
  - @curvenote/scms-core@0.16.3
  - @curvenote/scms-server@0.16.3
  - @curvenote/scms-db@0.16.3

## 0.16.2

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`026be1d`](https://github.com/curvenote/curvenote/commit/026be1d82b01d1621ab9fb9b4b49eee572c80876) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Update text on uploads page and make header configurable

- [#830](https://github.com/curvenote/curvenote/pull/830) [`d3978f1`](https://github.com/curvenote/curvenote/commit/d3978f16d4b0a839fa3476eec2b90ff2543b01f9) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removed the `pages` configuration options in favor of a `stringReplacement` dict for term replacement that can work with other dynamic content changes in the client more easily

- Updated dependencies [[`05f08a7`](https://github.com/curvenote/curvenote/commit/05f08a7606a53b2ee10e48b131177f0015c4f5c6), [`d3978f1`](https://github.com/curvenote/curvenote/commit/d3978f16d4b0a839fa3476eec2b90ff2543b01f9)]:
  - @curvenote/scms-sites-ext@0.16.2
  - @curvenote/scms-server@0.16.2
  - @curvenote/scms-core@0.16.2
  - @curvenote/check-definitions@0.1.3
  - @curvenote/scms-db@0.16.2

## 0.16.1

### Patch Changes

- [#866](https://github.com/curvenote/curvenote/pull/866) [`06b4530`](https://github.com/curvenote/curvenote/commit/06b4530d9b105f8419c957bebccbda5a4ee30002) Thanks [@stevejpurves](https://github.com/stevejpurves)! - System admin can set users to anonymous via the UI. Added confirmation dialogs for changes to sensitive roles.

- [#868](https://github.com/curvenote/curvenote/pull/868) [`cb2bd34`](https://github.com/curvenote/curvenote/commit/cb2bd348a95271abc22fc381277b6b4c3cb0e331) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extended system/design page and provided an interface point for extensions to export design components, sinplifying extension development, testing and review

- Updated dependencies [[`cb2bd34`](https://github.com/curvenote/curvenote/commit/cb2bd348a95271abc22fc381277b6b4c3cb0e331)]:
  - @curvenote/scms-core@0.16.1
  - @curvenote/scms-sites-ext@0.16.1
  - @curvenote/scms-server@0.16.1
  - @curvenote/scms-db@0.16.1

## 0.16.0

### Minor Changes

- [#849](https://github.com/curvenote/curvenote/pull/849) [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding the `checks-relay` service and it's supporting packages

- [#859](https://github.com/curvenote/curvenote/pull/859) [`087bb79`](https://github.com/curvenote/curvenote/commit/087bb79435b44d4d166cd8f9904d98845e564adf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Moving system roles to the database and enabling system admins to update these dynamically. This is a step towards integrating roless into a single consistent RBAC patterns, although further change will be required this step enables manual maigrations and role level feature flag implementation accross all user accounts

### Patch Changes

- [#842](https://github.com/curvenote/curvenote/pull/842) [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Suppress server `Context.trackEvent` for browser GET/HEAD data loads (`Sec-Fetch-Dest: empty`), including React Router single-fetch revalidation and polling-style fetches. Add `EventOptions.forceTrackPolls` to opt back in. Rely on the shared guard from the work layout loader instead of a route-local check.

- [#861](https://github.com/curvenote/curvenote/pull/861) [`a11ab4f`](https://github.com/curvenote/curvenote/commit/a11ab4f3c17518899903d86afa1536b005843d43) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve works /check page UI and wiring to check service extensions

- [#856](https://github.com/curvenote/curvenote/pull/856) [`fa79c02`](https://github.com/curvenote/curvenote/commit/fa79c02ccaf041ab9703638ae6a85e1ec878dfd7) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix page width containment regression in `MainWrapper`. Restores flex-child width clamping by adding `min-w-0`, so wide descendant content no longer overflows the main column and blows out the layout when the primary and secondary navs are shown. This preserves the previous behaviour without reintroducing `overflow-hidden`, keeping sticky/overflowing children visible.

- [#841](https://github.com/curvenote/curvenote/pull/841) [`bee3418`](https://github.com/curvenote/curvenote/commit/bee3418d23a820b9d2343fd43332cf19fc71c245) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a loopback job for pubsub and dispatch system testing

- [#860](https://github.com/curvenote/curvenote/pull/860) [`8d52b54`](https://github.com/curvenote/curvenote/commit/8d52b5486dda7e70cbe65d6e4d68e9186d10907f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Exposing global / top level works scopes on system roles UI

- [#842](https://github.com/curvenote/curvenote/pull/842) [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Adding defensive early rejection and 404 caching on key routes

- [#850](https://github.com/curvenote/curvenote/pull/850) [`a3123a4`](https://github.com/curvenote/curvenote/commit/a3123a4efd088d78c28a5a10bbd1f6fb35aca76d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removing block out div on mobile navigation drawer

- [#853](https://github.com/curvenote/curvenote/pull/853) [`8beebc6`](https://github.com/curvenote/curvenote/commit/8beebc6f48492661fa8585cf3f1f1a9f3d5c81ec) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Restrict iframes and add CSP in report mode

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix `withAppScopedContext` silently redirecting instead of throwing 401 when `{ redirect: true }` is not set.

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix infinite redirect loop at `/app/settings` for users with `app:settings:read` but no sub-scopes. The `/app/settings` loader previously redirected unconditionally to `/app/settings/account`, which in turn redirected to `/app` when the user lacked `app:settings:account:read`; `/app` then redirected back to `/app/settings` via the default-route resolver. The loader now redirects to the first settings sub-page the user can actually access (using the same menu builder the secondary nav uses) and falls through to an inline "no settings available" placeholder when no sub-page is reachable.

- [#842](https://github.com/curvenote/curvenote/pull/842) [`1828a5a`](https://github.com/curvenote/curvenote/commit/1828a5a9c59cc081062105a8ef5836a75e9e4b63) Thanks [@github-actions](https://github.com/apps/github-actions)! - Titles for videos are optional

- [#860](https://github.com/curvenote/curvenote/pull/860) [`8d52b54`](https://github.com/curvenote/curvenote/commit/8d52b5486dda7e70cbe65d6e4d68e9186d10907f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Scope structure and enforcement changes around works

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding finer grains scopes to scms app

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Allow extensions to expose defined scopes over ServerExtension interface

- Updated dependencies [[`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`a11ab4f`](https://github.com/curvenote/curvenote/commit/a11ab4f3c17518899903d86afa1536b005843d43), [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`fa79c02`](https://github.com/curvenote/curvenote/commit/fa79c02ccaf041ab9703638ae6a85e1ec878dfd7), [`6f63f5e`](https://github.com/curvenote/curvenote/commit/6f63f5ec90252a871aa850d1393526692af20c9a), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236), [`bee3418`](https://github.com/curvenote/curvenote/commit/bee3418d23a820b9d2343fd43332cf19fc71c245), [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a), [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`a3123a4`](https://github.com/curvenote/curvenote/commit/a3123a4efd088d78c28a5a10bbd1f6fb35aca76d), [`8beebc6`](https://github.com/curvenote/curvenote/commit/8beebc6f48492661fa8585cf3f1f1a9f3d5c81ec), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236), [`087bb79`](https://github.com/curvenote/curvenote/commit/087bb79435b44d4d166cd8f9904d98845e564adf), [`1828a5a`](https://github.com/curvenote/curvenote/commit/1828a5a9c59cc081062105a8ef5836a75e9e4b63), [`8d52b54`](https://github.com/curvenote/curvenote/commit/8d52b5486dda7e70cbe65d6e4d68e9186d10907f), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236)]:
  - @curvenote/scms-core@0.16.0
  - @curvenote/scms-server@0.16.0
  - @curvenote/scms-sites-ext@0.16.0
  - @curvenote/scms-db@0.16.0

## 0.15.6

### Patch Changes

- [`26a0cf2`](https://github.com/curvenote/curvenote/commit/26a0cf21061b72c8544efcad4add5d8c4f95a309) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Added dispatch endpoints and reorganised backend job handling code

- [#836](https://github.com/curvenote/curvenote/pull/836) [`f9911d7`](https://github.com/curvenote/curvenote/commit/f9911d7a6fac6669d76e46850f2529d4e3280cbe) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add dispatch endpoints and setup for pubsub

- Updated dependencies [[`26a0cf2`](https://github.com/curvenote/curvenote/commit/26a0cf21061b72c8544efcad4add5d8c4f95a309), [`f9911d7`](https://github.com/curvenote/curvenote/commit/f9911d7a6fac6669d76e46850f2529d4e3280cbe)]:
  - @curvenote/scms-server@0.15.6
  - @curvenote/scms-sites-ext@0.15.6
  - @curvenote/scms-core@0.15.6
  - @curvenote/scms-db@0.15.6

## 0.15.5

### Patch Changes

- [#803](https://github.com/curvenote/curvenote/pull/803) [`44a17d3`](https://github.com/curvenote/curvenote/commit/44a17d3e8c7483e8048fe4668cb5c6ef79fe6d67) Thanks [@stevejpurves](https://github.com/stevejpurves)! - clean up experimental works routes

- [#828](https://github.com/curvenote/curvenote/pull/828) [`3f9d0ae`](https://github.com/curvenote/curvenote/commit/3f9d0aebde855ab9df12e020f12f01b16a52928d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improving the package sent with the analytics.identify call to include roles and scopes. Updating the user via identify when the user's settigns are changed by the platform administrator

- [#831](https://github.com/curvenote/curvenote/pull/831) [`010d781`](https://github.com/curvenote/curvenote/commit/010d7818a46e7265b47ca1959154901ccc79549c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Moving schemas to central location

- [#814](https://github.com/curvenote/curvenote/pull/814) [`a350156`](https://github.com/curvenote/curvenote/commit/a35015615fa37b752938ea93e02a066584740414) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding BlueSky auth provider

- [#803](https://github.com/curvenote/curvenote/pull/803) [`3025543`](https://github.com/curvenote/curvenote/commit/302554357f2233caad98fd9d28dfe7cad82397e1) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improving links in all slack messages

- Updated dependencies [[`3f9d0ae`](https://github.com/curvenote/curvenote/commit/3f9d0aebde855ab9df12e020f12f01b16a52928d), [`010d781`](https://github.com/curvenote/curvenote/commit/010d7818a46e7265b47ca1959154901ccc79549c), [`a350156`](https://github.com/curvenote/curvenote/commit/a35015615fa37b752938ea93e02a066584740414), [`3025543`](https://github.com/curvenote/curvenote/commit/302554357f2233caad98fd9d28dfe7cad82397e1)]:
  - @curvenote/scms-server@0.15.5
  - @curvenote/scms-core@0.15.5
  - @curvenote/scms-sites-ext@0.15.5
  - @curvenote/scms-db@0.15.5

## 0.15.4

### Patch Changes

- [#825](https://github.com/curvenote/curvenote/pull/825) [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Surface inbound email processing errors and warnings

- [#825](https://github.com/curvenote/curvenote/pull/825) [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improving content in slack pings to include clickable links

- [#825](https://github.com/curvenote/curvenote/pull/825) [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Show html message bodies for outgoing emails

- Updated dependencies [[`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34), [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34), [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34), [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34)]:
  - @curvenote/scms-server@0.15.4
  - @curvenote/scms-sites-ext@0.15.4
  - @curvenote/scms-core@0.15.4
  - @curvenote/scms-db@0.15.4

## 0.15.3

### Patch Changes

- [#821](https://github.com/curvenote/curvenote/pull/821) [`76f89a2`](https://github.com/curvenote/curvenote/commit/76f89a2873982f7a82a75978068ab4886440f962) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add caching headers to endpoints affected by burt traffic

- [#823](https://github.com/curvenote/curvenote/pull/823) [`2c4308c`](https://github.com/curvenote/curvenote/commit/2c4308c5e40da28044f7528728a09804b4cff166) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Return min client version in v1/config

- Updated dependencies [[`2c4308c`](https://github.com/curvenote/curvenote/commit/2c4308c5e40da28044f7528728a09804b4cff166), [`6d5955f`](https://github.com/curvenote/curvenote/commit/6d5955f55f20b306703d0a387ae930c9a3c19a69)]:
  - @curvenote/scms-server@0.15.3
  - @curvenote/scms-sites-ext@0.15.3
  - @curvenote/scms-core@0.15.3
  - @curvenote/scms-db@0.15.3

## 0.15.2

### Patch Changes

- [#815](https://github.com/curvenote/curvenote/pull/815) [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1) Thanks [@fwkoch](https://github.com/fwkoch)! - Improve account linking toasts

- [#815](https://github.com/curvenote/curvenote/pull/815) [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1) Thanks [@fwkoch](https://github.com/fwkoch)! - Invalidate oauth2 cookies

- [#817](https://github.com/curvenote/curvenote/pull/817) [`f1b4256`](https://github.com/curvenote/curvenote/commit/f1b425684e1f7c8d59c8a584dffe0be562447e6d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Setup feature flag for prototype checks features

- Updated dependencies [[`0549478`](https://github.com/curvenote/curvenote/commit/0549478873a8ba42f31fda6a013b63c0c156169d), [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1), [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1), [`f1b4256`](https://github.com/curvenote/curvenote/commit/f1b425684e1f7c8d59c8a584dffe0be562447e6d)]:
  - @curvenote/scms-core@0.15.2
  - @curvenote/scms-server@0.15.2
  - @curvenote/scms-sites-ext@0.15.2
  - @curvenote/scms-db@0.15.2

## 0.15.1

### Patch Changes

- [#807](https://github.com/curvenote/curvenote/pull/807) [`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297) Thanks [@fwkoch](https://github.com/fwkoch)! - Linking/unlinking toasts

- [#807](https://github.com/curvenote/curvenote/pull/807) [`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297) Thanks [@fwkoch](https://github.com/fwkoch)! - Allow old token issuers

- Updated dependencies [[`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297), [`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297)]:
  - @curvenote/scms-server@0.15.1
  - @curvenote/scms-core@0.15.1
  - @curvenote/scms-sites-ext@0.15.1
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

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - Adding a github oauth2 auth module

- [#794](https://github.com/curvenote/curvenote/pull/794) [`de4b1dd`](https://github.com/curvenote/curvenote/commit/de4b1ddb60a7bc21e500cb6678cee00c0ff5352c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Additional filtering and debug feaures for MyWorks

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - Add editor account creation on signup

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - New version timeline and updates work details page

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - New form UI

- Updated dependencies [[`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72)]:
  - @curvenote/scms-db@0.15.0
  - @curvenote/scms-server@0.15.0
  - @curvenote/scms-core@0.15.0
  - @curvenote/scms-sites-ext@0.15.0
  - @curvenote/common@0.4.0
  - @curvenote/cdn@0.4.0

## 0.14.4

### Patch Changes

- [#791](https://github.com/curvenote/curvenote/pull/791) [`8102142`](https://github.com/curvenote/curvenote/commit/810214283496689c5e13aba206ec41a7e7b6fa42) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Do not show draft works or works/workVersions that have submissions with only DRAFT status
  Do not show submissions/submissionVersions with DRAFT status

- [#775](https://github.com/curvenote/curvenote/pull/775) [`6c9f095`](https://github.com/curvenote/curvenote/commit/6c9f0954ef2056e316eb960dec2f85d38ab5a865) Thanks [@fwkoch](https://github.com/fwkoch)! - Add early access CTA for works upload

- Updated dependencies []:
  - @curvenote/scms-core@0.14.4
  - @curvenote/scms-server@0.14.4
  - @curvenote/scms-db@0.14.4
  - @curvenote/scms-sites-ext@0.14.4

## 0.14.3

### Patch Changes

- Updated dependencies [[`34afcc7`](https://github.com/curvenote/curvenote/commit/34afcc7dd6b165f50b0e956b75230dfc1c03e998)]:
  - @curvenote/scms-sites-ext@0.14.3
  - @curvenote/scms-core@0.14.3
  - @curvenote/scms-db@0.14.3
  - @curvenote/scms-server@0.14.3

## 0.14.2

### Patch Changes

- [#784](https://github.com/curvenote/curvenote/pull/784) [`ac62dd3`](https://github.com/curvenote/curvenote/commit/ac62dd3ea84be2609acef0519ea2ba8080a2533c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Make the "Analytics Events" page available to platform administrators

- Updated dependencies [[`ac62dd3`](https://github.com/curvenote/curvenote/commit/ac62dd3ea84be2609acef0519ea2ba8080a2533c), [`cced401`](https://github.com/curvenote/curvenote/commit/cced40124322a6c92de1783824cb213e8251c809), [`534825a`](https://github.com/curvenote/curvenote/commit/534825aef6a58ea34d012cc318fcb84057afb649)]:
  - @curvenote/scms-core@0.14.2
  - @curvenote/scms-sites-ext@0.14.2
  - @curvenote/scms-server@0.14.2
  - @curvenote/scms-db@0.14.2

## 0.14.1

### Patch Changes

- [#778](https://github.com/curvenote/curvenote/pull/778) [`89be77d`](https://github.com/curvenote/curvenote/commit/89be77de9d7a3fd47618d24393cd23ff98423aa1) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Simplified the magic link functionality

- [#773](https://github.com/curvenote/curvenote/pull/773) [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix to ensure that the `task` flag in extension's configurations is honored on the dashboard

- [#773](https://github.com/curvenote/curvenote/pull/773) [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extend the ExtensionTask interfaces include optional scopes. Implement a function that can retreive available scoped tasks based on app configuration and current user scopes

- [#777](https://github.com/curvenote/curvenote/pull/777) [`5e288f6`](https://github.com/curvenote/curvenote/commit/5e288f60e542aaf07b6823380199503f14e0e025) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improvements to loading bar navigation

- Updated dependencies [[`14db863`](https://github.com/curvenote/curvenote/commit/14db86352774df714a757b79be6b14491aaf4f5a), [`89be77d`](https://github.com/curvenote/curvenote/commit/89be77de9d7a3fd47618d24393cd23ff98423aa1), [`d03740b`](https://github.com/curvenote/curvenote/commit/d03740b7eafaa0d457d71c2ab2c019ff27624090), [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4), [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4), [`5e288f6`](https://github.com/curvenote/curvenote/commit/5e288f60e542aaf07b6823380199503f14e0e025)]:
  - @curvenote/scms-core@0.14.1
  - @curvenote/scms-server@0.14.1
  - @curvenote/scms-sites-ext@0.14.1
  - @curvenote/scms-db@0.14.1

## 0.14.0

### Minor Changes

- [#769](https://github.com/curvenote/curvenote/pull/769) [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upgrade to Prisma ORM v7

### Patch Changes

- [#767](https://github.com/curvenote/curvenote/pull/767) [`198d139`](https://github.com/curvenote/curvenote/commit/198d1393790a2a259d4c27036611f1117a2bdc94) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removed unused PageFrameProvider and simplified PageFrameProps. PageFrame and FrameHeader are not configurable from `.app-config.yml#app.pages` where configuration setting will override local props.

- [#769](https://github.com/curvenote/curvenote/pull/769) [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extending app-config.schema to allow database DB certificate to be specified, prisma client functions now accept this string as an optional argument

- Updated dependencies [[`198d139`](https://github.com/curvenote/curvenote/commit/198d1393790a2a259d4c27036611f1117a2bdc94), [`97e5053`](https://github.com/curvenote/curvenote/commit/97e505314971983fe3a4d8c2c5844c7f29bfbed3), [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0), [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0)]:
  - @curvenote/scms-core@0.14.0
  - @curvenote/scms-server@0.14.0
  - @curvenote/scms-db@0.14.0
  - @curvenote/scms-sites-ext@0.14.0

## 0.13.2

### Patch Changes

- [#764](https://github.com/curvenote/curvenote/pull/764) [`84fbc25`](https://github.com/curvenote/curvenote/commit/84fbc25be6b3b4aab07edb40ebf7a7dfa186c3ba) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Outbound emails not logged as messages and introducing `$schema`s for JSON fields on the `Message` table entries

- [#766](https://github.com/curvenote/curvenote/pull/766) [`33f29c6`](https://github.com/curvenote/curvenote/commit/33f29c6841b1943a8780dde2de1306973db9b79a) Thanks [@github-actions](https://github.com/apps/github-actions)! - Added a configuration "Help" menu item to the primary navigation bar

- Updated dependencies [[`b423ca5`](https://github.com/curvenote/curvenote/commit/b423ca58429a279ce2589038d9fb5ae314893461), [`84fbc25`](https://github.com/curvenote/curvenote/commit/84fbc25be6b3b4aab07edb40ebf7a7dfa186c3ba), [`33f29c6`](https://github.com/curvenote/curvenote/commit/33f29c6841b1943a8780dde2de1306973db9b79a)]:
  - @curvenote/scms-core@0.13.2
  - @curvenote/scms-server@0.13.2
  - @curvenote/scms-sites-ext@0.0.2
