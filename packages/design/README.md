# @curvenote/design

A React component library built on [shadcn/ui](https://github.com/shadcn-ui/ui): its components
(Radix base, Nova style) with what the library adds to them, in light and dark. With no theme they
look like shadcn/ui's own, in its neutral tokens. The components are client side and also render
on the server (SSR). They need React 19, because they take refs as props and `@shadcn/react` asks
for it.

The library is MIT licensed (`LICENSE`). shadcn/ui's code is used under its MIT license, kept in
`LICENSE-shadcn`. The package is private and isn't published: use it as a workspace package.

Besides shadcn's components, the library has:

- More variants and sizes: the tertiary button, nine badge colors, success, info and warning
  alerts and toasts, a suggestion bubble, extra small toggles and large tabs.
- `Chip` (`src/chip.tsx`), `Filter` (`src/filter.tsx`) and `DoubleSidebar`
  (`src/double-sidebar.tsx`).
- `CurvenoteLogo` and `CurvenoteMark` (`src/logo.tsx`).

## Buttons

`variant="primary"` (the same as shadcn's `default`), `"secondary"` and `"tertiary"` (words in the
link color with no fill) are three levels of action. shadcn's `outline`, `ghost`, `destructive`
and `link` are there too.

## Using it in an app (Tailwind v4)

Depend on the package:

```json
"@curvenote/design": "workspace:*"
```

Then import a theme in the app's stylesheet and tell Tailwind which components to scan:

```css
@import 'tailwindcss';

/* 1. The plain theme */
@import '@curvenote/design/theme.css';

/* 2. Optional: your own theme, after it */
@import './my-theme.css';

/* 3. The components: here, all of them, from platform/scms/app/styles */
@source '../../../../packages/design/src/generated/ui';
```

A component's look is in its classes, so Tailwind generates the looks of only the components
`@source` reaches. To keep the stylesheet small, name the ones the app uses and the ones they're
built from (`Sidebar` uses `Button`, `Input`, `Separator`, `Sheet`, `Skeleton` and `Tooltip`: see
a component's imports). `Chip`, `Filter` and `DoubleSidebar` are outside that folder, so add an
`@source` for each one the app uses.

If the app already has older major versions of `react-day-picker`, `react-resizable-panels` or
`tailwind-merge`, leave those out of Vite's `optimizeDeps`, or the pre-bundled copy is the older
one.

### Imports

Import a component from its own entry point where it has one (`exports` in `package.json` lists
them). That loads nothing else and keeps tree-shaking reliable:

```tsx
import { Button } from '@curvenote/design/button';
import { Toaster, toast } from '@curvenote/design/sonner';
```

The root `@curvenote/design` exports the other components too. The code block and the chart are
not in the root: they have entry points of their own, so an app that doesn't use them never loads
Shiki or Recharts.

```tsx
import { CodeBlock, CodeBlockContent } from '@curvenote/design/code-block';
import { ChartContainer, type ChartConfig } from '@curvenote/design/chart';
```

The entry points resolve to `dist/`, which `bun run build` writes. A tool that sets the
`@curvenote/source` export condition reads `src/` instead.

### Dark mode

Add the `dark` class to `<html>`. The `light` class forces light inside a dark page. `theme.css`
sets its tokens on `:root` and styles `body`.

### An app with tokens of its own

Such an app can leave out `theme.css` and import only the library's styles and the palette, so it
can adopt components one at a time without restyling its other screens:

```css
@import 'tailwindcss';
@import '@curvenote/design/components.css';
@import '@curvenote/design/palette.css' layer(base);
```

The SCMS does this (`platform/scms/app/styles/root.css`) and keeps its own colors. Because
`palette.css` is in the `base` layer, the app's values for the same colors win. An app that
renders no library component yet can import `base.css` instead of `components.css`.

`components.css` has no theme. The app's Tailwind theme has to name every color, font, text size
and radius the components use: the `@theme inline` blocks in `theme.css` and `palette.css` list
them. A missing token doesn't fail the build. The class that names it just makes no CSS, so check
how a component looks on screen.

## Themes

A theme is a stylesheet imported after `theme.css`. It sets variables only, never rules on the
components' `cn-*` classes. Those class names are shadcn's, and an update from shadcn can rename
them.

### What a theme can set

- **Tokens**, in `:root` and `.dark`:
  - shadcn's colors (`--background`, `--primary`, `--accent` and the rest)
  - `--selection` and `--link`, which follow `--primary` unless set
  - the code block's `--syntax-*` colors
  - `--radius`, or the `--cn-radius-*` steps
  - the fonts: `--cn-font-sans`, `--cn-font-heading` and `--cn-font-mono`
  - the stops of the gradient utilities in `base.css`: `--gradient-1`, `-3` and `-5` (`-2` and
    `-4` fall half way between)
- **The components' variables**, for what the tokens don't cover. Each is unset by default, and
  while it is, the components keep Nova's value:
  - `--hover-background`, `--hover-foreground`: a control or item under the pointer or the keys
  - `--selected-background`: what's on or chosen (a pressed toggle, a selected row, the current
    link)
  - `--primary-hover`: a primary fill under the pointer
  - `--radius-fixed`: the corners Nova draws at a fixed size or as pills (badges, checkboxes,
    sliders)
  - `--shadow-floating`: menus, popovers and tooltips
  - `--card-spacing-sm`: a small card's padding

If you need a new variable, add it to `registry/styles/style-library.css` with Nova's value as its
fallback.

### Your own spinner

An app can replace the spinner with `SpinnerProvider`. Every `Spinner` inside it, including the
one in a loading toast, is the component you give it:

```tsx
import { SpinnerProvider } from '@curvenote/design/spinner';

<SpinnerProvider spinner={MySpinner}>{children}</SpinnerProvider>;
```

## How it's put together

shadcn's components come as base components that carry only hook classes (`cn-button`,
`cn-button-variant-default` and so on) and a style that gives those classes their Tailwind
classes. The package keeps that split in `registry/` and adds a style of its own.
`bun run styles` then writes each hook's classes into the components.

