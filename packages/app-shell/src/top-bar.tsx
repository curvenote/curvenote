import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  Check,
  ChevronsUpDown,
  ExternalLink,
  Plus,
  Search,
  Settings2,
  type LucideIcon,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu.js';
import { cn } from './cn.js';

/**
 * The bar across the top of an {@link AppShell}: a logo, then what you're in (an
 * {@link OrgSwitcher}, say) on the left, search in the middle, and actions and the
 * {@link ProfileMenu} on the right. Pass it as the shell's `topBar`.
 */
export function TopBar({
  logo,
  left,
  center,
  right,
  progress,
  className,
}: {
  /** The product's mark, at the far left. */
  logo?: ReactNode;
  /** Beside the logo: an org switcher. */
  left?: ReactNode;
  /** In the middle: a search box, or a ⌘K button. */
  center?: ReactNode;
  /** At the far right: "Create new", help, then the profile menu. */
  right?: ReactNode;
  /** Along the bar's bottom edge, such as a page-loading bar (absolutely placed). */
  progress?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'relative flex h-(--top-bar-height) shrink-0 items-center gap-3 border-b border-border bg-background px-3',
        className,
      )}
    >
      {logo && <div className="flex shrink-0 items-center">{logo}</div>}
      {left && <div className="flex min-w-0 shrink items-center">{left}</div>}
      <div className="flex min-w-0 flex-1 justify-center">{center}</div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
      {progress}
    </header>
  );
}

/** A square picture, or the name's first letters on a color when there's none. */
function Badge({
  name,
  logo,
  className,
}: {
  name: string;
  logo?: string | null;
  className?: string;
}) {
  if (logo)
    return <img src={logo} alt="" className={cn('size-6 shrink-0 object-cover', className)} />;
  const letters = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-6 shrink-0 items-center justify-center bg-muted text-[10px] font-semibold text-muted-foreground',
        className,
      )}
    >
      {letters}
    </span>
  );
}

export interface OrgOption {
  id: string;
  name: string;
  /** Your personal org is listed on its own, first. */
  kind: 'personal' | 'org';
  logo?: string | null;
  /** Its plan, shown beside it: "Free", "Mid". */
  plan?: string;
  /** Your role in it: "Owner", "Billing". */
  role?: string;
}

export interface OrgSwitcherProps {
  /** The org you're in. */
  current: OrgOption;
  /** Every org you belong to, the current one and your personal org included. */
  orgs: OrgOption[];
  /** Where choosing an org goes. */
  to: (org: OrgOption) => string;
  /** "Create organization", when you can. */
  createTo?: string;
  /** "Manage organizations". */
  manageTo?: string;
  /** Show a box to find an org by name once there are more than this many. */
  findAfter?: number;
}

/**
 * Which org you're in, and every other one you belong to: your personal org first, then
 * your organizations, each with its plan and your role, then "Create organization" and
 * "Manage organizations". Type to filter once there are many.
 */
