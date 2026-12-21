import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useFetcher } from 'react-router';
import { SiteRole } from '@curvenote/scms-db';
import {
  ChevronDown,
  CircleCheck,
  EllipsisVertical,
  SearchIcon,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  cn,
  searchUsers,
  ui,
  useHydrated,
  userLabel,
  userTokens,
  type GeneralError,
  type UserSearchResult,
} from '@curvenote/scms-core';
import { Alert, AlertAction, AlertDescription } from '@curvenote/design/alert';
import { Avatar, AvatarFallback } from '@curvenote/design/avatar';
import { Checkbox } from '@curvenote/design/checkbox';
import { Chip } from '@curvenote/design/chip';
import {
  Filter,
  FilterCheckbox,
  FilterChips,
  FilterContent,
  FilterHeader,
  FilterRadio,
  FilterSearch,
  FilterSection,
  FilterSections,
  FilterTrigger,
} from '@curvenote/design/filter';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@curvenote/design/input-group';
import { Label } from '@curvenote/design/label';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@curvenote/design/popover';
import { RadioGroup } from '@curvenote/design/radio-group';
import { Separator } from '@curvenote/design/separator';
import { Spinner } from '@curvenote/design/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@curvenote/design/table';
import {
  GRANTABLE_SITE_ROLES,
  SITE_ROLE_HELP,
  SITE_ROLE_LABELS,
  type GrantableSiteRole,
} from '../../siteRoles.js';

/** One person on the site, as the loader sends them. */
export type SiteUserRow = {
  id: string;
  name: string;
  email: string | null;
  /** Their highest role on the site. */
  role: GrantableSiteRole | undefined;
  /** How many more roles they hold beyond `role`: changing the role replaces them all. */
  otherRoles: number;
  /** When they were first given a role here, as an ISO string. */
  joined: string;
  /** Whether you may change or remove them (not yourself, and Admins only if you manage admins). */
  canChange: boolean;
};

type Change =
  | { intent: 'grant'; userIds: string[]; role: GrantableSiteRole }
  | { intent: 'set'; userIds: string[]; role: GrantableSiteRole }
  | { intent: 'remove'; userIds: string[] };

type ChangeResult = { ok: true; count: number } | { error: GeneralError };

const a = (label: string) => (/^[AEIOU]/.test(label) ? 'an' : 'a');
const PAGE_SIZES = [10, 25, 50];

/** When someone joined, as the Filter offers it: quick ranges, ending today. */
const JOINED = [
  ['any', 'Any time'],
  ['today', 'Today'],
  ['week', 'Past week'],
  ['month', 'Past month'],
  ['year', 'Past year'],
] as const;
type Joined = (typeof JOINED)[number][0];

/** The earliest join date a range takes in, or nothing for any time. */
function joinedSince(range: Joined): Date | undefined {
  if (range === 'any') return undefined;
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  if (range === 'week') from.setDate(from.getDate() - 7);
  else if (range === 'month') from.setMonth(from.getMonth() - 1);
  else if (range === 'year') from.setFullYear(from.getFullYear() - 1);
  return from;
}

/** What a change did, for the notice above the table, and how to take it back if it can be. */
type Notice = { text: string; undo?: Change };

function toForm(change: Change) {
  const form = new FormData();
  form.set('intent', change.intent);
  for (const id of change.userIds) form.append('userId', id);
  if (change.intent !== 'remove') form.set('role', change.role);
  return form;
}

