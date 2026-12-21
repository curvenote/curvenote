# @curvenote/design

## 0.2.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The double sidebar works on phones: below 768px its panels slide in from the left, both open, from a `DoubleSidebarTrigger` in the app's top bar. Each sidebar keeps its open state in a cookie of its own (`cookieName`), `readSidebarCookie` reads it back for the first paint (the default names are exported as `SIDEBAR_COOKIE_NAME` and `SIDEBAR_SITE_COOKIE_NAME`), Ctrl or Cmd+B folds only the platform's panel, and a sidebar with only `defaultOpen` and `onOpenChange` now folds.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The library's looks and its themes are separate. With no theme, the components look like shadcn/ui's (Nova, in neutral tokens) and `Spinner` is shadcn's. A theme sets the library's tokens, and `SpinnerProvider` gives it a spinner of its own.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Adds `asChild` on `PaginationLink`, so a pagination link can be a router link.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS dialogs are the design library's: 384px wide by default, the footer on a gray band, and a long one scrolls inside so it fits the window. Tall dialogs that scrolled a lot become sheets: `ui.SimpleDialog` takes `layout="sheet"`. Wide ones stay dialogs: `variant="wide"` is the library's widest dialog, 512px. Register DOI opens beside the page, from the new `ui.Sheet` (`SheetBody` scrolls, `SheetActions` is a dialog-style footer). Short wide ones (resume drafts, manage slugs) stay centered dialogs, 512px wide. `@curvenote/design` exports `./dialog` and `./sheet`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's badges, inputs, selects, checkboxes, radios, switches, textareas, labels and date picker come from `@curvenote/design`, which exports each of them on its own path (`@curvenote/design/badge`). Badges take the library's names (`warning` is `orange`, `success` is `green`, `neutral` is `secondary`, `primary` is `blue`, `outline-muted` is `outline`, `mono-light` is `ghost`, `mono-dark` is `default`) and its one size. The old names, `ui.BadgeSize` and the badge `size` prop still work but are deprecated: they will be removed in a later release. `ui.TextField` keeps its name and is built from the library's Field parts. The calendar moves to react-day-picker 9: `ui.pastDateCalendarBounds` returns `startMonth` and `endMonth`, and the caption layout is `dropdown`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The design library exports its accordion, alert, avatar, card, dropdown menu, hover card, pagination, popover, toast (`sonner`), toggle and toggle group components, each by its own path (`@curvenote/design/card`), so an app imports only the components it uses.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The design library's components carry their looks in their own classes (`cn:` classes, built by `bun run styles` from Nova's and the library's styles), so an app's stylesheet holds the looks of only the components it uses: a published site's drops from 672 KB to 399 KB. A class passed to a component still wins over its look, and every component looks as it did.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's frame and side menus are built from the design library: the double sidebar (the main menu and the section's menu, each collapsing to a rail of icons and remembered in a cookie), its menu items, and the library's breadcrumbs in the page's bar. On a phone the menus open from a bar at the top. The SCMS no longer uses `@curvenote/app-shell`. `SecondaryNav` and the menu headers (`WorkHeader`, `SiteHeader`) now draw inside the app's `AppFrame`, as every `/app` route already does. `@curvenote/design` exports `breadcrumb`, `collapsible`, `sidebar`, `double-sidebar` and `sidebar-cookie` on their own paths, the double sidebar's panels stick to the top in a page that scrolls the window, the phone menu closes when a router link is chosen, and `DoubleSidebarMain` takes `keyboardShortcut`.

### Patch Changes

- Thanks [@jarnett93](https://github.com/jarnett93)! - The SCMS draws its frame from the design library's tokens: the side menus are the sidebar color (off-white beside a white page in light mode, a darker ink than the page in dark), the active menu item is the sidebar's accent, and the page and its bars are the background. Page titles are the library's heading 2 and descriptions its paragraph, from the library's type scale, which the SCMS's theme now names. `@curvenote/design` exports `./separator`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS's buttons are the design library's Button. `ui.Button` and `ui.buttonVariants` come from `@curvenote/design/button`. A busy button is a disabled `ui.Button` with `<Spinner data-icon="inline-start" />` (from `@curvenote/design/spinner`) inside. The `action` variant becomes `outline`, the round 40px `icon` size becomes `icon-lg` with `rounded-full`, and the `tiny` size becomes `xs`. `ui.StatefulButton`, the `action` variant and the `tiny` size still work but are deprecated: they will be removed in a later release.

  System > Design has a Library tab that shows the design library's Button in every variant, size and state.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS listings take their search bar, filters and pagination from the design library: one Filter button at the end of the search opens every filter, the search is the library's input group, and pagination reads "Showing 1 to 20 of 54". scms-core adds `ListingFilter` and `ListingSortableHead` for the areas' tables, and imports the library directly instead of through new `ui` re-exports.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - SCMS site settings take their colors, tables and controls from the design library, and the user search dropdown uses the library's menu items.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - System admin screens take their colors, tables and controls from the design library. Tables are the library's table, native selects are its `NativeSelect` (now exported as `@curvenote/design/native-select`), status pills are library badges, and warnings in dialogs are alerts.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The Compute page's upsell now uses the design-system empty state and new add-on copy, with Contact sales opening a prefilled request. Compute Hubs' empty registry uses the same empty state.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `palette.css` exports the status and badge colors on their own, so an app with tokens of its own can take them; `theme.css` imports it.

  `base.css` exports the animation and variant classes without the components' looks, so an app that renders no library component yet doesn't load them; `components.css` imports it. Its utilities emit nothing until a class uses them; its keyframes and registered properties (under 1 KB gzipped on SCMS) always load.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Lints the library's Tailwind classes, and drops `origin-top-center` from the navigation menu's viewport: it isn't a Tailwind class, so it did nothing.

## 0.1.0

### Minor Changes

- Thanks [@jarnett93](https://github.com/jarnett93)! - Add `@curvenote/design`, Curvenote's component library: every shadcn/ui component (its Radix base and Nova style, as pulled) with a style of its own on top, light and dark, plus its own `DoubleSidebar`, `Chip` and `Filter`. `theme.css` brings a neutral set of tokens; `components.css` brings only the components' styles, for an app with its own tokens that defines the names the components use. The code block and the chart import from `@curvenote/design/code-block` and `/chart`.

- Thanks [@rowanc1](https://github.com/rowanc1)! - Tabs come in a large size (`<TabsList size="lg">`, 40px high), and the button and tabs have entry points of their own (`@curvenote/design/button`, `/tabs`), so an app that uses only those loads nothing else.

### Patch Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - Selected text keeps the system's selection colours on a page that loads the component styles without the theme's tokens, instead of a see-through highlight.