- `registry/ui/`: shadcn's Radix base components, at the commit pinned in `scripts/ref.mjs`.
- `registry/styles/style-nova.css`: shadcn's Nova style, pulled as it is.
- `registry/styles/style-library.css`: what the library adds to Nova. Every color is a token.
- `src/generated/ui/`: the components with their looks, written by `bun run styles`
  (`scripts/styles.mjs`) from the three above. Don't edit these files.
- `src/styles/base.css`: what comes with every use of the library and is no component's look: the
  animation and variant classes, the hover washes and the gradient utilities.
- `src/styles/shadcn.css`: shadcn's `tailwind.css` (the variants and utilities the components
  use), pulled.
- `src/styles/palette.css`: the status, badge and hover colors, light and dark, with their
  Tailwind names.
- `src/styles/theme.css`: the plain theme (shadcn's neutral tokens). It imports `components.css`
  and `palette.css`.
- `src/styles/components.css`: imports `base.css`, defines the `cn:` variant and holds the few
  rules a component's classes can't say (such as those for toasts, and contrast fixes).
- `lint.css`: the stylesheet the Tailwind lint checks classes against.

### The `cn:` variant

Each class a style brings is written with the `cn:` variant (`cn:h-8`), and a later rule wins over
an earlier one, as in CSS. `components.css` puts `cn:` classes in a layer under the utilities, so
a class written in a component, or passed to it (`className="h-10"`), wins over the style's.

### Changing a component

1. Edit the component in `registry/ui/`, or its look in `registry/styles/style-library.css`.
2. Run `bun run styles` in `packages/design`.
3. Run `bun run lint`, which fails while the generated files are out of date.

### Pulling from shadcn/ui

`bun run pull` fetches the components that aren't here yet, and the stylesheets, rewriting the
imports and turning each icon placeholder into its lucide icon. `bun run pull -- badge tabs` pulls
those components again. `bun run pull -- --force` pulls all of them again and loses the local
changes. After a pull, run prettier on `registry/ui`, run `bun run styles` again, and add any new
component to `src/index.ts`.

These are changed here (`LOCAL` in `scripts/pull.mjs`), so re-apply the change after pulling one:

| File                                                                                                                                            | Change                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `button.tsx`                                                                                                                                    | Adds the `primary` and `tertiary` variants.                                                                               |
| `alert.tsx`                                                                                                                                     | Adds `success`, `info` and `warning`.                                                                                     |
| `bubble.tsx`                                                                                                                                    | Adds the `suggestion` variant.                                                                                            |
| `toggle.tsx`                                                                                                                                    | Adds the `xs` size and a `tooltip` prop that keeps the toggle's on or off state.                                          |
| `toggle-group.tsx`                                                                                                                              | Adds the same `tooltip` prop to `ToggleGroupItem`.                                                                        |
| `sidebar.tsx`                                                                                                                                   | Adds `cookieName` and `keyboardShortcut` to `SidebarProvider`, and folds an uncontrolled sidebar that has `onOpenChange`. |
| `pagination.tsx`                                                                                                                                | Adds `asChild` to `PaginationLink`, so a router link gets its classes.                                                    |
| `sonner.tsx`                                                                                                                                    | Takes `theme` as a prop, shows `Spinner` while loading, and adds `ToastSpecimen`.                                         |
| `spinner.tsx`                                                                                                                                   | Adds `SpinnerProvider`.                                                                                                   |
| `navigation-menu.tsx`                                                                                                                           | Drops a class from the viewport that did nothing.                                                                         |
| `dropdown-menu.tsx`, `menubar.tsx`, `alert-dialog.tsx`, `dialog.tsx`, `drawer.tsx`, `hover-card.tsx`, `popover.tsx`, `sheet.tsx`, `tooltip.tsx` | Pass a `container` to the content's portal.                                                                               |
| `src/lib/highlighter.tsx`                                                                                                                       | Colors code with the `--syntax-*` tokens.                                                                                 |

Wrapping a toggle in `Tooltip` overwrites its `data-state`, so a chosen toggle stops looking on.
Use the `tooltip` prop instead.