function initials(name: string) {
  return name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .map((w) => w.match(/\p{L}/u)?.[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/**
 * The notice, for every change on the tab. It lives on the tab, not the row or the add bar: a
 * removed person's row, and the add bar once it closes, are gone by the time someone clicks Undo.
 */
const NoticeContext = createContext<(notice: Notice) => void>(() => {});

function useUndo() {
  const fetcher = useFetcher<ChangeResult>();
  useEffect(() => {
    const result = fetcher.state === 'idle' ? fetcher.data : undefined;
    if (result && 'error' in result) {
      ui.toastError('Couldn’t undo that', { description: result.error.message });
    }
  }, [fetcher.state, fetcher.data]);
  return useCallback(
    (change: Change) => fetcher.submit(toForm(change), { method: 'POST' }),
    [fetcher],
  );
}

/**
 * A fetcher for role changes that says how each went: the notice, with Undo, when it worked, and
 * the server's reason in a toast when it didn't. It reads the answer as soon as it arrives, before
 * the page's data reloads: a removed person's row is still there to say so.
 */
function useRoleChange(onSuccess?: () => void, announceHere?: (notice: Notice) => void) {
  const fetcher = useFetcher<ChangeResult>();
  const announceAbove = useContext(NoticeContext);
  // The tab's own bulk changes sit outside the provider it renders, so it passes its notice in.
  const announce = announceHere ?? announceAbove;
  const pending = useRef<{ text: string; undo?: Change }>(undefined);
  const handled = useRef<ChangeResult | undefined>(undefined);

  useEffect(() => {
    const result = fetcher.data;
    if (!result || handled.current === result) return;
    handled.current = result;
    if ('error' in result) {
      ui.toastError('Couldn’t change access', { description: result.error.message });
      return;
    }
    if (pending.current) announce(pending.current);
    onSuccess?.();
  }, [fetcher.data, announce, onSuccess]);

  return {
    fetcher,
    busy: fetcher.state !== 'idle',
    submit: (change: Change, text: string, back?: Change) => {
      pending.current = { text, undo: back };
      fetcher.submit(toForm(change), { method: 'POST' });
    },
  };
}

/** Who the change is about, for the notice: their name, or how many. */
function who(users: SiteUserRow[], ids: string[]) {
  if (ids.length === 1) return users.find((u) => u.id === ids[0])?.name ?? 'Someone';
  return `${ids.length} people`;
}

/**
 * Undoing a role change puts each person back to the role they had. Everyone in a bulk change
 * had to share one role for one request to undo it; otherwise the notice offers no Undo.
 */
function undoSet(users: SiteUserRow[], ids: string[]): Change | undefined {
  const before = new Set(ids.map((id) => users.find((u) => u.id === id)?.role));
  const [role] = [...before];
  return before.size === 1 && role ? { intent: 'set', userIds: ids, role } : undefined;
}

/**
 * Users & Access › Users: a toolbar to search and
 * filter with Add user, a bar to add several people at once with a role, and the people as a
 * table with a role dropdown on each row, checkboxes to change or remove several at once, and
 * Undo on every change.
 */
export function UsersTab({
  site,
  users,
  canUpdateRoles,
  canModifyAdminRoles,
}: {
  site: string;
  users: SiteUserRow[];
  canUpdateRoles: boolean;
  canModifyAdminRoles: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<GrantableSiteRole[]>([]);
  const [joined, setJoined] = useState<Joined>('any');
  const [notice, setNotice] = useState<Notice>();
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]!);
  const undo = useUndo();
  const bulk = useRoleChange(undefined, setNotice);
  const roles = GRANTABLE_SITE_ROLES.filter((r) => r !== SiteRole.ADMIN || canModifyAdminRoles);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    const since = joinedSince(joined);
    return users.filter(
      (u) =>
        (!q || u.name.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q)) &&
        (!roleFilter.length || (u.role && roleFilter.includes(u.role))) &&
        (!since || new Date(u.joined) >= since),
    );
  }, [users, q, roleFilter, joined]);
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const current = Math.min(page, pageCount);
  const rows = matches.slice((current - 1) * pageSize, current * pageSize);
  const filtered = Boolean(q) || roleFilter.length > 0 || joined !== 'any';

  // A person who left the list, or whom you can't change, can't stay selected.
  const selectable = new Set(users.filter((u) => u.canChange).map((u) => u.id));
  const chosen = selected.filter((id) => selectable.has(id));
  const pageIds = rows.filter((r) => r.canChange).map((r) => r.id);
  const onPage = pageIds.filter((id) => chosen.includes(id)).length;
  const allState = onPage === 0 ? false : onPage === pageIds.length ? true : 'indeterminate';

  const setRoles = (ids: string[], role: GrantableSiteRole) => {
    const label = SITE_ROLE_LABELS[role];
    bulk.submit(
      { intent: 'set', userIds: ids, role },
      `${who(users, ids)} ${ids.length === 1 ? `is now ${a(label)} ${label}` : `are now ${label}s`}.`,
      undoSet(users, ids),
    );
    setSelected([]);
  };
  const remove = (ids: string[]) => {
    bulk.submit(
      { intent: 'remove', userIds: ids },
      `Removed ${who(users, ids)} from ${site}.`,
      undoSet(users, ids),
    );
    setSelected([]);
  };

  return (
    <NoticeContext.Provider value={setNotice}>
      <div className="space-y-4">
        <ui.Card className="py-3">
          <ui.CardContent className="px-3">
            <div className="flex flex-wrap gap-2 items-center">
              <InputGroup className="flex-1 min-w-48">
                <InputGroupAddon>
                  <SearchIcon />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search by name or email"
                  aria-label="Search users"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </InputGroup>
              <UsersFilter
                roles={roleFilter}
                onRoles={(next) => {
                  setRoleFilter(next);
                  setPage(1);
                }}
                joined={joined}
                onJoined={(next) => {
                  setJoined(next);
                  setPage(1);
                }}
              />
              {canUpdateRoles && (
                <ui.Button onClick={() => setAdding(true)} disabled={adding}>
                  <UserPlus data-icon="inline-start" /> Add user
                </ui.Button>
              )}
            </div>
          </ui.CardContent>
        </ui.Card>

        {adding && (
          <AddBar
            site={site}
            roles={roles}
            exclude={users.map((u) => u.id)}
            onDone={() => setAdding(false)}
          />
        )}

        {notice && (
          <Alert variant="success" className="items-center">
            <CircleCheck />
            <AlertDescription>{notice.text}</AlertDescription>
            {notice.undo && (
              // Centered on the notice's line, which the alert's own top corner isn't.
              <AlertAction className="top-1/2 -translate-y-1/2">
                <ui.Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    undo(notice.undo!);
                    setNotice(undefined);
                  }}
                >
                  Undo
                </ui.Button>
              </AlertAction>
            )}
          </Alert>
        )}

        <div className="border">
          {chosen.length > 0 && (
            <div className="flex flex-wrap gap-2 items-center px-4 py-2 text-sm border-b bg-muted/50">
              <span className="font-medium">{chosen.length} selected</span>
              <Separator orientation="vertical" className="mx-1 h-4" />
              <ui.Menu>
                <ui.MenuTrigger asChild>
                  <ui.Button variant="outline" size="sm" disabled={bulk.busy}>
                    Change role
                    <ChevronDown data-icon="inline-end" />
                  </ui.Button>
                </ui.MenuTrigger>
                <ui.MenuContent align="start">
                  <ui.MenuLabel>Make them</ui.MenuLabel>
                  {roles.map((r) => (
                    <ui.MenuItem key={r} onSelect={() => setRoles(chosen, r)}>
                      {SITE_ROLE_LABELS[r]}
                    </ui.MenuItem>
                  ))}
                </ui.MenuContent>
              </ui.Menu>
              <ui.Button
                variant="outline"
                size="sm"
                className="group/remove"
                disabled={bulk.busy}
                onClick={() => remove(chosen)}
              >
                <Trash2 data-icon="inline-start" className="group-hover/remove:text-destructive" />
                Remove from site
              </ui.Button>
              <ui.Button
                variant="ghost"
                size="sm"
                className="ms-auto"
                onClick={() => setSelected([])}
              >
                Clear selection
              </ui.Button>
            </div>
          )}
          <Table className="[&_td]:px-4 [&_td]:py-3 [&_td:has([role=checkbox])]:pe-0 [&_th]:px-4 [&_th:has([role=checkbox])]:pe-0">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {canUpdateRoles && (
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allState}
                      onCheckedChange={(c) =>
                        setSelected((prev) =>
                          c === true
                            ? [...new Set([...prev, ...pageIds])]
                            : prev.filter((id) => !pageIds.includes(id)),
                        )
                      }
                      aria-label="Select everyone on this page"
                      disabled={pageIds.length === 0}
                    />
                  </TableHead>
                )}
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Joined</TableHead>
                {canUpdateRoles && (
                  <TableHead className="w-12">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={canUpdateRoles ? 6 : 4}
                    className="py-10 text-center text-muted-foreground"
                  >
                    {filtered ? (
                      <>
                        No users match.{' '}
                        <ui.Button
                          variant="link"
                          size="sm"
                          className="px-0"
                          onClick={() => {
                            setQuery('');
                            setRoleFilter([]);
                            setJoined('any');
                          }}
                        >
                          Clear filters
                        </ui.Button>
                      </>
                    ) : (
                      `No one has a role on ${site} yet.`
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((u) => (
                  <UserRow
                    key={u.id}
                    user={u}
                    site={site}
                    roles={roles}
                    showControls={canUpdateRoles}
                    selected={chosen.includes(u.id)}
                    onSelect={(on) =>
                      setSelected((prev) =>
                        on ? [...prev, u.id] : prev.filter((id) => id !== u.id),
                      )
                    }
                    busy={bulk.busy && chosen.includes(u.id)}
                  />
                ))
              )}
            </TableBody>
          </Table>
          <Pagination
            page={current}
            count={pageCount}
            first={rows.length ? (current - 1) * pageSize + 1 : 0}
            last={(current - 1) * pageSize + rows.length}
            total={matches.length}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      </div>
    </NoticeContext.Provider>
  );
}

