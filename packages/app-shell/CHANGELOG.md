# @curvenote/app-shell

## 0.2.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Side menu items no longer take `disabled`: only the submission steps menu used it, and its steps now sit in the page.

### Patch Changes

- Thanks [@jarnett93](https://github.com/jarnett93)! - The SCMS draws its frame from the design library's tokens: the side menus are the sidebar color (off-white beside a white page in light mode, a darker ink than the page in dark), the active menu item is the sidebar's accent, and the page and its bars are the background. Page titles are the library's heading 2 and descriptions its paragraph, from the library's type scale, which the SCMS's theme now names. `@curvenote/design` exports `./separator`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Updates React Router and its companion packages to 7.18.7 across the workspace, fixing the open redirect, CSRF bypass, XSS, and prototype pollution vulnerabilities.

## 0.1.3

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A folded side menu shows its expand icon while the mouse is anywhere over it, not only over the top icon.

## 0.1.2

### Patch Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - The page-loading bar has its own entry point, `@curvenote/theme-ui/loading-bar`, so an app can show it without loading the rest of the theme. `TopBar` (app-shell) and `SiteHeader` (site-blocks) take a `progress` slot along their bottom edge for it.

- Thanks [@rowanc1](https://github.com/rowanc1)! - The side menu's buttons show the pointer cursor. An item can be a folder of pages (`caret`): a caret after its label opens and shuts it, sliding its pages open and shut (as the menu's sections now slide too), and going to another page hands it back to the address. The menu can prefetch its links (`prefetch`, as React Router's `<Link prefetch>`); it's off unless a menu asks for it.

## 0.1.1

### Patch Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - Pages and menus scroll before the scripts load (Radix's scroll area only turned its overflow on once mounted). The side menu fades in a shadow (dark slate in dark mode) at its top or bottom while there's more to scroll that way, replacing the fade, and it now follows the list drawn after hydration.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The submission draft lists its steps in a Submission menu beside the main one, with the site, a Draft badge, the work version and a row back to the work. Finished steps are ticked, later ones are shown but not clickable, and Checks says how many items are missing. The form sits on the page without a card, each block in its own panel; on Checks each missing item opens in place with its own Save, and the Summary is one panel with a row per step. App shell menu items can be shown but not clickable (`disabled`).

## 0.1.0

### Minor Changes

- Thanks [@fwkoch](https://github.com/fwkoch)! - Breadcrumbs fold their middle into "…" on a small screen or when they don't fit; click it to see them all, scrolling sideways and ending at the page you're on. Long labels stop at a width with an ellipsis. `Crumbs` moves to its own module and exports a `Crumb` type.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A `GettingStarted` box for a side menu: tasks done, what's next, and a link to the list, folded to a small box with the count and a bar. A menu's children now sit at its bottom, above the footer items, and show when it's folded too; `useSideNav().folded` says whether it is.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A side menu takes a `header` under its title, with two ready-made ones: `SiteHeader` (logo, name and address) and `WorkHeader` (thumbnail, title and authors). Items take `isBeta` for a "Beta" tag. Breadcrumbs stay on one line: long ones shrink to ellipses first and the page you're on stays readable.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A new package: an app's frame. Side menus that fold to icons and nest (the main menu, then one for where you are), and the page beside them in a scroll area, under a sticky bar of breadcrumbs that the title joins as you scroll, over a thin footer.

### Patch Changes

- Thanks [@fwkoch](https://github.com/fwkoch)! - A more compact sticky bar, and an `icon` for a `PageFrame`, shown beside the title once it has joined the bar.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A side menu's items scroll in a scroll area, and fade out at the top or bottom while there's more that way (still clickable through the fade).

- Thanks [@fwkoch](https://github.com/fwkoch)! - The page's title no longer flickers in and out of the sticky bar: it hangs below the bar instead of making it taller, and it's watched once per page rather than on every render.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A bar across the top: `TopBar`, passed as the `AppShell`'s new `topBar`, with an `OrgSwitcher` (your personal org, then your organizations, each with its plan and your role), a `ProfileMenu` at the right, and a `TopBarAction` for "Create new".

- Thanks [@fwkoch](https://github.com/fwkoch)! - `WorkHeader` takes a `site` it was submitted to: the site's logo on the thumbnail's top left. Hovering it puts the site, its address and the submission's details in the thumbnail's place.

- Thanks [@fwkoch](https://github.com/fwkoch)! - `WorkHeader` takes a `version`: a "v1" badge on the thumbnail, explained on hover ("You’re viewing version 1 of this work").
