# @curvenote/common

## 0.14.1

### Patch Changes

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Bounds API and form validation error serialization (`MAX_VALIDATION_ERROR_ISSUES`, `MAX_VALIDATION_ERROR_MESSAGE_LENGTH`) so invalid array bodies cannot amplify a small request into a very large 400 response. Upload stage and commit file metadata also bound `path` and `content_type` lengths through shared `@curvenote/common` constants.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - `POST /v1/uploads/commit` caps its `files` array at `MAX_UPLOAD_COMMIT_FILES` (4096, exported from `@curvenote/common`): each entry costs a staged-object HEAD check and a copy into the CDN, so an uncapped array was an unbounded storage fan-out per request. `POST /v1/uploads/stage` gets the same bound (`MAX_UPLOAD_STAGE_FILES`, 4096): each entry costs a HEAD check and a presigned URL per miss. Over the cap either request is a 400 before any storage call. The CLI and the task converter commit a larger deploy in chunks (`chunkUploadCommitFiles`) and stage it in chunks too (`chunkUploadStageFiles`): `POST /v1/uploads/stage` takes an optional `cdnKey`, and the clients send back the key the first chunk minted, so the whole deploy still commits under one key.

- Updated dependencies:
  - @curvenote/blocks@1.6.4

## 0.14.0

### Minor Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - Curvenote Figure (the figure viewer) is behind a `figure_viewer` design option, off by default. Off, figures render as plain figures with their panels stacked, and the lightbox collects only pictures. A site turns it on in its SCMS design settings.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A link metadata cache: what doi.org says about DOIs we don't host (titles, authors, dates) is kept in a new `LinkMetadata` table, one row per normalized DOI with doi.org's raw CSL-JSON, a status and an expiry from `api.linkMetadata.ttlMinutes` (found rows never expire by default). Requests to doi.org carry `User-Agent: Curvenote-SCMS (mailto:support@curvenote.com)` unless `api.linkMetadata.contactEmail` names another address. `register-works` queues the DOIs at the ends of its edges on every call, dry runs included, as `FETCH_LINK_METADATA` jobs of up to 50 keys, so a harvest fills the cache for edges already ingested. Identifier items in `/v1/relations` and `/v1/relations/subjects` gain `external`, an `ExternalWorkDTO` (new in `@curvenote/common`) shaped like a hosted work, or null; `/v1/relations` sets it for the DOI asked about when we don't host it. `scms-server` exports the `links` loaders.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A new converter conversion, `myst-curvenote-pdf`, builds a PDF from a work version's MyST package with Curvenote and the typst-plain template, and adds it to the version's files, as the Word to PDF conversions do.

### Patch Changes

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Anonymous DOI lookups no longer mint unbounded `LinkMetadata` rows and outbound doi.org fetches. `GET /v1/relations` only enriches the asked DOI when it sits on a work-relation edge, so an arbitrary string can't create a cache row or a request. `normalizeWorkRelationIdentifier` rejects a DOI with a `.`/`..` path segment as a URL parser reads it (`%2e` and `\` included), which a built URL would collapse to a different path. It also rejects a doi.org URL whose path isn't a DOI, and a DOI longer than the cache key's 500-character bound allows. Keys outside that bound are never fetched or stored.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - A `uri` work-relation identifier must now be an http or https URL of at most 2,048 characters, with no credentials in it (`https://example.org@evil.com`): `normalizeWorkRelationIdentifier` rejects anything else, so `POST /v1/etl/register-works` refuses `javascript:` and other non-web schemes instead of storing them, and the work details timeline renders a stored `uri` identifier through the same check — a non-web value shows as text rather than reaching `href`.

## 0.13.1

### Patch Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - The `hide_toc` site option (in `myst.yml` or a page's `site:` frontmatter) hides the table of contents sidebar: the page uses the `article` layout, whatever `layout` says. Themes declared the option but ignored it.