/**
 * One person. Their role and Remove go through the row's own fetcher, so changing several rows
 * at once keeps each request and its answer apart. While a change is on its way the row shows
 * it already, dimmed.
 */
/**
 * The toolbar's Filter, from the design library: Role as checkboxes, any number on, and Joined as
 * one of the quick ranges, with a search across both and the filters on as chips.
 */
function UsersFilter({
  roles,
  onRoles,
  joined,
  onJoined,
}: {
  roles: GrantableSiteRole[];
  onRoles: (next: GrantableSiteRole[]) => void;
  joined: Joined;
  onJoined: (next: Joined) => void;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const searching = q.length > 0;
  const roleShown = GRANTABLE_SITE_ROLES.filter(
    (r) => !q || SITE_ROLE_LABELS[r].toLowerCase().includes(q),
  );
  const joinedShown = JOINED.filter(([, name]) => !q || name.toLowerCase().includes(q));
  const joinedName = JOINED.find(([key]) => key === joined)![1];
  const count = roles.length + (joined !== 'any' ? 1 : 0);
  const toggle = (role: GrantableSiteRole) =>
    onRoles(roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role]);
  const chips = [
    ...roles.map((r) => (
      <Chip key={r} onRemove={() => toggle(r)}>
        {SITE_ROLE_LABELS[r]}
      </Chip>
    )),
    ...(joined !== 'any'
      ? [
          <Chip key="joined" onRemove={() => onJoined('any')}>
            {joinedName}
          </Chip>,
        ]
      : []),
  ];
  return (
    <Filter onOpenChange={(open) => !open && setQuery('')}>
      <FilterTrigger count={count} />
      <FilterContent>
        <FilterHeader
          onClearAll={() => {
            onRoles([]);
            onJoined('any');
          }}
          canClear={count > 0}
        />
        <FilterSearch value={query} onChange={(e) => setQuery(e.target.value)} />
        <FilterChips>{chips}</FilterChips>
        <FilterSections>
          {(!searching || roleShown.length > 0) && (
            <FilterSection
              // Searching, a section with a match is held open; otherwise it opens and closes.
              key={`role-${searching}`}
              title="Role"
              summary={roles.length || undefined}
              {...(searching ? { open: true } : { defaultOpen: true })}
            >
              {roleShown.map((r) => (
                <FilterCheckbox
                  key={r}
                  checked={roles.includes(r)}
                  onCheckedChange={() => toggle(r)}
                >
                  {SITE_ROLE_LABELS[r]}
                </FilterCheckbox>
              ))}
            </FilterSection>
          )}
          {(!searching || joinedShown.length > 0) && (
            <FilterSection
              key={`joined-${searching}`}
              title="Joined"
              summary={joined !== 'any' ? joinedName : undefined}
              {...(searching ? { open: true } : {})}
            >
              <RadioGroup
                value={joined}
                onValueChange={(v) => onJoined(v as Joined)}
                className="gap-2"
              >
                {joinedShown.map(([key, name]) => (
                  <FilterRadio key={key} value={key}>
                    {name}
                  </FilterRadio>
                ))}
              </RadioGroup>
            </FilterSection>
          )}
        </FilterSections>
      </FilterContent>
    </Filter>
  );
}

