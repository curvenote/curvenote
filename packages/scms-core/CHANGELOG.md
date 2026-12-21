# @curvenote/scms-core

## 0.39.0

### Minor Changes

- Thanks [@jarnett93](https://github.com/jarnett93)! - A site's Users & Access page has the new design: people in a table with search, a role filter, roles changed in place, people added several at a time, and changes undone from a notice. Member shows as Site Editor, and a site keeps at least one Admin. The service account has its own tab, built like API tokens: tokens expire by default, and each `site.serviceAccount.*` scope is enforced by its own action. The token table and dialogs are shared from `@curvenote/scms-core` (`userTokens`).

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's buttons are the design library's Button. `ui.Button` and `ui.buttonVariants` come from `@curvenote/design/button`. A busy button is a disabled `ui.Button` with `<Spinner data-icon="inline-start" />` (from `@curvenote/design/spinner`) inside. The `action` variant becomes `outline`, the round 40px `icon` size becomes `icon-lg` with `rounded-full`, and the `tiny` size becomes `xs`. `ui.StatefulButton`, the `action` variant and the `tiny` size still work but are deprecated: they will be removed in a later release.

  System > Design has a Library tab that shows the design library's Button in every variant, size and state.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS dialogs are the design library's: 384px wide by default, the footer on a gray band, and a long one scrolls inside so it fits the window. Tall dialogs that scrolled a lot become sheets: `ui.SimpleDialog` takes `layout="sheet"`. Wide ones stay dialogs: `variant="wide"` is the library's widest dialog, 512px. Register DOI opens beside the page, from the new `ui.Sheet` (`SheetBody` scrolls, `SheetActions` is a dialog-style footer). Short wide ones (resume drafts, manage slugs) stay centered dialogs, 512px wide. `@curvenote/design` exports `./dialog` and `./sheet`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's badges, inputs, selects, checkboxes, radios, switches, textareas, labels and date picker come from `@curvenote/design`, which exports each of them on its own path (`@curvenote/design/badge`). Badges take the library's names (`warning` is `orange`, `success` is `green`, `neutral` is `secondary`, `primary` is `blue`, `outline-muted` is `outline`, `mono-light` is `ghost`, `mono-dark` is `default`) and its one size. The old names, `ui.BadgeSize` and the badge `size` prop still work but are deprecated: they will be removed in a later release. `ui.TextField` keeps its name and is built from the library's Field parts. The calendar moves to react-day-picker 9: `ui.pastDateCalendarBounds` returns `startMonth` and `endMonth`, and the caption layout is `dropdown`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's menus, tooltips, popovers, hover cards, toasts, alerts, cards, tabs, accordion, pagination, avatars and toggles come from `@curvenote/design`. Screens keep their `ui.*` names. Tooltips and hover cards keep their 800 ms delay, toasts stay in the bottom-right corner, and `SimpleAlert` and the toast helpers keep their API, built from the library's `Alert` and typed toasts. `TooltipArrow`, `HoverCardArrow` and the accordion trigger's `showChevron` and `chevronSize` are gone, and `PopoverArrow` draws nothing: the library's tooltip draws its own arrow, and its popovers and hover cards have none. `CardTitle` is still a level-3 heading, and `ToggleGroup` items stay joined (`spacing` 0).

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A deployment can name a theme with `app.branding.theme`, where the build includes one. Unset, the SCMS keeps its own look. The SCMS's fonts now come from the theme's `--cn-font-sans` and `--cn-font-heading`, with Roboto when no theme sets them.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System → Database, a new read-only page for system administrators: whether this server's connection to the database is encrypted and verified, the certificate the database presented, and the CA, `sslmode` and `uselibpqcompat` the app is configured with. `@curvenote/scms-db` exports `checkDatabaseTls`, which reads the TLS state of a connection from the pool the app already uses. The page asks for the new `system:database:read` scope, which ADMIN holds by default; the migration `20261211120000_database_scope` grants it on existing databases, so a deploy must apply migrations for an administrator to keep seeing the System menu item.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS listings take their search bar, filters and pagination from the design library: one Filter button at the end of the search opens every filter, the search is the library's input group, and pagination reads "Showing 1 to 20 of 54". scms-core adds `ListingFilter` and `ListingSortableHead` for the areas' tables, and imports the library directly instead of through new `ui` re-exports.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Core imports Accordion, Avatar, Calendar, Checkbox, Empty, Input, Label, Popover, RadioGroup, Spinner, Switch, Tabs, Textarea and Toggle from `@curvenote/design/<name>` instead of scms-core's `ui`. scms-core's `ui` no longer exports Avatar, Calendar, Empty, RadioGroup, Spinner or Toggle: import them from `@curvenote/design`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `/login` now has designs: the SCMS works out the sign-in state and a design draws the page and lays out its own buttons. The new Core design, the plain sign-in for Curvenote's open core (Curvenote logo, "Welcome to Curvenote", a "Continue with …" button per provider, email behind its own button, Curvenote's terms, black and white in light and dark), is the default; `classic` keeps the previous page: a deployment that should keep its own logo, title and splash on `/login` sets `app.branding.signIn.design: classic` when it upgrades. Extensions can supply more designs through `getSignInDesigns` (a design receives the `SignInState` and draws providers with `ProviderLoginUI`), picked with `app.branding.signIn.design`. With no `app.signin.mode`, every provider that allows sign-in now shows, and a sign-in error shows above the form as well as in a toast. Each provider's `LoginUI` takes a `button`, and the email and password forms take `fields`, so a design can draw its own buttons while the LoginUI keeps the sign-in logic. The email `LoginUI` also takes `codeDialog`, so a design can put its own logo and colors on the code dialog. A blank `app.branding.signIn.termsUrl` or `privacyUrl` is ignored, so Curvenote's legal page shows instead. Each sign-in provider's module now carries its label and mark, and scms-core exports `SIGN_IN_PROVIDERS` (every provider, in the order a design lists them), `providerLabel`, `ProviderMark` and an `ExternalLink` (a new tab, underlined unless the caller's class says otherwise), which the Core design draws from and other designs can.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The Compute page's upsell now uses the design-system empty state and new add-on copy, with Contact sales opening a prefilled request. Compute Hubs' empty registry uses the same empty state.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 🧭 The steps of a submission draft now sit in the page next to the form (above it on narrow screens) instead of in the side menu, which keeps the site header and the back link. The draft page keeps the work's own menu, with the site selected, instead of a nested "Submission" menu.

  🐛 Clicking a finished step in the draft now saves the step you are on first, as leaving the page already did, so its unsaved answers are no longer dropped.

  ✨ A submission draft remembers the furthest step its author reached (`furthestStepIndex`, `FormSteps` takes `furthestStep`), so going back keeps the later steps done and clickable.

  🏷️ The header above a submission draft's steps shows the work version being submitted (for example "Version 2") instead of a second "Draft" badge; the work menu still marks the site as a draft.

  🧭 The steps list now sits beside the form from a content width of 768px (about a 1440px window with both menus open) instead of 1024px, and the draft's footer keeps Back, Save and close and Next together on one line, below the note when the row is too narrow.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Badges use the design library's badge with one color and one icon per status (`ui.StatusBadge`, `ui.SubmissionStatusBadge`). `getStatusButtonClasses` is removed.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's frame and side menus are built from the design library: the double sidebar (the main menu and the section's menu, each collapsing to a rail of icons and remembered in a cookie), its menu items, and the library's breadcrumbs in the page's bar. On a phone the menus open from a bar at the top. The SCMS no longer uses `@curvenote/app-shell`. `SecondaryNav` and the menu headers (`WorkHeader`, `SiteHeader`) now draw inside the app's `AppFrame`, as every `/app` route already does. `@curvenote/design` exports `breadcrumb`, `collapsible`, `sidebar`, `double-sidebar` and `sidebar-cookie` on their own paths, the double sidebar's panels stick to the top in a page that scrolls the window, the phone menu closes when a router link is chosen, and `DoubleSidebarMain` takes `keyboardShortcut`.

### Patch Changes

- Thanks [@jarnett93](https://github.com/jarnett93)! - The SCMS draws its frame from the design library's tokens: the side menus are the sidebar color (off-white beside a white page in light mode, a darker ink than the page in dark), the active menu item is the sidebar's accent, and the page and its bars are the background. Page titles are the library's heading 2 and descriptions its paragraph, from the library's type scale, which the SCMS's theme now names. `@curvenote/design` exports `./separator`.

- Thanks [@jarnett93](https://github.com/jarnett93)! - Email confirmation design pass: a wrong code says "Check it and try again" instead of offering a resend that isn't available yet; the Linked Accounts code dialog can send a new code, with the same countdown as the others; the Curvenote Editor sign-in is called "Email and password", not "Firebase Email"; Linked Accounts' row menus name the address for screen readers; and My Account's menu says why the primary address can't be removed. Linked Accounts' code dialog takes its resend countdown from the server, and a code dialog or the email sign-in page sent with its boxes empty asks for the code instead of showing a validation error, without using up a try.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Work detail routes no longer crash with a 500 (Postgres 22021) when a path param isn't a well-formed id or slug: `withSecureWorkContext` and `withAppWorkContext` reject a malformed `workId` with 404 before hitting the database, and the upload and site submission/resume routes do the same for their id and site-name params. The shared error boundary no longer shows an error's message or stack trace outside development.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS screens use the `ui` cards, badges, text fields and hover card instead of the deprecated `primitives` ones. Save results on Site settings, kinds, forms, collections and file uploads show as toasts instead of a banner inside the card.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS loads the design library's `components.css`, scans the library's components for their classes, and depends on `@curvenote/design` from `scms-core`, ready to show library components one at a time.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `safeCheckServiceRunDataUpdate` can write a run's status columns in the same update as its data. A check service can name `scopes`: the upload page, the work's checks page and timeline, My Works and a site's submission page offer it and show its runs only to users who hold them, even when its extension's checks are switched off, and the checks route and upload confirm won't dispatch it for anyone else.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - On a submission form's Checks step, the integrity checks group is now titled "Additional Checks" and says check results aren't sent to the site with the submission, with an info icon. The Summary no longer shows that group, and `ChecksDigest` no longer takes an `integrity` prop. `ChecksGroup` takes an optional description.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 🐛 URL-backed listing controls (Filter, sort, search, pagination) read the URL the page is loading, so a change shows at once while the loader runs, two quick changes no longer undo each other, and the search box shows a spinner until the list arrives.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The works screens (dashboard, My Works, drafts, a work's files, users and submission pages) and the upload, document preview and new-work wizard parts draw with the design library's tokens and components instead of Tailwind grays and blues. The Files table is the library's table, the work's role picker is the library's select, and the "Submitted to" bar shows each status as the library's status badge.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS site settings take their colors, tables and controls from the design library, and the user search dropdown uses the library's menu items.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Account and sign-in screens take their colors from the design tokens: My Account, Linked Accounts, API tokens, login, signup, link accounts, awaiting approval, new account, unsubscribe, the 404 and 500 pages and the error boundary. The three email code dialogs share one layout, every code message says "6-digit", a wrong code's error is hidden while the next code is checked, and "Email confirmed" stays until Continue or Done instead of closing after 1.8 seconds.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's last screens that named Tailwind's grays and blues (the build page, status bar, page ground, video player, check reports…) draw from the theme's tokens, and Curvenote's theme no longer remaps Tailwind's gray, stone, slate and blue. Unclassed borders take the theme's `--border`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upgrade DOMPurify to 3.5.1 through a workspace override, fixing its SAFE_FOR_TEMPLATES reparse vulnerabilities for the Mermaid, PostHog and Sanity dependency chains.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Updates React Router and its companion packages to 7.18.7 across the workspace, fixing the open redirect, CSRF bypass, XSS, and prototype pollution vulnerabilities.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The Resume Previous Work dialog wraps a long title within its column, with when it last changed and its menu beside the title's first line, rather than running off the edge under them.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Bounds API and form validation error serialization (`MAX_VALIDATION_ERROR_ISSUES`, `MAX_VALIDATION_ERROR_MESSAGE_LENGTH`) so invalid array bodies cannot amplify a small request into a very large 400 response. Upload stage and commit file metadata also bound `path` and `content_type` lengths through shared `@curvenote/common` constants.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Branded emails load their images from the deployment's own public CDN (`api.knownBucketInfoMap.cdn.cdn`) instead of `cdn.curvenote.com`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - In dark mode, `primitives.Card` uses `dark:border-foreground/10` so its edge matches the `@curvenote/design` `Card`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The sign-in code, welcome (and account approved) and submission published emails are drawn in the brand frame through `ScmsBrandEmail`, in Curvenote's look or the deployment's partner look. The sign-in email names the address it was sent to and keeps the code out of the inbox preview; the published email lists the article, the site and its link. Subjects follow the designs (`Welcome to <platform>`, `Your <platform> account is approved`, `Published: <title>`) and come from shared helpers in `@curvenote/scms-core` (`signInEmailSubject`, `welcomeEmailSubject`, `publishedEmailSubject`). The sign-in email leaves out the email preferences link (`ScmsBrandEmail` takes `preferencesLink={false}`), since it is sent whatever the preferences. The admin Email Test page can preview the sign-in email.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The SCMS admin test email and the generic notification email are drawn in the new brand frame (`BrandEmail`), through `ScmsBrandEmail`, which every SCMS email will share. A deployment whose `app.branding.brand` names a partner gets that partner's look; every other deployment gets Curvenote's. The DOI emails are drawn through `ScmsBrandEmail` too, so they follow it and gain the email preferences link in their footer; `ScmsBrandEmail` takes a `tree` for a message with links, bold text or a quote. The partners' definitions move to `@curvenote/email` (`partners`). `BrandEmail` leaves out its heading when it is empty, for a message that brings its own, and its footer can link to email preferences and to unsubscribe separately.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS colors are stored as full colors and the design library's animations and variants load. Screens look the same; popovers now slide in as their classes ask, collapsible sections slide open and closed, and a few dialogs open in 200 ms instead of 150 ms.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The site access, work access, sign-up approval request and help request emails are drawn in the brand frame through `ScmsBrandEmail`. Access emails say who added the person, to what and with which role (capitalized), with a fallback when the inviter is unknown; the site email uses the site's title. The approval request links to the user in the admin users list, and the help request quotes the message with a button to email the user; neither shows the email preferences link. Subjects come from new helpers in `@curvenote/scms-core` (`siteRoleEmailSubject`, `workRoleEmailSubject`, `approvalRequestEmailSubject`, `helpRequestEmailSubject`); the compute upsell keeps its own subject. The admin Email Test page can preview the help request. `EmailContent` takes `placeholders={false}` so `ScmsBrandEmail` draws text such as a user's help message as written, braces included.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Submissions and the Inbox use the design library's tokens and components: the Inbox's view (grouped or sorted) moves into its Filter, its table and badges come from the library, and the sorted view's sections fold away. All Submissions shows the DOI as a link and each submission's version count, which opens its history. Submission Detail marks each version with its status color, shows activity by default behind a switch, and shows the published version in brand purple.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A site's submission page shows check runs only to people with rights on the work (its authors, a system admin), never to someone who only administers the site. Those who see them get each check's own row, rather than a generic "completed" one.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Fixes Tailwind classes that did nothing (such as `text-md`, `pointer-not-allowed` and `py1`) now that lint checks every class in the SCMS and its packages.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Set `X-Content-Type-Options: nosniff` on every `/v1` response and return API errors as `application/json` without reflecting the request URL.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Workflow diagrams are readable in dark mode: `ui.MermaidDiagram` draws with Mermaid's dark theme when the app is dark and redraws when the mode changes. Its frame, controls and messages take the theme's tokens instead of fixed grays, and the built-in workflows' end and error states keep dark text on their light fills.

  The search box in user pickers (Inbox site admins, site users, authors) focuses in the theme's ring color, as the library's inputs do, instead of the forms plugin's blue.

- Updated dependencies:
  - @curvenote/design@0.2.0
  - @curvenote/scms-db@0.39.0
  - @curvenote/common@0.14.1
  - @curvenote/email@0.2.1
  - @curvenote/check-definitions@0.20.2
  - @curvenote/cdn@0.14.1

## 0.38.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Extensions can declare a site that sends peer submissions to a partner, or the site that receives them. Only an extension enabled in `app.extensions` counts, and a receiving site that isn't installed yet answers 404, as if none were declared.

  The SCMS builds the body it sends to a partner for a submission version, keeps the exact text sent, and applies the partner's status messages in order, so an older message never overwrites a newer status.

  Submitting a version to a site that sends to a partner queues the send (`PEER_SUBMIT`), retried after 1 s, 5 s, 30 s and 120 s before the version is marked not sent. A receiving SCMS fetches a submission's files (`PEER_FETCH_FILES`), sends a staff status change to the partner (`PEER_STATUS`), and retries status messages that could not be delivered (`PEER_DELIVER`).

  A status change can ask the site's staff for notes for the author, a reason, or a DOI and link (`options.asks` on the transition). The text goes with the status message to the partner and is stored on the status change on both sides; the author sees it under the status line on their submission page. The receiving site's staff timeline doesn't show it yet.

  A receiving SCMS writes a status change and the message it sends in one transaction, as it does a finished files fetch and its message. A fetch stuck for 10 minutes can be picked up again, and one whose job dies is marked failed and reported to the partner. Received files with the same name and slot are both kept. Submit on a sending site that isn't set up to send (no usable partner origin, or a workflow with no not-sent transition) keeps the draft a draft and says so. Each received file gets 4 minutes to download and may be up to 100 MB, and a download that fails for a moment, or a files job cut off mid-download, is retried by the queue instead of failing the version.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A workflow can declare the stops of the author's status tracker, each with the states it holds and a short sub-status for each state. The tracker then draws those stops, with the sub-status before the date ("In progress · Since Nov 25"), in amber for a warning state and in red for an error state, after which it stops. A stop not reached yet shows only its name, in grey. Workflows that declare none draw the tracker as before.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Files step marks files added to a new version as NEW and lets the author remove them, shows a note (text or links) in place of the drop zone when files can't be added, and exports `siteSubmissionMetadataKey` from the server entry.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission draft's Files step takes many files or a whole folder in one drop zone. Each file gets a slot guessed from its name and type, which the author can change; only a .docx or .pdf can be the manuscript. Saving the step moves a new work's files to the chosen slots, so the manuscript check and metadata extraction read the manuscript the author picked. A Files slot in a form template can name its role (manuscript, figure, supplementary). A file the author marks Do not send (before, Leave out) shows greyed out. A template's Files step can hide the label column with `labels: false`; labels are still generated from file names and saved, and a file moved to another slot gets a label no other file there has.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A link metadata cache: what doi.org says about DOIs we don't host (titles, authors, dates) is kept in a new `LinkMetadata` table, one row per normalized DOI with doi.org's raw CSL-JSON, a status and an expiry from `api.linkMetadata.ttlMinutes` (found rows never expire by default). Requests to doi.org carry `User-Agent: Curvenote-SCMS (mailto:support@curvenote.com)` unless `api.linkMetadata.contactEmail` names another address. `register-works` queues the DOIs at the ends of its edges on every call, dry runs included, as `FETCH_LINK_METADATA` jobs of up to 50 keys, so a harvest fills the cache for edges already ingested. Identifier items in `/v1/relations` and `/v1/relations/subjects` gain `external`, an `ExternalWorkDTO` (new in `@curvenote/common`) shaped like a hosted work, or null; `/v1/relations` sets it for the DOI asked about when we don't host it. `scms-server` exports the `links` loaders.

### Patch Changes

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - 🛡️ The dev server rejects request paths containing `.` or `..` segments (including percent-encoded forms like `%2e%2e`) with 400 before they reach routing, so a request addressed to `/v1/*` cannot escape the API namespace and hit document/SPA routes in local dev and the CI e2e server.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - On the Checks step of a submission, every row can be edited in place with a plain text button: passing rows get Edit, the open row gets Close where you clicked, the four author checks share one Authors row, and a bar with Cancel and Save appears once something changed. Opening another row asks before discarding unsaved changes, and the authors editor opens straight on the author cards and saves with the same Save.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Checks step shows one list in the kind's order, and a row stays in its place once it is fixed. Every author row opens the author editor: Review when it passes, Edit authors when it doesn't. A new ORCID row names each author without an ORCID. In the Summary, Checks keeps one line saying what is missing. The CLI's ORCID check now counts an ORCID of only spaces as missing. To add the ORCID check to an existing site, an admin adds `authors-have-orcid` with `optional: true` to a kind in the site's kind settings. An optional check in the kind shows a Recommended tag in Checks and no longer counts as missing in the steps menu or Summary. The draft form hides the Integrity block when no integrity check ran on the version.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Corresponding author check now passes only for the author marked as corresponding, who needs an email. On the Checks step of a submission an email on an unmarked author no longer counts, the phone and contact details no longer fall back to the first author with an email, and the button reads "Set corresponding author". `curvenote check` keeps MyST's default, which marks the first author with an email when nobody is marked.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - After the author saves a missing item on the Checks step, the items still missing show their edit or add buttons again, instead of losing them until the page is reloaded.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Starting a submission to a site again (its dashboard card or Create new) opens the resume dialog when the author has a draft in progress, instead of creating another work. The dialog lists their drafts, most recently changed first, with the step where each stopped. From there they resume one, delete one or all of them, or create a new submission. Drafts past Details and drafts opened with Submit To count too, and saving a draft's step now counts as a change to it. When deleting a draft from a resume dialog fails, in PMC and Foundry too, the dialog now says why in an error toast.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The resume draft dialog lists drafts as rows: the title resumes the draft, the version badge sits at the top right of the title, the last change sits in its own column, and Resume and Delete live in a ⋮ menu. A draft without a title shows the day it started, "Delete all drafts" moves to the footer, and the delete confirmation and empty state use the label each screen passes for its drafts (Article and Foundry keep "Delete Draft Work").

- Thanks [@fwkoch](https://github.com/fwkoch)! - A draft an extension keeps itself, already in its collection and kind, submits without a form: `submitDraftWithoutForm` puts it in the workflow's first state and sends the same notices as a form draft, while a form draft is still submitted by its form. A menu can say `open: false` so its sub-items only show while it or one of them is the page.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - `httpError` bounds the reason phrase it writes to the HTTP status line (256 chars): caller-supplied content — like the staged-upload paths `POST /v1/uploads/commit` used to concatenate — can no longer grow the status line until clients refuse the response. The full message still rides in the JSON body, and the commit route now reports `Missing staged uploads: N file(s)` there with the paths in `missing`.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - A client filterable list that keeps its state in the URL (Platform › Users, Analytics Events) leaves the default filters out of the address, so opening the page no longer rewrites it to `?filters=…`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - 💄 An extension's admin card shows its config full width with the YAML highlighted and long lines wrapped, and puts capabilities and the welcome video in a row below it.

- Updated dependencies:
  - @curvenote/scms-db@0.38.0
  - @curvenote/scms-peer@0.3.0
  - @curvenote/check-definitions@0.20.0
  - @curvenote/common@0.14.0
  - @curvenote/app-shell@0.1.3
  - @curvenote/cdn@0.14.0

## 0.37.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can sign people in with a six-digit code or link sent by email, behind the new `auth.email` config; Settings › Linked accounts turns it on after confirming an address. Sessions now carry a revocable `User.session_version`, and every provider's `returnTo` must be a same-site path. Adds the `EmailSignIn` table and the email sign-in template for the code and link.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can verify users' email addresses with a code: a `verify-email` signup step, and Confirm in Settings › My Account. An `email` linked account is pending until its address is verified, and the verified one is the user's new `User.primary_email`. Signed-in users aren't asked to verify: they confirm an address in My Account when they choose to. My Account shows the address as Confirmed or Not confirmed, and Confirm sends a code and checks it on the server.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Compute hubs are now records in the database. System admins register BinderHubs and JupyterHubs in System > Compute Hubs, check their health from SCMS, and add each hub to the sites that may use it; a hub can only be removed from the registry once it is on no site. Sites get a Compute page (`/app/sites/<site>/compute`). Its table lists the hubs on the site, each with its description, URL, what uses it and its health; site admins choose which of them the site and each submission kind use, and change the `jupyter` settings for the whole site or for one kind. A site with no hub has no compute: unless its theme config names a server, the site API sends it with no `jupyter` settings, so themes don't fall back to mybinder.org. The site API patches the chosen hubs into `theme_config.jupyter` (`binderUrlOverride` or `dedicatedHub`), so what themes read is unchanged; a site that hasn't saved Site > Compute keeps the server in its theme config until it does. Compute comes with a site's plan: a system admin switches it on with Enable Compute in Site > Advanced. Until then, the Compute page tells site admins that compute isn't in their plan and opens the support dialog, with a message ready, to ask for it. Two new site scopes, `site:compute:read` and `site:compute:update`, go to site admins, and saves and hub changes are recorded on the activity log.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System and Platform pages with several views list them in a menu of their own instead of tabs on the page, with a row back to System Settings or Platform: System › Roles (Custom Roles, System Roles), Jobs (Jobs, Queues), Cron (Cron jobs, Config), Design (Core and each extension's designs), and Platform › Extensions (each extension and External Sites). The views stay on the same addresses, picked by `?tab=`, so links such as `/app/system/jobs?tab=queues` still work. `@curvenote/scms-core` adds `PageViewsLayout`, `usePageView` and `REPLACES_SECTION_MENU` for pages like these, and menu items take `active` for when the address alone can't tell.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A work has a Files page, between Work Details and Checks, listing what any of its versions holds: its Curvenote web package, which opens to list the package's pages and the files it exports, and the files uploaded with it, with their slot and size. A version menu picks the version. On Work Details, a stack of icons above the timeline shows which kinds of content the latest version holds (web package, PDF, Word, image, video, spreadsheet, notebook, zip, other); each says how many files of its kind there are, and the stack links to Files.

  `VersionMenu` moves into `@curvenote/scms-core`, and the submission view's version menu is built on it. `hasMystCdnPackage` is renamed `workContainsMyst`, and the Work Details icons, the Files page and the package contents route all use it to decide whether a version has a web package.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - My Works lists a work again once you start a submission for it: a DRAFT submission version no longer hides the work. A work with one work version and one submission whose versions are all INCOMPLETE stays hidden, and the Drafts page lists exactly the works My Works hides, so the two pages never show the same work.

  My Works is paginated on the server, with search (title, authors or DOI), a site filter and a sort (by created or modified date, newest or oldest first) in the URL, like the submissions listing; it used to load only the 50 newest works. The Drafts page loads 25 draft works at a time, with Load more. Both pages' rules are SQL in `@curvenote/scms-server` (`draftWorkSql`, `dbListMyWorkIds`, `dbListDraftWorkIds`).

  `ui.ListingSortMenu` options take an optional `icon`, shown beside the option and on the button while it is chosen.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The SCMS jobs API now checks who may read, update, create and link each job, and previews and magic links only reach the submission and site they were created for.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `isAnonUnholdableScope` (the ANON role never holds `site:` or `work:` scopes) moves to `@curvenote/scms-core`, so the System Roles editor and the server read one rule; `@curvenote/scms-server` still exports it.

  System → Roles → System Roles edits every system role's scopes in one matrix: a scope per row, a role per column, groups collapsed and in alphabetical order. Each cell shows whether the role holds the scope and whether that matches its code default, and refuses what the save action refuses (`system:*` on a role other than ADMIN or SYSTEM_SERVICE, site and work scopes on ANON, and `machine:*`, `job:read` and `job:update` on any role). Strings on a role that no group lists appear under "Needs attention". Saving shows what each role gains and loses, and blocks a save that would take the lockout scopes off ADMIN. A save or reset made from an old copy of a role (someone changed the role after the page loaded) is refused with a 409, so it can't silently drop the other change. The comma-separated text field and the "Known scopes" chips are gone.

- Updated dependencies:
  - @curvenote/scms-db@0.37.0
  - @curvenote/common@0.13.1
  - @curvenote/app-shell@0.1.2
  - @curvenote/check-definitions@0.19.2
  - @curvenote/cdn@0.13.1

## 0.36.0

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Checks step's funding fields no longer show authors a TODO note.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The submission draft lists its steps in a Submission menu beside the main one, with the site, a Draft badge, the work version and a row back to the work. Finished steps are ticked, later ones are shown but not clickable, and Checks says how many items are missing. The form sits on the page without a card, each block in its own panel; on Checks each missing item opens in place with its own Save, and the Summary is one panel with a row per step. App shell menu items can be shown but not clickable (`disabled`).

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - My Account and Linked Accounts from the profile demo. My Account edits the display name, the username (checked as it's typed and kept unique) and the profile photo, stored in the private bucket under `users/<userId>/profile/`. It also holds the email notifications setting: Email Preferences is a section of My Account now, and its old address and the user menu's item open that section. The user menu also shows the user's photo, or their initials. Linked Accounts can make another linked account the primary sign-in, and never unlinks the primary or the only one. Unsubscribe emails link to My Account's email section.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A form draft saves the step its author was on (`readResumeStep`, `withResumeStep`, `resumeStepIndex`, `sites.submissions.drafts.saveResumeStep`), so reopening the draft without a `?step=` lands there.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A busy `StatefulButton` keeps its label and icon on one line, as it does when it isn't busy.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A work menu's site item (`MenuSubItem`) can carry a `badge`, shown after its name, as SCMS does for a work's open submission drafts.

- Updated dependencies:
  - @curvenote/app-shell@0.1.1
  - @curvenote/common@0.13.0
  - @curvenote/cdn@0.13.0
  - @curvenote/check-definitions@0.19.1
  - @curvenote/scms-db@0.36.0

## 0.35.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A form template's `checks` step now lists the licenses it offers (`licenses`) and the statements its "none" boxes save (`noFunding`, `noCompetingInterests`). `LICENSE_CHOICES` is gone, `postedWorkFields` takes the step's choices first and saves only a license the step lists, and `checksChoices` picks those choices from a step. A step that lists no licenses shows no license choice, and a step without a statement shows no box for it.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extensions can name the scope that submitting to a site they operate needs, with `getSiteSubmitScope`. For an external site (`Site.external`), `userCanSubmitToSite` now checks only that scope, so it takes the extensions as a third argument; an external site no extension gates is closed to everyone. Other sites keep their site-role rules.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Work archiving is behind a new feature flag, `app:works:archive:feature`, granted by the `work-archive-preview` feature flag role. Without it, users see no Archive menu, no Archived badge on a work's page or icon in My Works, and no archive or unarchive entries in a work's timeline, and the work route refuses the `archive` and `unarchive` intents with a 403. Owners still need `work:archive` on the work.

- Thanks [@rowanc1](https://github.com/rowanc1)! - A submission in a site opens under a menu of its own, in the site menu's place, with a way back to All Submissions: Overview (the page as it was), Versions (the versions listing on a page of its own) and SEO. The SEO page sets the description, thumbnail and banner that search, cards and shares show, each with a reset back to what the work was submitted with. The thumbnail and banner are the submission's own assets: always in the private bucket under `sub/<submissionId>/`, and copied to the public bucket while one of its versions is published (the publish and unpublish jobs move them, like a work version's files). Adds `Submission.description`, `thumbnail` and `banner` (migration `20261031120000_add_submission_description_thumbnail_banner`; the image columns hold storage paths), which the public site works API uses ahead of the work's own, plus `links.banner`. `SecondaryNav` takes `back` and `to`, and the submission version timeline JSON moved from `/versions` to `/timeline`.

- Thanks [@fwkoch](https://github.com/fwkoch)! - Work owners can archive and unarchive a work from its more-actions menu. `Work.archived` is a new boolean column, and each change is recorded as a `WORK_ARCHIVED` or `WORK_UNARCHIVED` activity with no work version, which the timeline shows under the version that was latest at the time. The new `work:archive` scope is granted to work owners (and, as for every work scope, system admins). `works.setArchived` in `@curvenote/scms-server` checks that scope, writes the change and its activity, and sends a `WORK_ARCHIVED` or `WORK_UNARCHIVED` analytics event. A work already in that state is left unchanged. Archived works show an archive icon in My Works and a badge on their page; nothing is hidden or filtered yet.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Register DOI dialog asks whether each author without an ORCID is a person or an organization, and Register stays disabled until every highlighted author has an answer. Organizations go to Crossref as organization contributors. The site remembers each answer by the author's name, so the next submission with that author is already set and folded with the other settled authors. A name that differs only in capitals, spaces or punctuation is still asked, with the earlier answer shown as a hint. Retry on a failed registration opens the dialog first when an author still needs an answer. An author marked `collaboration: true` in the MyST source is always an organization. This replaces the warning that asked admins to edit the MyST source for a one-name author. Adds the `SiteDoiAuthor` table and `DOI_AUTHOR_TYPE` to `@curvenote/scms-core`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extensions can provide site seeds with `getSiteSeeds`: Platform › Extensions shows each site's status and submission counts on the extension's tab, or an install button while the site is missing. `dbCreateSite` now honors `restricted`, takes a kind's title and description from its `content`, and keeps the workflows it is given on a private site: System › Add site sets `PRIVATE` itself.

- Updated dependencies:
  - @curvenote/check-definitions@0.19.0
  - @curvenote/common@0.12.0
  - @curvenote/scms-db@0.35.0
  - @curvenote/cdn@0.12.0

## 0.34.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `@curvenote/common` exports `UNFINISHED_VERSION_STATUSES` (DRAFT and INCOMPLETE) and `isUnfinishedVersionStatus`, and `@curvenote/scms-core` re-exports both. `curvenote submit` skips INCOMPLETE submissions like DRAFT ones when choosing one to update, since CLI previews (`--draft`) are now saved as INCOMPLETE.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `@curvenote/scms-core/server` is a new entry point with everything server code takes from scms-core and none of the React component library, and `@curvenote/scms-core/emails` holds the email templates. scms-server and scms-doc-preview import from these instead of the main entry, so a server cold start no longer loads the UI library through them. Import from `@curvenote/scms-core/server` in server code.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can sign in against the Firebase Auth emulator: set `auth.firebase.emulator` (`host`, `projectId`) in a development app-config, and the server and browser use the emulator instead of a Firebase project.

- Updated dependencies:
  - @curvenote/common@0.11.1
  - @curvenote/check-definitions@0.18.2
  - @curvenote/cdn@0.11.1
  - @curvenote/scms-db@0.34.0

## 0.33.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - URL-backed listing controls are exported from `ui`: `ListingSearchInput`, `ListingMultiSelectChip`, `ListingDateFilter`, `ListingPagination`, `ListingResultsSummary` and `ListingFilteredEmpty`, with the `setListingParam` family of URL helpers and the zod pieces loaders parse with (`listingSearchQuerySchema`, `listingCsvSchema`, `listingCsvWithDefaultSchema`, `listingIsoDateSchema`, `listingNoDateSchema`, `listingPageSchema`, `listingPerPageSchema`). A listing declares its filters once as a `ListingFilters` object, with the selection a filter starts on in `defaults`, which `ListingResultsSummary`, `ListingFilteredEmpty` and `useListingFilters` read from the URL, and its page sizes as a `ListingPaging` object for `listingPerPageSchema` and `ListingPagination`. `MultiSelectChip` always shows its label and names the first pick and counts the rest ("Status: Pending +1"); a matching preset no longer replaces that text, and the `showCount` prop is gone. `AsyncComboBox` no longer shows "no results" while a search is still running, and `onValueChange` also receives the picked option. New helpers: `searchUsers`, `searchUserOptions`, `userLabel`, `personInitials`, `toExclusiveDateUpperBound` and `ui.pastDateCalendarBounds`. The site and work Users searches use `searchUserOptions`, so a person without a display name shows their email instead of "Unknown User".

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - An extension with `enabled: false` in `app.extensions.<id>` is treated as not configured: `getExtensionConfig` returns `undefined` for it, and the new `getEnabledExtensionConfigs` leaves it out, so its routes, menus, checks, timeline items, workflows and dashboard tasks are off.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - URL-backed listings get two more shared pieces in `ui`: `ListingToolbar`, the bordered bar that lays out a listing's controls with the results summary under them, and `ListingSortMenu`, a dropdown that drives the `sort` param (the default sort stays out of the URL), with `listingSortValue` and the `listingSortSchema` loaders parse it with. `ListingSearchInput` takes a `placeholder` and `ariaLabel`, so a listing that is not of submissions can say what its search matches.

### Patch Changes

- Updated dependencies:
  - @curvenote/app-shell@0.1.0
  - @curvenote/check-definitions@0.18.1
  - @curvenote/scms-db@0.33.0

## 0.32.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.18.0
  - @curvenote/scms-db@0.32.1

## 0.32.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The upload preview shows a PDF's first page as an image, rendered on the server when the file is unpacked. A subtle toggle above the preview switches between the page image, the extracted text sent for title and author extraction, and the raw AST. Other formats and older cached previews show the extracted text as before.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `SiteMark` shows a site's logo, or its initials when it has none, and `siteLogosFromMetadata` reads a site's light and dark logos from its metadata; both are exported for any screen that names a site. The site chip on the version timeline now uses them: a site without a logo shows its title's initials instead of the first letter of its name, and in dark mode the chip shows the site's dark logo. The timeline's submission site type gains an optional `logo_dark`.

- Updated dependencies []:
  - @curvenote/scms-db@0.32.0

## 0.31.0

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-db@0.31.0

## 0.30.1

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission with a live DOI now only locks its last published version: while another version stays published, the DOI keeps resolving to it, so any version can be unpublished or retracted with the usual confirmation. Every status change on the submission page is confirmed in a dialog instead of a browser confirm, and a system admin taking the last published version offline sees which DOI stops resolving.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Hover cards (version timelines on the works and site submissions lists, and the submissions search help) now open only if the pointer is still on their trigger, or it has keyboard focus, when the delay ends. Moving the mouse across the list used to open every card it passed over, and they stayed open.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Remove two status menus nothing renders since June: the old submissions list (`SubmissionList`, `SubmissionListItem`, `SubmissionActionsArea` and their transition hooks) and `VersionsListing`. Neither applied the registered DOI lock. Status changes happen only on the submission page, which does.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `RequestHelpDialog` sends the page the user is on (path, query string and hash) as `currentPage` with every help request, so screens no longer pass it. A `currentPage` prop still replaces it.

- Updated dependencies []:
  - @curvenote/scms-db@0.30.1

## 0.30.0

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission with a DOI registered or being registered can no longer be unpublished or retracted, from the site, the API, the jobs endpoint or a queued job, and a Site with such DOIs can no longer be made private; a Curvenote system admin still can, after a warning that names the DOI on the submission page and counts the DOIs that break in the Site settings. The submission page and the Site settings show those actions as unavailable with a way to contact Curvenote, and a refused change now shows a message. DOI registration waits until an unpublish in progress finishes, and a private Site cannot register DOIs: it no longer shows Register, Retry or DOI Registration.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Show the publication date in the Register DOI dialog as the calendar day sent to Crossref. It was
  formatted from a UTC timestamp in the browser's timezone, so users west of UTC saw the day before.
  Publication dates stored with a time now show their UTC day everywhere (submission details,
  listing, DOI dialog), matching the deposit. Add `utcDayFromDate` to `@curvenote/scms-core` for the
  UTC calendar day of a `Date`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Send PostHog events for the life of a DOI registration: `doi_registration_attempted`, `doi_registration_succeeded`, `doi_registration_failed` and `doi_registration_refused`. Adds `captureServerEvent` (never throws, short timeout) to `@curvenote/scms-server` and the `analytics.posthog.apiName` and `analytics.posthog.environment` options. A refused registration now carries a coarse `code`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add an optional `posthog` field to `ClientDeploymentConfig` so the SCMS root can pass PostHog browser settings (token, API host, `app`) to the client. The SCMS loads posthog-js when `analytics.posthog.projectToken` is configured.

- Updated dependencies:
  - @curvenote/common@0.11.0
  - @curvenote/cdn@0.11.0
  - @curvenote/check-definitions@0.17.6
  - @curvenote/scms-db@0.30.0

## 0.29.0

### Minor Changes

- [#1097](https://github.com/curvenote/curvenote/pull/1097) [`cdd9bb3`](https://github.com/curvenote/curvenote/commit/cdd9bb349f3f1f5c0c7eb1637ba4ddc85820f448) Thanks [@rowanc1](https://github.com/rowanc1)! - Add site admin UI for Typography (Google or uploaded fonts with live preview) and Domains & Redirects (ordered redirect rules with validation). Also adds font license metadata on Advanced, theme_config validation, and site design activity types.

### Patch Changes

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `myst-curvenote-web` conversion type, grant system admins `app:works:web-article-generation` by default, and pass `invoked_by_id` through job `onJobPatch`.

- Updated dependencies [[`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526), [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526)]:
  - @curvenote/common@0.10.0
  - @curvenote/cdn@0.10.0
  - @curvenote/check-definitions@0.17.5
  - @curvenote/scms-db@0.29.0

## 0.28.0

### Minor Changes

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

### Patch Changes

- [#1099](https://github.com/curvenote/curvenote/pull/1099) [`749e4a3`](https://github.com/curvenote/curvenote/commit/749e4a36cd81e64c3b9591d807ecea26a8d5be23) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Show each step of a DOI registration in the submission DOI row: sending, waiting for Crossref,
  registered (with Crossref's warning, if any), or unsuccessful with a readable reason and Retry. The
  row refreshes itself while Crossref works, and the timeline shows the result with the same reason.
  A DOI registered on the submission now wins over the work's DOI in the site submissions list and on
  the work's submission page. The failed activity reads "DOI registration unsuccessful".

- [#1073](https://github.com/curvenote/curvenote/pull/1073) [`e63c0eb`](https://github.com/curvenote/curvenote/commit/e63c0eb50ceeea766c3c2317ecb5ffafe7007bbf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add optional `JobRegistration.onJobPatch` hook invoked after `PATCH /api/v1/jobs/:jobId` so extension jobs can map worker updates onto metadata.

- [#1087](https://github.com/curvenote/curvenote/pull/1087) [`c520f82`](https://github.com/curvenote/curvenote/commit/c520f82c12cd1dd6b6fd92f2b16fa4bbe57200c3) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add Site > DOI Registration: a site admin chooses Curvenote-managed registration or the
  site's own Crossref prefix (Enterprise, behind `site.data.doiCustomPrefixEnabled`), and a
  system admin links the Crossref role, which is validated against Crossref before the site
  becomes active. Adds `api.crossref.prefix` and `api.crossref.role` to the app config. The
  screen is gated per user by the `app:sites:doi:feature` scope, granted through a Role (e.g.
  `doi-preview`).
- Updated dependencies []:
  - @curvenote/scms-db@0.28.0

## 0.27.0

### Patch Changes

- [#1092](https://github.com/curvenote/curvenote/pull/1092) [`dd67dab`](https://github.com/curvenote/curvenote/commit/dd67daba6879da9bc245828fd93df298e769009b) Thanks [@fwkoch](https://github.com/fwkoch)! - Hash an extension package's `prisma/**` into its generated Turborepo build task, and treat `src/generated/**` as an output, so editing a schema reruns `prisma generate` instead of replaying a client built from an earlier one

- Updated dependencies [[`b2adb3e`](https://github.com/curvenote/curvenote/commit/b2adb3e78e5a2f4c860eeea0cb50bf5098d79bdb)]:
  - @curvenote/common@0.9.0
  - @curvenote/cdn@0.9.0
  - @curvenote/check-definitions@0.17.4
  - @curvenote/scms-db@0.27.0

## 0.26.1

### Patch Changes

- [#1085](https://github.com/curvenote/curvenote/pull/1085) [`abe82ca`](https://github.com/curvenote/curvenote/commit/abe82cae178600ef6b256cce0c6bb5e115df83d6) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Allow `WorkCreateOption.formPathIncludes` to list several pathname fragments so multi-step create forms are not bounced back to their first step by the draft-only work layout guard

- Updated dependencies []:
  - @curvenote/scms-db@0.26.1

## 0.26.0

### Minor Changes

- [#1075](https://github.com/curvenote/curvenote/pull/1075) [`93e3133`](https://github.com/curvenote/curvenote/commit/93e3133b9102a5e4a831f24b1bbcf2808930402a) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add a site-admin Tags catalog: list, create, rename the display label, and
  delete editorial tags. Catalog writes stay on the admin page; `name` is
  immutable after create; delete cascades assignments.

- [#1069](https://github.com/curvenote/curvenote/pull/1069) [`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add editorial tags on submissions: a site-scoped catalog, add and remove from
  the site-admin submission details page, display on the submissions listing, the
  catalog on `GET /v1/sites/:siteName`, and `submission_tags` on the published
  work payload.

### Patch Changes

- [#1077](https://github.com/curvenote/curvenote/pull/1077) [`e0184b9`](https://github.com/curvenote/curvenote/commit/e0184b9bafd53feadea8f5ed4db98fa87adcb6c6) Thanks [@rowanc1](https://github.com/rowanc1)! - Rework the site Website & Design page: the settings panel is now full height and scrolls on its own, unsaved changes block navigation with a save/discard/keep-editing dialog and are flagged per accordion section, the dirty state is derived from the values so reverting an edit clears it, and a toast confirms each save. Adds a favicon upload and a Footer section holding light and dark footer logo uploads, a tagline, drag-and-drop social links that work out their own icon from the URL, and up to three drag-and-drop footer link columns whose links can be reordered and moved between columns. Empty links, empty columns and blank social links are flagged on the field, the section and the Save button with a message naming what is wrong, and block saving; the same rules are enforced server-side. The preview sits in a browser frame, its regions can be clicked to jump to the matching field in the panel, and it renders a real footer — logo, tagline, social icons, footer link columns and the Curvenote brand bar — mirroring the theme's `JournalFooter`, and info tooltips describe how each field is used. The legacy classic design page and its route are removed. In `scms-core`, `FileDropzone` gains `inline` and `label` props for short dropzones, and `SimpleTooltipWithIcon` renders again (it was missing a return).

- Updated dependencies [[`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57)]:
  - @curvenote/common@0.8.0
  - @curvenote/cdn@0.8.0
  - @curvenote/check-definitions@0.17.3
  - @curvenote/scms-db@0.26.0

## 0.25.0

### Minor Changes

- [#1065](https://github.com/curvenote/curvenote/pull/1065) [`959bcf4`](https://github.com/curvenote/curvenote/commit/959bcf4de568bb924974cd11949f08601105217a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add configurable dashboard task section ordering via deploy config, export shared `TaskCardNewBadge` for task cards, and align Check My Work NEW badge positioning.

### Patch Changes

- [#1063](https://github.com/curvenote/curvenote/pull/1063) [`320c3fb`](https://github.com/curvenote/curvenote/commit/320c3fbc2d16b651bca684cb363f0b642cd29649) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Refresh the site-admin submission details page with a summary card and dialog-based editors for collection, kind, and slugs

- Updated dependencies []:
  - @curvenote/scms-db@0.25.0

## 0.24.3

### Patch Changes

- [#1062](https://github.com/curvenote/curvenote/pull/1062) [`ad989fe`](https://github.com/curvenote/curvenote/commit/ad989fe262369cfb19425b8d8191500d38718aec) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Keep empty or missing extension admin secrets empty when sanitizing config so the admin UI can show them as not set

- [#1059](https://github.com/curvenote/curvenote/pull/1059) [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Route draft resume and create-new-version flows through extension `resumePath` / `formPathIncludes`, and render markdown descriptions in the create-work dropdown

- [#1062](https://github.com/curvenote/curvenote/pull/1062) [`ad989fe`](https://github.com/curvenote/curvenote/commit/ad989fe262369cfb19425b8d8191500d38718aec) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Resolve extension timeline rows on the server via `resolveTimelineItems` (opaque payloads), drop host Foundry metadata passthrough, and rename timeline item props so they are not confused with platform `Context`

- [#1054](https://github.com/curvenote/curvenote/pull/1054) [`1d7f83a`](https://github.com/curvenote/curvenote/commit/1d7f83a0f190228d9be7bc9b768b982352bc5e78) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove unused `api.integrations` JWK signing path (`createIntegrationToken` / `verifyIntegrationToken`, `GET /v1/keys`, and related config schema / key-generation scripts)

- [#1055](https://github.com/curvenote/curvenote/pull/1055) [`966468b`](https://github.com/curvenote/curvenote/commit/966468b6a5dfae0b5054409bdc6697c54dc257bf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extract upload document preview, metadata extraction, and related UI into shared packages

  - Add `@curvenote/scms-doc-preview` for the manuscript preview/extract/thumbnail server pipeline
  - Add a thin Anthropic client and work-version metadata/checks helpers to `@curvenote/scms-server`
  - Move reusable upload/preview UI and adapters into `@curvenote/scms-core`
  - Keep the upload route as a thin loader/action composition shell

- Updated dependencies []:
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
  - @curvenote/scms-db@0.24.2
  - @curvenote/check-definitions@0.17.1

## 0.24.1

### Patch Changes

- Updated dependencies [[`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022), [`84849b3`](https://github.com/curvenote/curvenote/commit/84849b3a9aef742acb7e5e297362e871a669c9a7)]:
  - @curvenote/cdn@0.7.0
  - @curvenote/common@0.7.0
  - @curvenote/check-definitions@0.17.0
  - @curvenote/scms-db@0.24.1

## 0.24.0

### Minor Changes

- [#1014](https://github.com/curvenote/curvenote/pull/1014) [`b3f163e`](https://github.com/curvenote/curvenote/commit/b3f163e48e63f1da68a028387c84c345bc99fa1b) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add extension-owned submit-to-site delegation. Extensions may declare operated sites and an optional `submitToSite` handler; core routes by declaration (delegate or fail, no fallback).

### Patch Changes

- [#1016](https://github.com/curvenote/curvenote/pull/1016) [`dbd46ba`](https://github.com/curvenote/curvenote/commit/dbd46bad59784b91ce706f74bd6d16be9b26dda5) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `sortLast` to work create options so entries like Article can be listed after extension flows in the My Works create dropdown; extension options still sort by `order` (default 100).

- [#1003](https://github.com/curvenote/curvenote/pull/1003) [`9b252f7`](https://github.com/curvenote/curvenote/commit/9b252f7246b13ccd6f39dd22e0e16da475c8272e) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add an expandable system cron create form with Zod validation, live schedule preview, relative target paths, auto-derived scoped-handshake scopes, and submit toasts. Add `/v1/loopback` as a scoped-handshake test endpoint for cron jobs.

- [#1016](https://github.com/curvenote/curvenote/pull/1016) [`dbd46ba`](https://github.com/curvenote/curvenote/commit/dbd46bad59784b91ce706f74bd6d16be9b26dda5) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Limit work upload manuscript slot to a single file until multi-file handling improves: set `multiple: false` and `maxFiles: 1`, update upload page copy, and use singular dropzone helper text when multi-upload is disabled.

- [#1012](https://github.com/curvenote/curvenote/pull/1012) [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Raise default tooltip and hover-card open delays to 800ms so works-area hover hints and timeline popovers are less sensitive.

- [#1002](https://github.com/curvenote/curvenote/pull/1002) [`4d4cdf9`](https://github.com/curvenote/curvenote/commit/4d4cdf9ba432cea9f5d8f6efc32dca4b1dde68fd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add shared manuscript format helpers and upload analysis utilities for check eligibility. Hoist `isPreviewCandidate` and manuscript MIME configuration into scms-core, persistable `upload.analysis` metadata keys, source-signature helpers, and `UploadCheckEligibilityContext` / `UploadFactPresence` types. Extend `ExtensionCheckService.isUploadEligible` with an optional eligibility context so checks can gate on document and metadata facts without re-parsing uploads.

- [#1006](https://github.com/curvenote/curvenote/pull/1006) [`d9bdaf3`](https://github.com/curvenote/curvenote/commit/d9bdaf35369c330ae230f32301670e569f7229f7) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a route-local author metadata summary for the upload flow. `AuthorMetadataForm` defaults to a read-only `AuthorSummaryView` (names, affiliations, ORCID, corresponding icon) with an Edit toggle into the shared `AuthorField` editor. Normalize ORCID URLs from extracted MyST frontmatter to canonical ids so summary badges render reliably. Tidy the add-author ORCID placeholder input by removing the dashed card wrapper and boxed combo trigger.

- [#1002](https://github.com/curvenote/curvenote/pull/1002) [`4d4cdf9`](https://github.com/curvenote/curvenote/commit/4d4cdf9ba432cea9f5d8f6efc32dca4b1dde68fd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add upload check warning eligibility state. Extensions can return `eligible`, `warning`, or `ineligible` from `resolveUploadEligibility`; the platform renders warning cards with amber chrome and advisory messages without blocking submission.

- [#1012](https://github.com/curvenote/curvenote/pull/1012) [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upload form polish: lay out upload check option cards in a single column below the `sm` breakpoint, and show the thumbnail row/grid layout toggle only when the gallery overflows in row mode.

- [#1021](https://github.com/curvenote/curvenote/pull/1021) [`fa99ddf`](https://github.com/curvenote/curvenote/commit/fa99ddf09b0ccee30ffcf64191865aace53731ad) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rename version-scoped document preview cache Object ids from `docx:preview:v3:` to `upload:preview:` (PDF and DOCX alike). Delete legacy `docx:preview:v3`, `docx:preview:v2`, and md5-only rows on confirm-work cleanup, draft work deletion, and preview artifact removal. When cloning a draft version, seed preview cache from legacy source rows when the new-prefix row is absent.

- [#1010](https://github.com/curvenote/curvenote/pull/1010) [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Refresh shared work and submission version timeline hover cards. Add compact `v{n}` badges with a GitBranch icon, stack created/modified dates and site/check badges for clearer scanning, soften submission site chip rings, and size the popover to its content with a modest minimum width.

- [#1009](https://github.com/curvenote/curvenote/pull/1009) [`a8a5f25`](https://github.com/curvenote/curvenote/commit/a8a5f2572865c1416fa7ab43e816d0f9fbe6f247) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Move checks dispatch from global `app:works:checks:dispatch` to per-work `work:checks:dispatch` for owners and contributors, grant all work roles `work:checks:read`, and gate checks UI visibility on `app:works:checks:feature`. Viewers can see check results and timelines but cannot run checks, retry failed runs, or trigger third-party report flows; platform routes reject dispatch intents without the work scope. Extension activity mounts receive `canDispatchChecks` and omit action paths for read-only users.

- [#1025](https://github.com/curvenote/curvenote/pull/1025) [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rename `app.webVersionPreviewUrl` to `app.workVersionPreviewUrl`. Hardcode preview JWT audiences (`scms-preview` for submissions, `scms-work-preview` for work versions) beside the existing scope constants in preview token minting.

- [#1008](https://github.com/curvenote/curvenote/pull/1008) [`99c891c`](https://github.com/curvenote/curvenote/commit/99c891ca8f404c800595fa0a0ccc2149a873bb46) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve work user access controls and scope consistency. Rename the work users read scope to `work:users:read`, grant viewers read access to the work users list, and gate the "Who can access this?" menu item on that scope. On the work users page, show role removal controls and the add-user form only for users with `work:users:update` (owners and system admins); contributors and viewers can still read the list to identify owners.

- [#1012](https://github.com/curvenote/curvenote/pull/1012) [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve the work checks page. Show `v{n}` version badges on timeline headers, latest-run card footers, and the Check Latest Version button; order check sections alphabetically by extension name; compute the latest version number in the loader so the CTA no longer falls back to `v0`; and tighten activity card padding. Add `sortExtensionCheckServicesByExtensionName` in core for stable section ordering.

- Updated dependencies [[`86ba389`](https://github.com/curvenote/curvenote/commit/86ba3890e1921bfaa0eb39963d6c607f0358a90c), [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912)]:
  - @curvenote/scms-db@0.24.0

## 0.23.0

### Minor Changes

- [#978](https://github.com/curvenote/curvenote/pull/978) [`c815443`](https://github.com/curvenote/curvenote/commit/c815443cda6ec2f0f6e9d2547f3c257d709b56ce) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a create-work flow registry with `WorkCreateOption`, metadata resolution, and a `CreateWorkDropdown` on My Works. Route create-new-version via extension handlers based on work metadata, and skip the upload redirect for draft PMC deposit routes in the works layout.

- [#982](https://github.com/curvenote/curvenote/pull/982) [`a01a2b6`](https://github.com/curvenote/curvenote/commit/a01a2b6b6063a494cd6e017290c02f5560ee8f8f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add cron-backed platform automation for scheduled jobs and check retries. This introduces CronJob schema and admin UI, scoped cron callback authentication, scheduled job promotion, cron-driven queue drain, queue pause/resume controls, CheckServiceRun retry columns, and related job-queue hardening for automated execution.

- [#980](https://github.com/curvenote/curvenote/pull/980) [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add scope-gated submit-to-site from the work details page. Users with `app:works:submit-to-site` can pick a work version and submit to an available SCMS site from the Submitted to bar; others see guidance with a link to contact support for early access.

- [#980](https://github.com/curvenote/curvenote/pull/980) [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Document extension `createWorkVersion` contains contract. Manual POST `/v1/works` defaults omitted `contains` to `["myst"]` on work and first version; site form versions store explicit `[]`.

### Patch Changes

- [#977](https://github.com/curvenote/curvenote/pull/977) [`9848bab`](https://github.com/curvenote/curvenote/commit/9848bab45b66aeb61599c019e25803f504cb75d2) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Show latest check run summaries on the My Works listing and Work Timeline popover, and add an extension slot for compact work list check summary content.

- [#984](https://github.com/curvenote/curvenote/pull/984) [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Items relating to site submissions wiihtin the work item secondary navigation are not nested under a submissions expandable mentu item

- [#984](https://github.com/curvenote/curvenote/pull/984) [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Polish My Works check and submission badges: align work-list chip sizing, lighten site submission badge borders, tighten stacked checks timeline layout, and load the text-integrity design manifest from configured service status.

- Updated dependencies [[`a01a2b6`](https://github.com/curvenote/curvenote/commit/a01a2b6b6063a494cd6e017290c02f5560ee8f8f), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240)]:
  - @curvenote/scms-db@0.23.0

## 0.22.2

### Patch Changes

- Updated dependencies [[`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc), [`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc)]:
  - @curvenote/scms-db@0.22.2

## 0.22.1

### Patch Changes

- [#971](https://github.com/curvenote/curvenote/pull/971) [`30620e8`](https://github.com/curvenote/curvenote/commit/30620e8d66a2c77d0792ca9dab3eeaebc1f226fc) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Switch to the version timeline in place of the versions table and activities listing

- Updated dependencies [[`2faf9f0`](https://github.com/curvenote/curvenote/commit/2faf9f02ef08f2e21542f7e88b1af2c4da8084a7), [`0e03393`](https://github.com/curvenote/curvenote/commit/0e03393d823fd60a244023c24f4f557e85a00b82)]:
  - @curvenote/scms-db@0.22.1

## 0.22.0

### Minor Changes

- [#959](https://github.com/curvenote/curvenote/pull/959) [`5bf11b9`](https://github.com/curvenote/curvenote/commit/5bf11b9b65b9b623675994a73571b03fa2eeb945) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add check service maintenance mode. Admins can toggle a per-service maintenance state (stored on the extension config Object row) that blocks outbound check actions and new job starts while leaving webhooks and in-flight jobs running. Provides shared building blocks: maintenance types/parsers, server guards, a `CheckMaintenanceProvider` with `useCheckMaintenanceBlocked`/`useAnyCheckMaintenanceBlocked` hooks, a `CheckMaintenanceAdminPanel`, and a `MaintenanceTooltip` that surfaces over disabled controls.

  On the work upload flow, a selected check whose service is under maintenance no longer blocks submission: it is skipped (not initiated) and the work is created as though it was never selected, with an informational note shown next to Continue.

### Patch Changes

- Updated dependencies []:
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

- Updated dependencies []:
  - @curvenote/scms-db@0.21.0

## 0.20.2

### Patch Changes

- [#943](https://github.com/curvenote/curvenote/pull/943) [`202f5b7`](https://github.com/curvenote/curvenote/commit/202f5b7a1b913e64e54e545099d2e1886032708a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sites UI improvements

- Updated dependencies [[`f3f91b8`](https://github.com/curvenote/curvenote/commit/f3f91b80cde2486071abdc21f7f2cdd288526985), [`bbdb72b`](https://github.com/curvenote/curvenote/commit/bbdb72b024095408a010b97172010ac45fecba36), [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda), [`dc9e4cd`](https://github.com/curvenote/curvenote/commit/dc9e4cded4d91502fa9a09e676adfe7f05655a2c), [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda)]:
  - @curvenote/scms-db@0.20.2

## 0.20.1

### Patch Changes

- [#932](https://github.com/curvenote/curvenote/pull/932) [`0594630`](https://github.com/curvenote/curvenote/commit/05946301f9dcf369cef12870ea79022aafb069a8) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upload form and flow improvements

- Updated dependencies [[`ca501fc`](https://github.com/curvenote/curvenote/commit/ca501fc7a5da98692d483db8a5bc98d6f50d4ea2), [`94e9078`](https://github.com/curvenote/curvenote/commit/94e90780c1bd5fdcff575f5c06bacfef4ef26a13)]:
  - @curvenote/common@0.6.1
  - @curvenote/check-definitions@0.16.3
  - @curvenote/cdn@0.6.1
  - @curvenote/scms-db@0.20.1

## 0.20.0

### Patch Changes

- [#922](https://github.com/curvenote/curvenote/pull/922) [`3546673`](https://github.com/curvenote/curvenote/commit/3546673f19e16c07ac3f229bb5144b54ae9f5548) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Date picker improvements

- Updated dependencies [[`93b9d35`](https://github.com/curvenote/curvenote/commit/93b9d35d3f9a33b97cbaca5ed6a86baa25ee54c4), [`260dfd7`](https://github.com/curvenote/curvenote/commit/260dfd72a767833a3c76b3b7b21b0f15b9f61568), [`d3c9203`](https://github.com/curvenote/curvenote/commit/d3c92030cfd718b60d695f7510570a121819499c)]:
  - @curvenote/common@0.6.0
  - @curvenote/scms-db@0.20.0
  - @curvenote/cdn@0.6.0
  - @curvenote/check-definitions@0.16.2

## 0.19.1

### Patch Changes

- [#915](https://github.com/curvenote/curvenote/pull/915) [`f7a1741`](https://github.com/curvenote/curvenote/commit/f7a1741c0a6061fae719c6b6dc5808ebf7bbff1f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Site service account beta

- [#914](https://github.com/curvenote/curvenote/pull/914) [`b83e516`](https://github.com/curvenote/curvenote/commit/b83e516d5a41f81ddb5ee68d9b03503c48b64c23) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Search, filter and sort on the submissions listing

- [#910](https://github.com/curvenote/curvenote/pull/910) [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improvements to HMR/DX

- [#910](https://github.com/curvenote/curvenote/pull/910) [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rework of submissions listing for better performance over large listings

- Updated dependencies []:
  - @curvenote/scms-db@0.19.1

## 0.19.0

### Patch Changes

- [#907](https://github.com/curvenote/curvenote/pull/907) [`03834a3`](https://github.com/curvenote/curvenote/commit/03834a326320818fdc071bc0d4ef1e853038f441) Thanks [@stevejpurves](https://github.com/stevejpurves)! - small fix to pagination

- Updated dependencies [[`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3)]:
  - @curvenote/common@0.5.1
  - @curvenote/check-definitions@0.16.1
  - @curvenote/cdn@0.5.1
  - @curvenote/scms-db@0.19.0

## 0.18.0

### Minor Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Introduce `IStorageProvider` with GCS, Azure Blob, and S3 implementations; refactor storage backend and uploads; signed uploads expose `protocol` (`gcs-resumable` | `put`) for browser, tasks, and CLI; add `api.storage` config (legacy GCS keyfile still supported).

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Works register CLI path and related API routes/loaders; submission listing and version flows; site advanced settings for service accounts and personal access tokens.

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/check-definitions@0.16.0
  - @curvenote/common@0.5.0
  - @curvenote/cdn@0.5.0
  - @curvenote/scms-db@0.18.0

## 0.17.1

### Patch Changes

- [#881](https://github.com/curvenote/curvenote/pull/881) [`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump myst to v1.9.0

- Updated dependencies [[`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0)]:
  - @curvenote/cdn@0.4.3
  - @curvenote/check-definitions@0.15.2
  - @curvenote/common@0.4.3
  - @curvenote/scms-db@0.17.1

## 0.17.0

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-db@0.17.0

## 0.16.3

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.15.1
  - @curvenote/scms-db@0.16.3

## 0.16.2

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`d3978f1`](https://github.com/curvenote/curvenote/commit/d3978f16d4b0a839fa3476eec2b90ff2543b01f9) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removed the `pages` configuration options in favor of a `stringReplacement` dict for term replacement that can work with other dynamic content changes in the client more easily

- Updated dependencies []:
  - @curvenote/check-definitions@0.1.3
  - @curvenote/scms-db@0.16.2

## 0.16.1

### Patch Changes

- [#868](https://github.com/curvenote/curvenote/pull/868) [`cb2bd34`](https://github.com/curvenote/curvenote/commit/cb2bd348a95271abc22fc381277b6b4c3cb0e331) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extended system/design page and provided an interface point for extensions to export design components, sinplifying extension development, testing and review

- Updated dependencies []:
  - @curvenote/scms-db@0.16.1

## 0.16.0

### Minor Changes

- [#849](https://github.com/curvenote/curvenote/pull/849) [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding the `checks-relay` service and it's supporting packages

- [#859](https://github.com/curvenote/curvenote/pull/859) [`087bb79`](https://github.com/curvenote/curvenote/commit/087bb79435b44d4d166cd8f9904d98845e564adf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Moving system roles to the database and enabling system admins to update these dynamically. This is a step towards integrating roless into a single consistent RBAC patterns, although further change will be required this step enables manual maigrations and role level feature flag implementation accross all user accounts

### Patch Changes

- [#842](https://github.com/curvenote/curvenote/pull/842) [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Suppress server `Context.trackEvent` for browser GET/HEAD data loads (`Sec-Fetch-Dest: empty`), including React Router single-fetch revalidation and polling-style fetches. Add `EventOptions.forceTrackPolls` to opt back in. Rely on the shared guard from the work layout loader instead of a route-local check.

- [#861](https://github.com/curvenote/curvenote/pull/861) [`a11ab4f`](https://github.com/curvenote/curvenote/commit/a11ab4f3c17518899903d86afa1536b005843d43) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve works /check page UI and wiring to check service extensions

- [#856](https://github.com/curvenote/curvenote/pull/856) [`fa79c02`](https://github.com/curvenote/curvenote/commit/fa79c02ccaf041ab9703638ae6a85e1ec878dfd7) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix page width containment regression in `MainWrapper`. Restores flex-child width clamping by adding `min-w-0`, so wide descendant content no longer overflows the main column and blows out the layout when the primary and secondary navs are shown. This preserves the previous behaviour without reintroducing `overflow-hidden`, keeping sticky/overflowing children visible.

- [#842](https://github.com/curvenote/curvenote/pull/842) [`6f63f5e`](https://github.com/curvenote/curvenote/commit/6f63f5ec90252a871aa850d1393526692af20c9a) Thanks [@github-actions](https://github.com/apps/github-actions)! - Export BadgeVariant type

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix malformed `/app//<path>` URLs when navigation item paths are configured with a leading slash. `resolveAccessibleDefaultRoute` now returns nav paths without leading or trailing slashes so the `/app` landing loader can safely concatenate `'/app/' + target`, and `PrimaryNav` normalizes the path the same way when building `NavLink` destinations, so redirects and rendered nav links stay in sync.

- [#841](https://github.com/curvenote/curvenote/pull/841) [`bee3418`](https://github.com/curvenote/curvenote/commit/bee3418d23a820b9d2343fd43332cf19fc71c245) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a loopback job for pubsub and dispatch system testing

- [#842](https://github.com/curvenote/curvenote/pull/842) [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Updating AyncComboBox and underling Command components to allow for clearing of selections in inline mode via a trailing action prop on comands

- [#850](https://github.com/curvenote/curvenote/pull/850) [`a3123a4`](https://github.com/curvenote/curvenote/commit/a3123a4efd088d78c28a5a10bbd1f6fb35aca76d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removing block out div on mobile navigation drawer

- [#842](https://github.com/curvenote/curvenote/pull/842) [`1828a5a`](https://github.com/curvenote/curvenote/commit/1828a5a9c59cc081062105a8ef5836a75e9e4b63) Thanks [@github-actions](https://github.com/apps/github-actions)! - Titles for videos are optional

- [#860](https://github.com/curvenote/curvenote/pull/860) [`8d52b54`](https://github.com/curvenote/curvenote/commit/8d52b5486dda7e70cbe65d6e4d68e9186d10907f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Scope structure and enforcement changes around works

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding finer grains scopes to scms app

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Allow extensions to expose defined scopes over ServerExtension interface

- Updated dependencies []:
  - @curvenote/scms-db@0.16.0

## 0.15.6

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-db@0.15.6

## 0.15.5

### Patch Changes

- [#831](https://github.com/curvenote/curvenote/pull/831) [`010d781`](https://github.com/curvenote/curvenote/commit/010d7818a46e7265b47ca1959154901ccc79549c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Moving schemas to central location

- [#814](https://github.com/curvenote/curvenote/pull/814) [`a350156`](https://github.com/curvenote/curvenote/commit/a35015615fa37b752938ea93e02a066584740414) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding BlueSky auth provider

- [#803](https://github.com/curvenote/curvenote/pull/803) [`3025543`](https://github.com/curvenote/curvenote/commit/302554357f2233caad98fd9d28dfe7cad82397e1) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improving links in all slack messages

- Updated dependencies []:
  - @curvenote/scms-db@0.15.5

## 0.15.4

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-db@0.15.4

## 0.15.3

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-db@0.15.3

## 0.15.2

### Patch Changes

- [#803](https://github.com/curvenote/curvenote/pull/803) [`0549478`](https://github.com/curvenote/curvenote/commit/0549478873a8ba42f31fda6a013b63c0c156169d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding the SplitButton component

- [#817](https://github.com/curvenote/curvenote/pull/817) [`f1b4256`](https://github.com/curvenote/curvenote/commit/f1b425684e1f7c8d59c8a584dffe0be562447e6d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Setup feature flag for prototype checks features

- Updated dependencies []:
  - @curvenote/scms-db@0.15.2

## 0.15.1

### Patch Changes

- [#807](https://github.com/curvenote/curvenote/pull/807) [`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297) Thanks [@fwkoch](https://github.com/fwkoch)! - Linking/unlinking toasts

- [#807](https://github.com/curvenote/curvenote/pull/807) [`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297) Thanks [@fwkoch](https://github.com/fwkoch)! - Allow old token issuers

- Updated dependencies []:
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

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - Add editor account creation on signup

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - New form UI

- Updated dependencies [[`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72)]:
  - @curvenote/scms-db@0.15.0
  - @curvenote/common@0.4.0
  - @curvenote/cdn@0.4.0

## 0.14.4

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-db@0.14.4

## 0.14.3

### Patch Changes

- [`34afcc7`](https://github.com/curvenote/curvenote/commit/34afcc7dd6b165f50b0e956b75230dfc1c03e998) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Force package bump because of CI release failure on 0.14.2

- Updated dependencies [[`34afcc7`](https://github.com/curvenote/curvenote/commit/34afcc7dd6b165f50b0e956b75230dfc1c03e998)]:
  - @curvenote/scms-db@0.14.3

## 0.14.2

### Patch Changes

- [#784](https://github.com/curvenote/curvenote/pull/784) [`ac62dd3`](https://github.com/curvenote/curvenote/commit/ac62dd3ea84be2609acef0519ea2ba8080a2533c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Make the "Analytics Events" page available to platform administrators

- Updated dependencies []:
  - @curvenote/scms-db@0.14.2

## 0.14.1

### Patch Changes

- [#776](https://github.com/curvenote/curvenote/pull/776) [`14db863`](https://github.com/curvenote/curvenote/commit/14db86352774df714a757b79be6b14491aaf4f5a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fixes duplicate keys when no section names are provided in the secondary menu data

- [#762](https://github.com/curvenote/curvenote/pull/762) [`d03740b`](https://github.com/curvenote/curvenote/commit/d03740b7eafaa0d457d71c2ab2c019ff27624090) Thanks [@fwkoch](https://github.com/fwkoch)! - 📋 Basic forms for submissions to sites, site admin facing so far.

- [#773](https://github.com/curvenote/curvenote/pull/773) [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix to ensure that the `task` flag in extension's configurations is honored on the dashboard

- [#773](https://github.com/curvenote/curvenote/pull/773) [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extend the ExtensionTask interfaces include optional scopes. Implement a function that can retreive available scoped tasks based on app configuration and current user scopes

- [#777](https://github.com/curvenote/curvenote/pull/777) [`5e288f6`](https://github.com/curvenote/curvenote/commit/5e288f60e542aaf07b6823380199503f14e0e025) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improvements to loading bar navigation

- Updated dependencies []:
  - @curvenote/scms-db@0.14.1

## 0.14.0

### Minor Changes

- [#769](https://github.com/curvenote/curvenote/pull/769) [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upgrade to Prisma ORM v7

### Patch Changes

- [#767](https://github.com/curvenote/curvenote/pull/767) [`198d139`](https://github.com/curvenote/curvenote/commit/198d1393790a2a259d4c27036611f1117a2bdc94) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removed unused PageFrameProvider and simplified PageFrameProps. PageFrame and FrameHeader are not configurable from `.app-config.yml#app.pages` where configuration setting will override local props.

- [#767](https://github.com/curvenote/curvenote/pull/767) [`97e5053`](https://github.com/curvenote/curvenote/commit/97e505314971983fe3a4d8c2c5844c7f29bfbed3) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Client filterabel lists can be set to reactive to respond to external changes

- Updated dependencies [[`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0), [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0)]:
  - @curvenote/scms-db@0.14.0

## 0.13.2

### Patch Changes

- [#766](https://github.com/curvenote/curvenote/pull/766) [`b423ca5`](https://github.com/curvenote/curvenote/commit/b423ca58429a279ce2589038d9fb5ae314893461) Thanks [@github-actions](https://github.com/apps/github-actions)! - Extended InviteUserDialog to accept an email address

- [#764](https://github.com/curvenote/curvenote/pull/764) [`84fbc25`](https://github.com/curvenote/curvenote/commit/84fbc25be6b3b4aab07edb40ebf7a7dfa186c3ba) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Outbound emails not logged as messages and introducing `$schema`s for JSON fields on the `Message` table entries

- [#766](https://github.com/curvenote/curvenote/pull/766) [`33f29c6`](https://github.com/curvenote/curvenote/commit/33f29c6841b1943a8780dde2de1306973db9b79a) Thanks [@github-actions](https://github.com/apps/github-actions)! - Added a configuration "Help" menu item to the primary navigation bar