- Thanks [@fwkoch](https://github.com/fwkoch)! - `normalizeWorkRelationIdentifier` drops a bioRxiv or medRxiv version (`…v2`) from a DOI, so an edge stored with a versioned preprint DOI is found by the plain DOI. `works.dbFindWorkIdsByDoi` matches DOIs by equality, as written and in lowercase, so it uses the DOI indexes. `works.dbWorksVisibleToUser` returns why each work is visible (`read` or `published`), and `works.dbGetWorkRelations` titles the other work by the version on the edge, counts only its finished versions for "now vN", and no longer returns the linker's user id.

  The site works listing's formatter moved from the SCMS app into `@curvenote/scms-server`, as `sites.works` (`formatSiteWorkDTO`, `formatSiteWorkDTOFromSubmissions`, `siteWorkListingSelect`), so `/v1/relations` no longer imports from another route's folder.

## 0.13.0

### Minor Changes

- Thanks [@fwkoch](https://github.com/fwkoch)! - `@curvenote/common` has the work relations vocabulary: Crossref's relation terms, each with its inverse, how it reads from either end of the edge ("Reviews" / "Reviewed by") and its DataCite equivalent, with helpers to store only the forward term and to normalize identifiers. A DOI goes through doi-utils, so it's found in a URL and rejected when it isn't one, then lowercased so the same DOI always matches.

### Patch Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - `SiteWorkDTO` has an optional `submission_tags` field: the submission's editorial tags, ordered by label, as the works listing and the published-work endpoint return them. Websites and themes reading those endpoints no longer need a cast.

## 0.12.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `curvenote submit` and `curvenote works register` take `--submission-tags "Blog Post,Tutorial"` to set a submission's tags (site admins only), and `curvenote submission list` shows them and filters with `--submission-tag blog-post`. The API gains `PUT /sites/:site/submissions/:id/tags`, and submission listings return `submission_tags`. `--tags` still sets the version tags.

## 0.11.1

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `@curvenote/common` exports `UNFINISHED_VERSION_STATUSES` (DRAFT and INCOMPLETE) and `isUnfinishedVersionStatus`, and `@curvenote/scms-core` re-exports both. `curvenote submit` skips INCOMPLETE submissions like DRAFT ones when choosing one to update, since CLI previews (`--draft`) are now saved as INCOMPLETE.

## 0.11.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Merge the themes' fork of `@curvenote/common` into the canonical package. Adds `SiteThemeConfig` (with `ThemeFontsConfig` fonts), theme `design` and `redirects` config and their helpers, `logo_url` on `SiteConfig`, and the `semble` social link kind. `SiteConfig['theme_config']` is now typed as `SiteThemeConfig`; the never-read `JournalThemeConfig` members are marked deprecated.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `article_bar_downloads` design option

  Downloads other than the PDF were only reachable through the Downloads submenu in the article actions menu. Setting `article_bar_downloads` gives them their own labelled buttons in the article bar, next to the existing PDF button. `true` shows a button for every download, a number caps how many are shown, and the default of `false` keeps the previous behaviour. Every download stays in the actions menu either way, and the buttons are hidden on small screens.

  Download icons also fall back to the filename when the format does not match a known icon, so these buttons show something meaningful for downloads with an unusual or missing format. A new `getExtension` helper does that lookup: it lowercases the extension, keeps compound extensions such as `tar.gz` whole, and treats a leading dot as a hidden file rather than an extension.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `content_grid` and `center_nav_logo` design options

  `content_grid` selects the column grid for article content: `default` (unchanged) offsets the body to the left to leave room for the margin column, `center` centres it with symmetric margins, and `left` pins it to the left edge. It maps onto the `article-grid` / `article-center-grid` / `article-left-grid` classes that already existed in `@myst-theme/styles` but were never reachable from config. Only applies to the `article` layout, since the `app` layout uses the sidebar grid.

  `center_nav_logo` lifts the site logo out of the header flow and centres it, leaving the sidebar toggle on the left. Nav links move to the left in that mode so they cannot collide with it.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Configurable site fonts

  A site can now set its own fonts through `theme_config.fonts`, self-hosted or from Google, across four semantic slots:

  | token            | used by                                                   |
  | ---------------- | --------------------------------------------------------- |
  | `--font-heading` | h1–h6, title block                                        |
  | `--font-body`    | prose body, abstract                                      |
  | `--font-small`   | footnotes, captions, backmatter, outline                  |
  | `--font-mono`    | code                                                      |
  | `--font-ui`      | nav, buttons, sidebar — **deliberately not configurable** |

  UI chrome stays on the system stack, which is Roboto on Android/ChromeOS and costs no bytes, so a site's fonts never make the interface feel foreign.

  `buildFontCss()` in `@curvenote/theme-ui` turns the config into `@font-face` rules and token assignments, rendered server-side by `<FontStyles />` so there is no flash of the fallback family. It also emits `preconnect` + a single combined stylesheet link for Google slots, `preload` for self-hosted woff2, and supports `size-adjust` / `ascent-override` metric overrides to stop the page reflowing when a face swaps in. Font URLs are validated so a config value cannot break out of `url()`.

  The defaults are the fonts each app already used, with two exceptions that are fixes:

  - **Article text now renders in a font that is actually loaded.** Six apps set `.prose` to `"Noto Sans"` while `root.tsx` only ever loaded Inter and Noto Serif, so body text had been falling back to a locally-installed Noto Sans or to generic `sans-serif`. Noto Sans is now the default `--font-body`. `theme`, `docs` and `preview-theme` load it through `<FontStyles defaults={DEFAULT_SITE_FONTS} />`, which only fetches a default for slots the site leaves unset — a site with its own body font makes no request to Google at all. `preview`, `curvespace` and `local` have no site config and link it directly, in place of the unused Inter + Noto Serif pair. Because `--font-sans` follows the body slot, chrome in those apps moves from Inter to Noto Sans too.

  Also adds `SiteThemeConfig`, which supersedes `JournalThemeConfig` — same shape minus its two never-read members (`fonts`, `styles`), plus this config. `SiteConfig.theme_config` points at it, and the old members are marked deprecated so nothing new lands on them.

  Note that fonts have to be set through the typography plugin config, not through `--font-sans`: `.prose` is emitted into Tailwind's `utilities` layer, which beats preflight's `html` rule whatever the specificity. `proseCss()` reads the tokens for exactly this reason, and consequently no longer takes a `fontFamily` argument — an app with a different body font overrides the token instead.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Emit spec-compliant ESM: add explicit `.js` / `/index.js` extensions to every relative import and export specifier (including bare `.` / `..` directory imports) so the published `dist` resolves under Node's native ESM loader. Without this, importing these packages outside a bundler — e.g. when left external in an SSR/Node build — throws `ERR_UNSUPPORTED_DIR_IMPORT` (notably `@curvenote/theme-ui`'s `./components` barrel).

  `@curvenote/renderers` additionally no longer imports `./hero.css` from JS — a runtime CSS import made the package unresolvable by Node (`ERR_UNKNOWN_FILE_EXTENSION`) when left external. The hero styles still ship via `@curvenote/renderers/dist/index.css` (which `@import`s `hero.css`); consumers must import that stylesheet. With this, every `@curvenote/*` package is fully resolvable by Node's ESM loader and no longer needs to be bundled by SSR consumers.

  No API changes.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a `hide_site_footer` design option

  When set, `SiteFooter` skips the journal footer entirely. A configured brand footer still renders on its own; if there is none, nothing is output at all.

  The `footer.brandFooter` and `footer.brandFooterText` fields of `JournalThemeConfig` are now optional, since a site can hide the footer without configuring either.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `banner_style: 'inline'` and `banner_attribution` design options

  `inset` (the default) keeps the existing parallax banner behind the title block. `inline` instead renders the banner in the article flow, between the authors list and the abstract, sized to the body column, with an optional `banner_attribution` credit line underneath. Like the project banner it draws from, it only appears on the project's index page.

  Banner placement now resolves through one shared helper in `banner.tsx` — `useBannerStyle()` returns `'inset' | 'inline' | 'none'`, filling in the default when `hide_banner` is not set — so the layouts and the new `InlineBanner` cannot disagree about which banner to draw. `DocsArticleLayout` previously used a half-version of that check (`!hide_banner && project?.banner`) and would have drawn both banners for a site opting into `inline`; it now goes through the same helper.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Redirects via `theme_config.redirects`

  A site can now declare redirects on its own record, the way it declares `design`, so a venue can point its landing page, its info pages, or anything that would 404 at another URL without a code change. `ThemeRedirectsConfig` takes an ordered `rules` list (`/about`, `/tags/:tag`, and `/docs/*` patterns, binding `:param`, `:splat`, and `:path`) plus the reserved `$landing`, `$info`, and `$notFound` groups, matched in that order — so a rule can carve an exception out of a blanket `$info` redirect.

  The matcher lives in `@curvenote/common` so the theme, the other apps, and any config validation share one implementation. Destinations default to 302, forward the incoming query string, must be http(s), and are skipped when they would send a request back to itself — which means the same config is safe to serve from two hostnames without looping. Theme-owned paths (`/api/*`, `/robots.txt`, `/sitemap.xml`, `/sitemap_style.xsl`, `/objects.inv`, `/favicon.ico`, `/.well-known/*`, `/previews/*`, and `/login`) are only redirected by a rule that names them literally, so a blanket `$info` or `$notFound` cannot break the sitemap or the auth flow.

  In the theme, redirects are resolved in three places. Root middleware handles matched routes, so a redirect short-circuits before any route loader fetches content. A new `routes/$.tsx` splat route handles paths that match no route at all, which React Router short-circuits before the middleware pipeline runs. The `$info` and `home` loaders apply `$notFound` when the CDN has no page for a slug that otherwise routes fine; the article routes deliberately do not, since a mistyped DOI showing an error page is better than it silently bouncing off-site. `sitemap.xml` filters its path list through the same matcher, so a URL that redirects is never advertised as canonical.

  Adding the splat route changes what an unknown URL looks like even without any redirect configured: root's loader now runs for those requests, so they render the styled error page inside the real site header and footer instead of the bare fallback.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Wire `outline_maxdepth` into the document outline, and list backmatter sections in it

  `outline_maxdepth` existed in `DesignOptions` but was never read. `DocumentOutline` now resolves depth as `outline_maxdepth ?? maxLevels ?? 2`, so a site's config wins over the default a layout asks for. Depth is counted from the shallowest heading present rather than from `h1`, so an article body starting at `h2` still gets its first level listed.

  The `maxdepth` prop is renamed `maxLevels` to match that meaning — it is a count of levels, not an absolute heading depth. `DocsArticleLayout` is updated.

  The outline also lists the rendered backmatter sections (References, Footnotes, License, …) as a second group below the document headings, separated by a gap with its own left rule. They participate in scroll-spy like any other entry. On by default; set `hide_outline_backmatter: true` to opt out.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add the UNSTABLE `unstable_dhr_cta_buttons` design option

  A hard-coded call-to-action button, rendered above the title block where breadcrumbs would sit, with a pixel-art arrow. On the article's main page it reads "Back" and links to the site root; on the other pages of a multi-page article it reads "Full text" and links back to the main page.

  Expect the option name and the component to change once this generalizes beyond a single journal.

## 0.10.0

### Minor Changes

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `myst-curvenote-web` conversion type, grant system admins `app:works:web-article-generation` by default, and pass `invoked_by_id` through job `onJobPatch`.

### Patch Changes

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Restrict myst-curvenote-web converter input to files under the Foundry sources prefix (default `sources/myst`); drop loose filename/media fallbacks and reject path escape.

## 0.9.0

### Minor Changes

- [#1091](https://github.com/curvenote/curvenote/pull/1091) [`b2adb3e`](https://github.com/curvenote/curvenote/commit/b2adb3e78e5a2f4c860eeea0cb50bf5098d79bdb) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - **Breaking:** `SiteDTO.tags` no longer includes the internal catalog `id`. Each tag is
  now `{ name, label }` (`TagRefDTO`); key on `name`, which is unique per site and
  URL-safe. This affects every payload built by `formatSiteDTO`: `GET /v1/sites/:siteName`,
  the sites listing, `my/sites`, and the site update response.

## 0.8.0

### Minor Changes

- [#1069](https://github.com/curvenote/curvenote/pull/1069) [`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add editorial tags on submissions: a site-scoped catalog, add and remove from
  the site-admin submission details page, display on the submissions listing, the
  catalog on `GET /v1/sites/:siteName`, and `submission_tags` on the published
  work payload.

## 0.7.0

### Minor Changes

- [#1049](https://github.com/curvenote/curvenote/pull/1049) [`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add plugin-defined site renderers, including dependency-aware TSX bundling, CDN URL rewriting, and safe lazy loading of esbuild.

### Patch Changes

- [#1033](https://github.com/curvenote/curvenote/pull/1033) [`84849b3`](https://github.com/curvenote/curvenote/commit/84849b3a9aef742acb7e5e297362e871a669c9a7) Thanks [@fwkoch](https://github.com/fwkoch)! - Cross site DOI resolution

## 0.6.1

### Patch Changes

- [#895](https://github.com/curvenote/curvenote/pull/895) [`ca501fc`](https://github.com/curvenote/curvenote/commit/ca501fc7a5da98692d483db8a5bc98d6f50d4ea2) Thanks [@dependabot](https://github.com/apps/dependabot)! - Uniformly return version on public SiteWork endpoints

- [#926](https://github.com/curvenote/curvenote/pull/926) [`94e9078`](https://github.com/curvenote/curvenote/commit/94e90780c1bd5fdcff575f5c06bacfef4ef26a13) Thanks [@stevejpurves](https://github.com/stevejpurves)! - WorkVersion `subject` read from new frontmatter location

## 0.6.0

### Minor Changes

- [#918](https://github.com/curvenote/curvenote/pull/918) [`93b9d35`](https://github.com/curvenote/curvenote/commit/93b9d35d3f9a33b97cbaca5ed6a86baa25ee54c4) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Return a `versions` summary array (submission version id, primary `v{n}` tag, date, and all tags) from the site DOI endpoint (`GET /v1/sites/:site/doi/:first/:second`). This lets clients render version navigation from a single request instead of a follow-up call to the submission `links.versions` listing. Adds a `pickVersionTag` helper and `SiteWorkVersionDTO` type to `@curvenote/common`.

- [#923](https://github.com/curvenote/curvenote/pull/923) [`d3c9203`](https://github.com/curvenote/curvenote/commit/d3c92030cfd718b60d695f7510570a121819499c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add optional `subject` to `SiteWorkDTO`, populated from `WorkVersion.metadata['frontmatter.myst'].project.subject`. Exposed on all SiteWork API responses (works listing, DOI resolve, published work get, submission version get/list, previews). Subject is batch-fetched via a Postgres JSON-path query so the full metadata blob is not loaded into Node. The public works listing (`GET /v1/sites/:siteName/works`) accepts a `subject` query param for case-insensitive exact filtering; pagination links preserve it.

## 0.5.1

### Patch Changes

- [#893](https://github.com/curvenote/curvenote/pull/893) [`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3) Thanks [@fwkoch](https://github.com/fwkoch)! - Add tags to work and submission version metadata

## 0.5.0

### Minor Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Introduce `IStorageProvider` with GCS, Azure Blob, and S3 implementations; refactor storage backend and uploads; signed uploads expose `protocol` (`gcs-resumable` | `put`) for browser, tasks, and CLI; add `api.storage` config (legacy GCS keyfile still supported).

### Patch Changes

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/blocks@1.6.3

## 0.4.3

## 0.4.2

## 0.4.1

### Patch Changes

- [#810](https://github.com/curvenote/curvenote/pull/810) [`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume latest mystmd packages for anywidget

- Updated dependencies [[`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c)]:
  - @curvenote/blocks@1.6.2

## 0.4.0

### Minor Changes

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sugnififcant updgrade to support extension checks interfaces and new SCMS Work degigns

## 0.3.4

## 0.3.3

### Patch Changes

- [#756](https://github.com/curvenote/curvenote/pull/756) [`87bde5f`](https://github.com/curvenote/curvenote/commit/87bde5fed45ce5ff555345a20801b5837e5ca004) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump `myst-*` deps

- Updated dependencies [[`87bde5f`](https://github.com/curvenote/curvenote/commit/87bde5fed45ce5ff555345a20801b5837e5ca004)]:
  - @curvenote/blocks@1.6.1

## 0.3.2

## 0.3.1

## 0.3.0

### Minor Changes

- [#746](https://github.com/curvenote/curvenote/pull/746) [`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - myst packages, align typescript builds and config and fix type issues. Adopting this version of myst means switching to V3 AST.

### Patch Changes

- Updated dependencies [[`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd)]:
  - @curvenote/blocks@1.6.0

## 0.2.24

## 0.2.23

### Patch Changes

- [#734](https://github.com/curvenote/curvenote/pull/734) [`1c8ccb9`](https://github.com/curvenote/curvenote/commit/1c8ccb9ebd80cee00132d44684edd506e15a600c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume myst@1.6.3

- Updated dependencies [[`1c8ccb9`](https://github.com/curvenote/curvenote/commit/1c8ccb9ebd80cee00132d44684edd506e15a600c)]:
  - @curvenote/blocks@1.5.30

## 0.2.22

### Patch Changes

- [#730](https://github.com/curvenote/curvenote/pull/730) [`87b129a`](https://github.com/curvenote/curvenote/commit/87b129a9af0f6c26aa8a31a680ede5fc66ae8329) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extended JournalTheem config type with curvenoteTagBgColor

## 0.2.21

### Patch Changes

- [#724](https://github.com/curvenote/curvenote/pull/724) [`a651c71`](https://github.com/curvenote/curvenote/commit/a651c71255b95218d416269540062213cea2da78) Thanks [@rowanc1](https://github.com/rowanc1)! - Add bluesky to known socials

## 0.2.20

### Patch Changes

- 6ceb5c8: Remove content from SiteDTO

## 0.2.19

## 0.2.18

### Patch Changes

- b0f9eaf: Bump myst package versions

## 0.2.17

## 0.2.16

### Patch Changes

- fa469b2: Changes to DTO types

## 0.2.15

### Patch Changes

- 0b44678: `email` field on `MyUserDTO` is now optional

## 0.2.14

## 0.2.13

### Patch Changes

- d289e1c: Add date_published to submssion types

## 0.2.12

### Patch Changes

- 942427f: Extending `SiteWorkDTO` with Submission Version Id.

## 0.2.11

### Patch Changes

- fdb85f8: Added `clientProxyUrl` and `gitPullerTargetUrl` to the theme Jupyter configuration for dedicated hubs.
  Added `openInServerRoot` to prevent attempts to open files that do not exist.
  `jupyter` key content is now uniform across the different locations in the theme config.
- 8ef9ac3: Extended SiteDTO with restricted field

## 0.2.10

### Patch Changes

- b430454: Bump myst versions
- Updated dependencies [b430454]
  - @curvenote/blocks@1.5.29

## 0.2.9

### Patch Changes

- 2a28d5d: Update myst and dependencies
- Updated dependencies [2a28d5d]
  - @curvenote/blocks@1.5.28

## 0.2.8

### Patch Changes

- 20d9914: Update packages

## 0.2.7

## 0.2.6

### Patch Changes

- 6af3af6: Added `dedicatedHub` option to `JupyterFeatureConfig`

## 0.1.46

### Patch Changes

- 62e873c: Updates to footers and theme

## 0.1.45

### Patch Changes

- 91f969d: Adding `enable` flag to `JournalThemeConfig.listing`
- 1a5b6aa: Updates to myst-theme

## 0.1.44

### Patch Changes

- b3a8e71: Bumping `myst` dependencies, whihc should pin `thebe` to `0.4.7`

## 0.1.43

### Patch Changes

- 2a53cca: Moved packages from `journals` monorepo

## 0.1.42

## 0.1.41

### Patch Changes

- 9f8f927: Added Discourse to SocialIcons

## 0.1.40

### Patch Changes

- 635e8fc: Extend JournalTheme jupyter configuration to optionally enable lite and allow for per article settings for mecaBundle, binderOverride and allowLite.

## 0.1.39

### Patch Changes

- 61fd248: Remove maps from UploadStagingDTO

## 0.1.38

### Patch Changes

- bc032e0: UploadStagingDTO now returns lists of items as well as maps

## 0.1.37

### Patch Changes

- 46d2dad: - Rename `Site` (metadata) to `SiteConfig` and nove `url` field to `SiteDTO`
  - Remove `submission_cdn` from `SiteDTO`

## 0.1.36

### Patch Changes

- 4c38de2: Extend HeroConfig types for boxed layout

## 0.1.35

## 0.1.34

## 0.1.33

## 0.1.32

### Patch Changes

- 4e17f84: deprecating `kind` as string and `kind_id`.
  removing `kind?` from `WorkVersion`

## 0.1.31

### Patch Changes

- 225dee4: Added `content` `Json` field with specific `title` and `description` optional keys to `SubmissionKindDTO` and updated `CollectionDTO.content` to the same.

## 0.1.30

### Patch Changes

- 4b660ef: Follow through on deprecating previous submission version behaviour
- 4b660ef: Remove some invalid links
- 6e78a59: Extending JournalThemeConfig to include `styles.body`
- 4b660ef: Get/list/create submission versions

## 0.1.29

### Patch Changes

- c7b7500: Add primary slug to SubmissionListItemDTO when set
- c7b7500: Extended JournalThemeConfig with kicker, fonts and changes to CTA types

## 0.1.28

### Patch Changes

- b7d2294: Upgrade dependencies

## 0.1.27

## 0.1.26

### Patch Changes

- 869db09: A collection is now requried on a submission
- 869db09: Adding workflow to Site and Collection DTOs
- 70fdb1f: Added pagination fields to SiteWorkListingDTO

## 0.1.25

## 0.1.24

### Patch Changes

- a10acb7: JournalThemeConfig now supports allows an array of CTAs to be provided

## 0.1.23

### Patch Changes

- c346e57: Remove some links from WorkDTO

## 0.1.22

### Patch Changes

- efccf08: `logo-url` set to optional in `JournalThemeConfig`
- 3bed420: Extending types for collections support
- 8afd245: Update types to allow work without

## 0.1.21

### Patch Changes

- 220bc90: Bump dependencies

## 0.1.20

### Patch Changes

- a13e9ea: Type changes for JournalThemeConfig
- e46291b: Extended types

## 0.1.19

### Patch Changes

- e26473d: Added upload specific types

## 0.1.18

### Patch Changes

- 36adf4b: Export Check types

## 0.1.17

### Patch Changes

- 9bb8dfa: Submission Listing and Submission type changes

## 0.1.16

## 0.1.15

### Patch Changes

- 464cdb1: Added a "logo url" to be used from the site's logo in place of the "url" which is the location that the site is hosted at

## 0.1.14

## 0.1.13

### Patch Changes

- b2369e2: Moved myst deps to plain dependencies, not peer deps

## 0.1.12

## 0.1.11

### Patch Changes

- 6891a2c: Bump all myst deps

## 0.1.10

### Patch Changes

- b9802f5: 👊 bump `myst-config`

## 0.1.9

### Patch Changes

- 3299af3: Extending JournalThemeConfig for extended hero unit options

## 0.1.8

### Patch Changes

- 6c6b3dc: Extended JournalTheme type to allow for per-kind article layout configuration in addition to a base set of defaults
- 0f5373a: Extended SiteDTO type

## 0.1.7

### Patch Changes

- e8e2abd: Extending theme config types
- 9b76e47: Site url added to SiteDTO type

## 0.1.6

### Patch Changes

- 7d3c99c: Added types for common Journal Theme configuration object

## 0.1.5

### Patch Changes

- 8bbd5b1: Making JobBody types stricter by changing strings to expected server-side enums
- 15ef4e5: Upgrade to latest `myst-*`, `@myst-theme/*`
- 4b158d1: bump `myst-*` and `@myst-theme`

## 0.1.4

### Patch Changes

- e976d6c: Added types for post/patch job request bodies

## 0.1.3

### Patch Changes

- 98625a4: Expanded submission listing dto to include additional summary information

## 0.1.2

### Patch Changes

- bb1cdd1: Added checks array to SubmissionKindsDTO, Refactored WorkDTO and added SiteWorkDTO. Updated Host to include named object type HostSpec and extended object to include `query` field for signed url support.

## 0.1.1

## 0.1.0

### Patch Changes

- 53cec38: Expanded WorkVersionDTO to carry `key` field

## 0.0.14

### Patch Changes

- a9dcd9a: Move to ESM only

## 0.0.13

## 0.0.12

## 0.0.11

## 0.0.10

### Patch Changes

- 8165596: Add content for a site
- 3e80866: Add additional social icons

## 0.0.9

### Patch Changes

- d22fe42: Format authors functions
- a8809ac: Add authors as an object
- bc60c14: Add social images and links

## 0.0.8

### Patch Changes

- fd1a4ba: Move from source --> site
- 3db830d: Add versions to work DTOs

## 0.0.7

### Patch Changes

- e554b28: Updates to journal types

## 0.0.6

## 0.0.5

## 0.0.4

### Patch Changes

- 6cbb1b7: Update to use @curvenote/common for types