function UserRow({
  user,
  site,
  roles,
  showControls,
  selected,
  onSelect,
  busy: bulkBusy,
}: {
  user: SiteUserRow;
  site: string;
  roles: readonly GrantableSiteRole[];
  showControls: boolean;
  selected: boolean;
  onSelect: (on: boolean) => void;
  busy: boolean;
}) {
  const change = useRoleChange();
  const hydrated = useHydrated();
  const pendingRole = change.fetcher.formData?.get('role') as GrantableSiteRole | null;
  const removing = change.fetcher.formData?.get('intent') === 'remove';
  const role = pendingRole ?? user.role;
  const busy = change.busy || bulkBusy;
  // Roles you can't give (Admin, if you don't manage admins) still show on someone who has them.
  const options = role && !roles.includes(role) ? [role, ...roles] : roles;
  const undo: Change | undefined = user.role
    ? { intent: 'set', userIds: [user.id], role: user.role }
    : undefined;

  return (
    <TableRow
      data-state={selected ? 'selected' : undefined}
      aria-busy={busy || undefined}
      className={cn(busy && 'opacity-60', removing && 'opacity-40')}
    >
      {showControls && (
        <TableCell>
          <Checkbox
            checked={selected}
            disabled={!user.canChange}
            onCheckedChange={(c) => onSelect(c === true)}
            aria-label={`Select ${user.name}`}
          />
        </TableCell>
      )}
      <TableCell className="max-w-56">
        <span className="flex gap-3 items-center font-medium" title={user.name}>
          <Avatar className="size-8">
            <AvatarFallback className="text-xs">{initials(user.name)}</AvatarFallback>
          </Avatar>
          <span className="truncate">{user.name}</span>
        </span>
      </TableCell>
      <TableCell
        className="truncate max-w-56 text-muted-foreground"
        title={user.email ?? undefined}
      >
        {user.email}
      </TableCell>
      <TableCell>
        {user.canChange && role ? (
          <ui.Select
            value={role}
            disabled={busy}
            onValueChange={(v) => {
              const next = v as GrantableSiteRole;
              const label = SITE_ROLE_LABELS[next];
              change.submit(
                { intent: 'set', userIds: [user.id], role: next },
                `${user.name} is now ${a(label)} ${label}.`,
                undo,
              );
            }}
          >
            <ui.SelectTrigger size="sm" className="w-32" aria-label={`${user.name}’s role`}>
              <ui.SelectValue />
            </ui.SelectTrigger>
            <ui.SelectContent>
              {options.map((r) => (
                <ui.SelectItem key={r} value={r}>
                  {SITE_ROLE_LABELS[r]}
                </ui.SelectItem>
              ))}
            </ui.SelectContent>
          </ui.Select>
        ) : (
          <span className="text-sm">{role ? SITE_ROLE_LABELS[role] : '—'}</span>
        )}
        {user.otherRoles > 0 && (
          <ui.SimpleTooltip title="They hold more than one role. Changing it here replaces them all.">
            <span className="ms-2 text-xs cursor-default text-muted-foreground">
              +{user.otherRoles}
            </span>
          </ui.SimpleTooltip>
        )}
      </TableCell>
      <TableCell className="tabular-nums text-muted-foreground">
        {hydrated && <time dateTime={user.joined}>{userTokens.formatDay(user.joined)}</time>}
      </TableCell>
      {showControls && (
        <TableCell>
          {user.canChange && (
            <ui.Menu>
              <ui.MenuTrigger asChild>
                <ui.Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={busy}
                  aria-label={`Actions for ${user.name}`}
                >
                  <EllipsisVertical />
                </ui.Button>
              </ui.MenuTrigger>
              <ui.MenuContent align="end">
                <ui.MenuItem
                  className="group/remove"
                  onSelect={() =>
                    change.submit(
                      { intent: 'remove', userIds: [user.id] },
                      `Removed ${user.name} from ${site}.`,
                      undo,
                    )
                  }
                >
                  <Trash2 className="group-data-[highlighted]/remove:text-destructive" /> Remove
                  from site
                </ui.MenuItem>
              </ui.MenuContent>
            </ui.Menu>
          )}
        </TableCell>
      )}
    </TableRow>
  );
}

