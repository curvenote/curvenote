# @curvenote/app-shell

App frame components, after SCMS's frame (see `PrimaryNav`, `SecondaryNav`, `MainWrapper` and
`PageFrame` in `@curvenote/scms-core`).

An app's frame, in the manner of the Google Cloud console:

- **Side menus** that fold to a rail of icons (with tooltips), remember being folded, and
  nest: one for the whole app, and beside it one for the place you're in (a work, a site,
  settings). Sections fold under their headings; a heading with nothing under it is a full-
  width "back up a level" button.
- A menu too long for the screen scrolls, and **fades out at the top or bottom** while
  there's more that way (you can still click through the fade).
- **The page** beside them, in a scroll area clipped at its edges, so the menus and headers
  stay put. A bar of **breadcrumbs** sticks to its top, and the page's title joins them once
  it has scrolled up under the bar, with the icon you give the `PageFrame` beside it.
- **A thin footer** that's always there ("Powered by Curvenote" unless you say otherwise).

It works out which item is active from the address, through React Router.

## Use

```tsx
import { AppShell, Crumbs, PageFrame, SideNav } from '@curvenote/app-shell';
import { FileText, Globe, Inbox, Settings } from 'lucide-react';

<AppShell
  className="h-[calc(100svh-57px)]" // the height under your header
  menus={[
    <SideNav
      title="Curvenote"
      icon={Globe}
      storageKey="main-menu" // remembers folded, per menu
      sections={[
        {
          id: 'main',
          items: [
            { id: 'works', label: 'My Works', icon: FileText, to: '/works' },
            { id: 'settings', label: 'Settings', icon: Settings, to: '/settings' },
          ],
        },
      ]}
    />,
    site && (
      <SideNav
        title={site.name}
        icon={Globe}
        storageKey="sub-menu"
        sections={[
          { id: 'up', label: 'My Sites', to: '/sites', items: [] }, // a back button
          {
            id: 'site',
            items: [{ id: 'inbox', label: 'Inbox', icon: Inbox, to: `/sites/${site.id}` }],
          },
          { id: 'admin', label: 'Administration', items: adminItems }, // folds
        ]}
      />
    ),
  ]}
>
  <PageFrame head={<Crumbs items={[{ label: 'My Sites', to: '/sites' }, { label: site.name }]} />}>
    <h1>Inbox</h1>…
  </PageFrame>
</AppShell>;
```

### Menu items

`{ id, label, icon, to }`, plus:

- `end`: active only on exactly that page, not the ones below it;
- `active`: decide it yourself (a tab in the query, say);
- `external`: opens in a new tab;
- `badge`: a count after the label (a dot when folded); `isNew` and `isBeta`: a "New" or
  "Beta" tag;
- `children`: items nested under it, shown while it or one of them is active (or `open`).

A link to part of a page (`/a#funding`) is never active. `isActive(item, location)` is
exported, for your own use.

### Sections

`{ id, items }`, plus `label` (a heading that folds them; `defaultOpen` to start folded),
`to` with no items (a back button), and `nested` (indented under the one before).

### Narrow screens

Give a menu `dockAt` (`md` 768px, `lg` 1024px or `xl` 1280px) and it docks open, or folded as
last left, only from that width up. Narrower, it docks as its rail of icons whatever was left,
and opening it floats it over the page with a scrim: it closes when you go somewhere, press
Escape or click outside it, and when the window grows wide enough for it to dock. Focus moves
into it and stays there while it's open. Only a fold made where the menu docks is remembered.
Nothing moves as the page starts: until it runs, the menu is drawn both folded and open, a small script in it marks it `data-saved="folded"` from this browser's storage before it paints, and CSS shows the one that fits. SCMS docks both its menus from `lg`; a phone sees two rails. Without `dockAt`, a menu docks as last
left at every width (folded on narrow screens to begin with).

Wrap menus that sit side by side in a `SideNavGroup` and give each a `level` (0 for the main
menu, 1 for the one beside it), and they float over the page together: a menu that opens over
the page moves the ones after it across, so they stay beside it, one scrim and Escape close
them all, and narrower than the group's `linkBelow` (`md` by default) opening one closes the
others. SCMS wraps its menus in one.