export function OrgSwitcher({
  current,
  orgs,
  to,
  createTo,
  manageTo,
  findAfter = 6,
}: OrgSwitcherProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  /** The org Enter would pick, while you're typing in the find box. */
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? orgs.filter((o) => o.name.toLowerCase().includes(q)) : orgs;
  }, [orgs, query]);
  const personal = shown.filter((o) => o.kind === 'personal');
  const others = shown.filter((o) => o.kind === 'org');
  // The order they're listed in, which is the order the arrow keys move through.
  const listed = [...personal, ...others];
  const finding = orgs.length > findAfter;

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    if (!open || !finding) return;
    // After the menu has focused itself: typing goes straight into the find box.
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, finding]);

  const choose = (org: OrgOption) => {
    setOpen(false);
    navigate(to(org));
  };

  const row = (org: OrgOption) => {
    const highlighted = finding && listed[active]?.id === org.id;
    return (
      <DropdownMenuItem
        key={org.id}
        id={`org-switcher-${org.id}`}
        onSelect={() => choose(org)}
        className={cn('py-1.5', highlighted && 'bg-accent text-accent-foreground')}
      >
        <Badge name={org.name} logo={org.logo} className="size-7" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate">{org.name}</span>
          {(org.plan || org.role) && (
            <span className="truncate text-xs text-muted-foreground">
              {[org.plan, org.role].filter(Boolean).join(' · ')}
            </span>
          )}
        </span>
        {org.id === current.id && <Check className="size-4 text-primary" aria-label="Current" />}
      </DropdownMenuItem>
    );
  };

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <DropdownMenuTrigger
        className="flex h-9 min-w-0 max-w-72 items-center gap-2 border border-border px-2 text-sm hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`Organization: ${current.name}. Switch organization`}
      >
        <Badge name={current.name} logo={current.logo} />
        <span className="truncate font-medium">{current.name}</span>
        {current.plan && (
          <span className="shrink-0 border border-border px-1 text-[10px] uppercase tracking-wide text-muted-foreground">
            {current.plan}
          </span>
        )}
        <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        {finding && (
          <div className="p-1">
            <div className="flex items-center gap-2 border border-border px-2">
              <Search className="size-3.5 text-muted-foreground" />
              <input
                ref={input}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                role="combobox"
                aria-expanded
                aria-label="Find organization"
                aria-activedescendant={
                  listed[active] ? `org-switcher-${listed[active]!.id}` : undefined
                }
                // The box keeps the keys: ↑ ↓ move through the orgs it found, Enter picks one,
                // Esc closes. Everything else is typing, not the menu's jump-to-letter.
                onKeyDown={(e) => {
                  if (e.key === 'Escape' || e.key === 'Tab') return;
                  e.stopPropagation();
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (!listed.length) return;
                    const step = e.key === 'ArrowDown' ? 1 : -1;
                    setActive((a) => (a + step + listed.length) % listed.length);
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const org = listed[active];
                    if (org) choose(org);
                  }
                }}
                placeholder="Find organization…"
                className="h-8 w-full bg-transparent text-sm outline-none"
              />
            </div>
          </div>
        )}
        {personal.length > 0 && (
          <>
            <DropdownMenuLabel className="px-2 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Personal
            </DropdownMenuLabel>
            {personal.map(row)}
          </>
        )}
        {others.length > 0 && (
          <>
            <DropdownMenuLabel className="px-2 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Organizations
            </DropdownMenuLabel>
            {others.map(row)}
          </>
        )}
        {shown.length === 0 && (
          <p className="px-2 py-3 text-sm text-muted-foreground">No organization matches.</p>
        )}
        {(createTo || manageTo) && <DropdownMenuSeparator />}
        {createTo && (
          <DropdownMenuItem
            onSelect={() => {
              setOpen(false);
              navigate(createTo);
            }}
          >
            <Plus className="size-4" /> Create organization
          </DropdownMenuItem>
        )}
        {manageTo && (
          <DropdownMenuItem
            onSelect={() => {
              setOpen(false);
              navigate(manageTo);
            }}
          >
            <Settings2 className="size-4" /> Manage organizations
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface ProfileMenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  to: string;
  external?: boolean;
}

export interface ProfileMenuProps {
  user: { name: string; email?: string; avatar?: string | null };
  /** Groups of links, with a line between each. */
  sections: ProfileMenuItem[][];
  /** The last item, under a line of its own: "Log out". */
  footer?: ProfileMenuItem;
}

/** You, at the top right: your avatar, opening your name and email and your own settings. */
export function ProfileMenu({ user, sections, footer }: ProfileMenuProps) {
  const navigate = useNavigate();
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  const item = (i: ProfileMenuItem) => {
    const Icon = i.icon;
    return i.external ? (
      <DropdownMenuItem key={i.id} asChild>
        <a href={i.to} target="_blank" rel="noreferrer">
          {Icon && <Icon className="size-4" />}
          <span className="flex-1">{i.label}</span>
          <ExternalLink className="size-3.5 text-muted-foreground" />
        </a>
      </DropdownMenuItem>
    ) : (
      <DropdownMenuItem key={i.id} onSelect={() => navigate(i.to)}>
        {Icon && <Icon className="size-4" />}
        {i.label}
      </DropdownMenuItem>
    );
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex size-9 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`Your account: ${user.name}`}
      >
        {user.avatar ? (
          <img src={user.avatar} alt="" className="size-8 rounded-full object-cover" />
        ) : (
          <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {initials}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <div className="px-2 py-2">
          <p className="truncate text-sm font-medium">{user.name}</p>
          {user.email && <p className="truncate text-xs text-muted-foreground">{user.email}</p>}
        </div>
        {sections.map((s, n) => (
          <div key={n}>
            <DropdownMenuSeparator />
            {s.map(item)}
          </div>
        ))}
        {footer && (
          <>
            <DropdownMenuSeparator />
            {item(footer)}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A link styled as the bar's main action: "Create new". */
export function TopBarAction({
  to,
  icon: Icon = Plus,
  children,
}: {
  to: string;
  icon?: LucideIcon;
  /** The label. */
  children: string;
}) {
  return (
    <Link
      to={to}
      className="flex h-8 items-center gap-1.5 bg-primary px-3 text-sm font-medium text-primary-foreground no-underline hover:bg-primary/90"
    >
      <Icon className="size-4" />
      {children}
    </Link>
  );
}