/**
 * Adding people: a search over everyone on Curvenote, picking several as chips, then their role
 * with what it allows written underneath.
 */
/** "Learn about roles": what each role on a site may do, beside the role being granted. */
function RolesHelp() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <ui.Button variant="link" size="sm" className="p-0 h-auto text-xs">
          Learn about roles
        </ui.Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <dl className="space-y-3 text-sm">
          {GRANTABLE_SITE_ROLES.map((r) => (
            <div key={r}>
              <dt className="font-medium">{SITE_ROLE_LABELS[r]}</dt>
              <dd className="text-muted-foreground">{SITE_ROLE_HELP[r]}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}

function AddBar({
  site,
  roles,
  exclude,
  onDone,
}: {
  site: string;
  roles: readonly GrantableSiteRole[];
  exclude: string[];
  onDone: () => void;
}) {
  const [people, setPeople] = useState<UserSearchResult[]>([]);
  const [role, setRole] = useState<GrantableSiteRole>(
    roles.includes('SUBMITTER') ? 'SUBMITTER' : roles[0]!,
  );
  const add = useRoleChange(onDone);

  const label = SITE_ROLE_LABELS[role];
  const submit = () => {
    if (!people.length) return;
    const ids = people.map((p) => p.id);
    const names = people.length === 1 ? userLabel(people[0]!) : `${people.length} people`;
    add.submit(
      { intent: 'grant', userIds: ids, role },
      `Added ${names} to ${site} as ${people.length === 1 ? `${a(label)} ${label}` : `${label}s`}. They’re told by email.`,
      { intent: 'remove', userIds: ids },
    );
  };

  return (
    <section aria-label="Add users" className="p-3 space-y-2 rounded-lg border bg-card">
      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex-1 space-y-1.5 min-w-64">
          <Label htmlFor="add-people">People</Label>
          <PeoplePicker value={people} onChange={setPeople} exclude={exclude} />
        </div>
        <div className="space-y-1.5 w-44">
          <Label htmlFor="add-role">Role</Label>
          <ui.Select value={role} onValueChange={(v) => setRole(v as GrantableSiteRole)}>
            <ui.SelectTrigger id="add-role" className="w-full">
              <ui.SelectValue />
            </ui.SelectTrigger>
            <ui.SelectContent>
              {roles.map((r) => (
                <ui.SelectItem key={r} value={r}>
                  {SITE_ROLE_LABELS[r]}
                </ui.SelectItem>
              ))}
            </ui.SelectContent>
          </ui.Select>
        </div>
        <ui.Button disabled={!people.length || add.busy} onClick={submit}>
          {add.busy && <Spinner data-icon="inline-start" />}
          {people.length > 1 ? `Add ${people.length} people` : 'Add'}
        </ui.Button>
        <ui.Button variant="ghost" onClick={onDone} disabled={add.busy}>
          Cancel
        </ui.Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {label}: {SITE_ROLE_HELP[role]} <RolesHelp />
      </p>
    </section>
  );
}

/** Who to add, several at once: each one chosen is a chip with an × to take them back out. */
function PeoplePicker({
  value,
  onChange,
  exclude,
}: {
  value: UserSearchResult[];
  onChange: (people: UserSearchResult[]) => void;
  exclude: string[];
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [found, setFound] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const typed = text.trim();
    if (typed.length < 3) {
      setFound([]);
      return;
    }
    let live = true;
    setSearching(true);
    const timer = setTimeout(() => {
      searchUsers(typed).then((results) => {
        if (!live) return;
        setFound(results);
        setSearching(false);
      });
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text]);

  const chosen = (id: string) => value.some((p) => p.id === id);
  const shown = found.filter((p) => !exclude.includes(p.id));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="flex flex-wrap gap-1 items-center px-1 py-1 w-full bg-transparent rounded-lg border min-h-8 border-input has-[button:focus-visible]:border-ring">
          {value.map((p) => (
            <ui.Badge key={p.id} variant="secondary" className="pe-1">
              {userLabel(p)}
              <ui.Button
                variant="ghost"
                size="icon-xs"
                className="size-4"
                aria-label={`Take ${userLabel(p)} out`}
                onClick={() => onChange(value.filter((x) => x.id !== p.id))}
              >
                <X />
              </ui.Button>
            </ui.Badge>
          ))}
          <PopoverTrigger asChild>
            <button
              id="add-people"
              type="button"
              role="combobox"
              aria-expanded={open}
              className="flex flex-1 gap-2 items-center px-1 h-6 text-sm text-left outline-none min-w-40 text-muted-foreground"
            >
              <SearchIcon className="size-4" />
              {value.length ? 'Add someone else' : 'Search by name or email'}
              <ChevronDown className="size-4 ms-auto" />
            </button>
          </PopoverTrigger>
        </div>
      </PopoverAnchor>
      <PopoverContent className="p-0 w-(--radix-popover-trigger-width) min-w-80" align="start">
        <ui.Command shouldFilter={false}>
          <ui.CommandInput placeholder="Name or email" value={text} onValueChange={setText} />
          <ui.CommandList>
            <ui.CommandEmpty>
              {text.trim().length < 3
                ? 'Type at least 3 letters of their name or email.'
                : searching
                  ? 'Searching'
                  : 'No one on Curvenote by that name or email.'}
            </ui.CommandEmpty>
            {shown.length > 0 && (
              <ui.CommandGroup heading="People on Curvenote">
                {shown.map((person) => (
                  <ui.CommandItem
                    key={person.id}
                    value={person.id}
                    data-checked={chosen(person.id)}
                    onSelect={() =>
                      onChange(
                        chosen(person.id)
                          ? value.filter((p) => p.id !== person.id)
                          : [...value, person],
                      )
                    }
                  >
                    <Avatar className="size-6">
                      <AvatarFallback className="text-[0.6rem]">
                        {initials(userLabel(person))}
                      </AvatarFallback>
                    </Avatar>
                    {userLabel(person)}
                    {person.email && <span className="text-muted-foreground">{person.email}</span>}
                  </ui.CommandItem>
                ))}
              </ui.CommandGroup>
            )}
          </ui.CommandList>
        </ui.Command>
      </PopoverContent>
    </Popover>
  );
}

/** "Showing 1 to 7 of 7 users", rows per page, and Previous and Next. */
function Pagination({
  page,
  count,
  first,
  last,
  total,
  pageSize,
  onPage,
  onPageSize,
}: {
  page: number;
  count: number;
  first: number;
  last: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  return (
    <div className="flex flex-wrap gap-4 justify-between items-center px-4 py-3 text-sm border-t text-muted-foreground">
      <span>
        Showing {first} to {last} of {total} {total === 1 ? 'user' : 'users'}
      </span>
      <div className="flex gap-4 items-center">
        <span className="flex gap-2 items-center">
          Rows per page
          <ui.Select value={String(pageSize)} onValueChange={(v) => onPageSize(Number(v))}>
            <ui.SelectTrigger size="sm" className="w-20" aria-label="Rows per page">
              <ui.SelectValue />
            </ui.SelectTrigger>
            <ui.SelectContent>
              {PAGE_SIZES.map((s) => (
                <ui.SelectItem key={s} value={String(s)}>
                  {s}
                </ui.SelectItem>
              ))}
            </ui.SelectContent>
          </ui.Select>
        </span>
        <span className="flex gap-1 items-center">
          <ui.Button
            variant="ghost"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
          >
            Previous
          </ui.Button>
          <span className="px-2 tabular-nums text-foreground" aria-live="polite">
            {page} of {count}
          </span>
          <ui.Button
            variant="ghost"
            size="sm"
            disabled={page >= count}
            onClick={() => onPage(page + 1)}
          >
            Next
          </ui.Button>
        </span>
      </div>
    </div>
  );
}