### Links at the bottom

`footerItems` pins items under a line at the bottom of a menu: "Documentation" and
"Support" on the main one, say, or "View site" on a site's (with `external: true` to open a
new tab).

### Headers

`header` on a `SideNav` sits under its title: what the menu is about. Two come ready-made,
or pass your own node:

```tsx
<SideNav header={<SiteHeader name="SciPy Proceedings" url="https://proceedings.scipy.org" logo={logo} />} … />
<SideNav header={<WorkHeader title={work.title} authors={work.authors} thumbnail={work.thumbnail} />} … />
```

`SiteHeader` shows the logo (or the name's first letter), the name and the address, linking
to the site. `WorkHeader` shows a thumbnail across the menu, then the title over up to two lines, and the first
few authors then "+ n more"; give it `version` for a "v2" badge that explains itself on hover, and `site` for the logo of the site it was submitted to (hover it and the details take the thumbnail's place). Folded, each shows only its picture.

### Getting started

`GettingStarted` is a box for a menu's children (they sit at the bottom, above the
`footerItems`) while someone's getting set up: how many of
the tasks are done, what's next, and a link to the list. Folded, it's a small box with the
count and a progress bar, and the rest in a tooltip.

```tsx
<SideNav title="Curvenote" icon={Globe} sections={sections}>
  {left > 0 && <GettingStarted done={3} total={5} next="Link your ORCID" to="/welcome" />}
</SideNav>
```

Your own children can fit the folded rail too: `useSideNav().folded` says whether it is.

### A bar across the top

Pass a `TopBar` as the shell's `topBar` and it runs across the top, with the menus and page
under it (give the shell its whole height). It has a `logo`, then `left`, `center` and
`right` slots. Two pieces are made for it:

- `OrgSwitcher`: the org you're in, and a menu of every org you belong to, your personal org
  first, each with its plan and your role, then "Create organization" and "Manage
  organizations". A find box appears once there are more than `findAfter` orgs.
- `ProfileMenu`: your avatar at the right, opening your name and email, your own settings,
  and "Log out".

```tsx
<AppShell
  className="h-svh"
  topBar={
    <TopBar
      logo={<Logo />}
      left={<OrgSwitcher current={org} orgs={orgs} to={(o) => `/${o.id}`} createTo="/new" />}
      right={
        <>
          <TopBarAction to="/works/new">Create new</TopBarAction>
          <ProfileMenu user={user} sections={[accountLinks]} footer={logout} />
        </>
      }
    />
  }
  menus={[main]}
>
  …
</AppShell>
```

### Breadcrumbs

`Crumbs` takes `{ label, to? }[]` and stays on one line. A long label stops at a width with an
ellipsis (the whole label on hover). On a small screen, or when they don't all fit, the
middle crumbs fold into "…": click it to see them all, scrolling sideways and ending at the
page you're on.

### A page that scrolls the window

`PageFrame` scrolls the page in its own area. For an app whose pages scroll the window (SCMS),
lay the menus out yourself (`className="sticky top-0 h-svh"` on each `SideNav`), and put a
`PageBar` (the sticky breadcrumbs, which the title joins) at the top of the page and a
`PageFooter` at the bottom (`className="sticky bottom-0"`). Outside a `PageFrame`, the bar
watches the window.

### Icons

An item's `icon` (and a menu's) is a Lucide icon or any component that takes a `className`
(`NavIcon`): an image, say, or an icon looked up by name.

## Pieces

`ScrollArea` (Radix's, with a `viewportRef`) and shadcn's `Breadcrumb` parts are exported
too.

## Styling

Tailwind classes with the shadcn tokens (`bg-muted`, `border-border`, …), and its own shadcn
tooltip: point Tailwind at this package's `src` (`@source`, or `content` in a v3-style config;
SCMS's already covers `packages`). `accent` on a `SideNav` colors the bar beside
the active item. Corners are square.
