import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFetcher, useSubmit } from 'react-router';
import { ui, cn } from '@curvenote/scms-core';
import type { GeneralError } from '@curvenote/scms-core';
import { ChevronDown, ChevronRight, Circle, Diamond, Minus, TriangleAlert } from 'lucide-react';
import {
  MATRIX_ROLE_ORDER,
  cellRule,
  diffScopes,
  isPrivilegedScope,
  knownScopes,
  scopeGroups,
  strayScopeNote,
  strayScopes,
  type CellRule,
  type ExtensionScopes,
  type ScopeGroupRow,
} from './scopeMatrix';

export type EditableSystemRole = {
  role: string;
  scopes: string[];
  fallback_scopes: string[];
  date_created: string | null;
  date_modified: string | null;
};

/** Per role, the scopes added (true) or taken off (false) since the row was loaded. */
type Edits = Record<string, Record<string, boolean>>;

type CellState = 'held' | 'extra' | 'missing' | 'empty' | 'blocked' | 'bad';

const ATTENTION_KEY = 'attention';

function fetcherKeyFor(role: string) {
  return `system-role-${role}`;
}

function applyEdits(base: readonly string[], edits: Record<string, boolean> | undefined) {
  const set = new Set(base);
  for (const [scope, held] of Object.entries(edits ?? {})) {
    if (held) set.add(scope);
    else set.delete(scope);
  }
  return set;
}

function cellState(held: boolean, inDefault: boolean, rule: CellRule): CellState {
  if (held && (!rule.allowed || rule.warning)) return 'bad';
  if (held) return inDefault ? 'held' : 'extra';
  if (!rule.allowed) return 'blocked';
  return inDefault ? 'missing' : 'empty';
}

const CELL_LABEL: Record<CellState, string> = {
  held: 'held, as the code default',
  extra: 'held, not in the code default',
  missing: 'in the code default, not held',
  empty: 'not held',
  blocked: 'not allowed on this role',
  bad: 'held, but',
};

function CellGlyph({ state }: { state: CellState }) {
  switch (state) {
    case 'held':
      return <Circle className="w-3.5 h-3.5 text-blue-700 fill-current dark:text-blue-400" />;
    case 'extra':
      return <Diamond className="w-3.5 h-3.5 text-orange-700 fill-current dark:text-orange-400" />;
    case 'missing':
      return <Circle className="w-3.5 h-3.5 text-red-700 dark:text-red-400" strokeWidth={2.5} />;
    case 'blocked':
      return <Minus className="w-3.5 h-3.5 text-gray-400 dark:text-gray-600" />;
    case 'bad':
      return <TriangleAlert className="w-3.5 h-3.5 text-orange-700 dark:text-orange-400" />;
    default:
      return <span className="w-1 h-1 bg-gray-300 rounded-full dark:bg-gray-600" />;
  }
}

function Legend() {
  const items: [CellState | 'add' | 'remove', string][] = [
    ['held', 'Held, as the code default'],
    ['extra', 'Held, not in the code default'],
    ['missing', 'In the code default, not held'],
    ['empty', 'Not held'],
    ['blocked', 'Not allowed on this role'],
    ['bad', 'Held, grants nothing or probably not intended'],
    ['add', 'Unsaved: will be added'],
    ['remove', 'Unsaved: will be removed'],
  ];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 items-center px-3 py-2 text-sm rounded-md border text-muted-foreground">
      {items.map(([state, label]) => (
        <span key={state} className="inline-flex gap-1.5 items-center">
          <span
            className={cn(
              'inline-flex justify-center items-center w-6 h-6 rounded border',
              state === 'add' && 'bg-green-100 border-green-300 dark:bg-green-900/40',
              state === 'remove' && 'bg-red-100 border-red-300 dark:bg-red-900/40',
              state === 'blocked' && 'bg-gray-50 dark:bg-gray-900',
              state === 'bad' && 'bg-orange-50 dark:bg-orange-950',
            )}
          >
            {state !== 'add' && state !== 'remove' && <CellGlyph state={state} />}
          </span>
          {label}
        </span>
      ))}
    </div>
  );
}

/** One role's save and reset requests: shows their outcome, and clears the role's edits once saved. */
function RoleSaveResult({ role, onSaved }: { role: string; onSaved: (role: string) => void }) {
  const fetcher = useFetcher<{ success?: boolean; error?: GeneralError | string }>({
    key: fetcherKeyFor(role),
  });
  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    if (fetcher.data.success) {
      ui.toastSuccess(`${role} saved`);
      onSaved(role);
    } else if (fetcher.data.error) {
      const error = fetcher.data.error;
      ui.toastError(
        `${role} not saved: ${typeof error === 'string' ? error : error.message || 'unknown error'}`,
      );
    }
    // Each response is handled once: a new submission gives fetcher.data a new identity
  }, [fetcher.state, fetcher.data, role, onSaved]);
  return null;
}

function RoleHeader({
  role,
  heldCount,
  added,
  removed,
  onReset,
}: {
  role: EditableSystemRole;
  heldCount: number;
  added: number;
  removed: number;
  onReset: () => void;
}) {
  const fetcher = useFetcher({ key: fetcherKeyFor(role.role) });
  const busy = fetcher.state !== 'idle';
  const stored = role.date_created !== null;
  return (
    <div className="flex flex-col gap-0.5 items-center px-1 py-2 font-normal">
      <span className="font-mono text-xs font-semibold">{role.role}</span>
      <span className="text-xs text-muted-foreground">{heldCount} held</span>
      <span className="text-xs text-muted-foreground">
        {stored ? 'stored row' : 'code default'}
      </span>
      {busy ? (
        <span className="text-xs font-medium">Saving</span>
      ) : added + removed > 0 ? (
        <span className="text-xs font-semibold text-green-800 dark:text-green-300">
          +{added} −{removed}
        </span>
      ) : stored ? (
        <button
          type="button"
          className="text-xs underline text-muted-foreground hover:text-foreground"
          onClick={onReset}
        >
          Reset
        </button>
      ) : (
        <span className="text-xs">&nbsp;</span>
      )}
    </div>
  );
}

interface SystemRoleScopeMatrixProps {
  roles: EditableSystemRole[];
  extensions: ExtensionScopes[];
  notForAdmin: string[];
  systemScopeRoles: string[];
  lockoutScopes: string[];
}

export function SystemRoleScopeMatrix({
  roles,
  extensions,
  notForAdmin,
  systemScopeRoles,
  lockoutScopes,
}: SystemRoleScopeMatrixProps) {
  const submit = useSubmit();
  const [edits, setEdits] = useState<Edits>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [diffOnly, setDiffOnly] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [resetRole, setResetRole] = useState<string | null>(null);

  const orderedRoles = useMemo(() => {
    const rank = (role: string) => {
      const index = MATRIX_ROLE_ORDER.indexOf(role);
      return index < 0 ? MATRIX_ROLE_ORDER.length : index;
    };
    return [...roles].sort((a, b) => rank(a.role) - rank(b.role) || a.role.localeCompare(b.role));
  }, [roles]);

  const groups = useMemo(() => scopeGroups(extensions), [extensions]);
  const known = useMemo(() => knownScopes(groups), [groups]);
  const strays = useMemo(
    () =>
      strayScopes(
        roles.map((role) => role.scopes),
        known,
      ),
    [roles, known],
  );

  const working = useMemo(
    () =>
      new Map(orderedRoles.map((role) => [role.role, applyEdits(role.scopes, edits[role.role])])),
    [orderedRoles, edits],
  );
  const bases = useMemo(
    () => new Map(orderedRoles.map((role) => [role.role, new Set(role.scopes)])),
    [orderedRoles],
  );
  const defaults = useMemo(
    () => new Map(orderedRoles.map((role) => [role.role, new Set(role.fallback_scopes)])),
    [orderedRoles],
  );

  const changes = useMemo(
    () =>
      // Only roles someone edited: diffScopes stores old alias names under their new names, so an
      // untouched row holding one would otherwise show a change nobody made
      orderedRoles
        .filter((role) => Object.keys(edits[role.role] ?? {}).length > 0)
        .map((role) => ({
          role: role.role,
          ...diffScopes(role.scopes, [...(working.get(role.role) ?? [])]),
        }))
        .filter((change) => change.added.length + change.removed.length > 0),
    [orderedRoles, working, edits],
  );

  const toggle = useCallback(
    (role: string, scope: string) => {
      setEdits((prev) => {
        const base = bases.get(role);
        const held = applyEdits([...(base ?? [])], prev[role]).has(scope);
        const next = { ...(prev[role] ?? {}) };
        if (!held === base?.has(scope)) delete next[scope];
        else next[scope] = !held;
        return { ...prev, [role]: next };
      });
    },
    [bases],
  );

  const clearRole = useCallback((role: string) => {
    setEdits((prev) => {
      const rest = { ...prev };
      delete rest[role];
      return rest;
    });
  }, []);

  const differs = useCallback(
    (scope: string) =>
      !known.has(scope) ||
      orderedRoles.some(
        (role) => working.get(role.role)?.has(scope) !== defaults.get(role.role)?.has(scope),
      ),
    [known, orderedRoles, working, defaults],
  );

  const q = query.trim().toLowerCase();
  const filtering = q.length > 0 || diffOnly;
  const visibleGroups = useMemo(() => {
    const all = [
      ...(strays.length > 0
        ? [
            {
              key: ATTENTION_KEY,
              title: 'Needs attention',
              description: 'Retired, renamed or unknown strings on a role',
              rows: strays.map((scope): ScopeGroupRow => ({ scope })),
            },
          ]
        : []),
      ...groups,
    ];
    return all
      .map((group) => ({
        ...group,
        visibleRows: group.rows.filter(
          (row) => (!q || row.scope.toLowerCase().includes(q)) && (!diffOnly || differs(row.scope)),
        ),
      }))
      .filter((group) => group.visibleRows.length > 0);
  }, [strays, groups, q, diffOnly, differs]);

  // The row as this page loaded it: the action refuses a save or reset if it has changed since
  const expectedModified = (role: string) =>
    roles.find((item) => item.role === role)?.date_modified ?? '';

  const saveAll = () => {
    for (const change of changes) {
      const formData = new FormData();
      formData.append('intent', 'system-role-update');
      formData.append('role', change.role);
      formData.append('scopes', change.scopes.join(', '));
      formData.append('expected_modified', expectedModified(change.role));
      submit(formData, { method: 'post', navigate: false, fetcherKey: fetcherKeyFor(change.role) });
    }
    setReviewOpen(false);
  };

  const confirmReset = () => {
    if (!resetRole) return;
    const formData = new FormData();
    formData.append('intent', 'system-role-delete');
    formData.append('role', resetRole);
    formData.append('expected_modified', expectedModified(resetRole));
    submit(formData, { method: 'post', navigate: false, fetcherKey: fetcherKeyFor(resetRole) });
    clearRole(resetRole);
    setResetRole(null);
  };

  // Problems the save action would refuse, found before anything is sent
  const blockers = changes.flatMap((change) => {
    const problems: string[] = [];
    if (change.scopes.length === 0) {
      problems.push(
        `${change.role} would hold no scopes: use Reset to go back to its code default`,
      );
    }
    if (change.role === 'ADMIN') {
      const lost = lockoutScopes.filter((scope) => !change.scopes.includes(scope));
      if (lost.length > 0) {
        problems.push(
          `ADMIN must keep ${lost.join(', ')}, or no one can open this page or repair the row`,
        );
      }
    }
    return problems;
  });

  return (
    <div className="space-y-3">
      {orderedRoles.map((role) => (
        <RoleSaveResult key={role.role} role={role.role} onSaved={clearRole} />
      ))}

      <div className="flex flex-wrap gap-2 items-center">
        <ui.Input
          type="search"
          aria-label="Search scopes"
          placeholder="Search scopes"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="flex-1 min-w-64"
        />
        <ui.ToggleGroup
          type="single"
          variant="outline"
          value={diffOnly ? 'differs' : 'all'}
          onValueChange={(value) => value && setDiffOnly(value === 'differs')}
          aria-label="Rows"
        >
          <ui.ToggleGroupItem value="all" className="flex-none px-3">
            All rows
          </ui.ToggleGroupItem>
          <ui.ToggleGroupItem value="differs" className="flex-none px-3">
            Rows that differ from a default
          </ui.ToggleGroupItem>
        </ui.ToggleGroup>
      </div>

      <Legend />

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm border-collapse min-w-[760px]">
          <thead className="bg-muted/50">
            <tr className="border-b">
              <th scope="col" className="px-3 py-2 text-xs font-semibold text-left">
                Scope
              </th>
              {orderedRoles.map((role) => {
                const change = changes.find((item) => item.role === role.role);
                return (
                  <th key={role.role} scope="col" className="w-24">
                    <RoleHeader
                      role={role}
                      heldCount={working.get(role.role)?.size ?? 0}
                      added={change?.added.length ?? 0}
                      removed={change?.removed.length ?? 0}
                      onReset={() => setResetRole(role.role)}
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          {visibleGroups.map((group) => {
            const isOpen = filtering || !!open[group.key];
            const attention = group.key === ATTENTION_KEY;
            return (
              <tbody key={group.key}>
                <tr className="border-t">
                  <th scope="rowgroup" colSpan={orderedRoles.length + 1} className="p-0">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpen((prev) => ({ ...prev, [group.key]: !isOpen }))}
                      className={cn(
                        'flex gap-2 items-center px-3 py-2 w-full text-left cursor-pointer hover:bg-muted/60',
                        attention ? 'bg-orange-50 dark:bg-orange-950/40' : 'bg-muted/30',
                      )}
                    >
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      )}
                      <span
                        className={cn(
                          'text-sm font-semibold',
                          !attention && 'font-mono',
                          attention && 'text-orange-800 dark:text-orange-300',
                        )}
                      >
                        {group.title}
                      </span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {group.description} · {group.visibleRows.length}{' '}
                        {group.visibleRows.length === 1 ? 'scope' : 'scopes'}
                      </span>
                    </button>
                  </th>
                </tr>
                {isOpen &&
                  group.visibleRows.map((row) => (
                    <tr key={row.scope} className="border-t border-muted">
                      <th
                        scope="row"
                        className="px-3 py-1.5 font-mono text-xs font-normal text-left break-all"
                        title={attention ? strayScopeNote(row.scope) : undefined}
                      >
                        <span className="inline-flex flex-wrap gap-1.5 items-center">
                          {row.scope}
                          {row.extension && (
                            <span className="font-sans text-muted-foreground">{row.extension}</span>
                          )}
                          {/* system: rows say it in their group header */}
                          {isPrivilegedScope(row.scope) && group.key !== 'system' && (
                            <ui.Badge variant="destructive" size="xs">
                              Privileged
                            </ui.Badge>
                          )}
                          {attention && (
                            <span className="font-sans text-orange-800 dark:text-orange-300">
                              {strayScopeNote(row.scope)}
                            </span>
                          )}
                        </span>
                      </th>
                      {orderedRoles.map((role) => {
                        const held = working.get(role.role)?.has(row.scope) ?? false;
                        const was = bases.get(role.role)?.has(row.scope) ?? false;
                        const rule: CellRule = known.has(row.scope)
                          ? cellRule(role.role, row.scope, { notForAdmin, systemScopeRoles })
                          : // Remove only: a stray string can come off the role that holds it, never go on another
                            {
                              allowed: was,
                              warning: true,
                              note: was
                                ? strayScopeNote(row.scope)
                                : `Remove only: ${strayScopeNote(row.scope)}`,
                            };
                        const state = cellState(
                          held,
                          defaults.get(role.role)?.has(row.scope) ?? false,
                          rule,
                        );
                        const label = `${role.role} ${row.scope}: ${CELL_LABEL[state]}${
                          rule.note ? ` (${rule.note})` : ''
                        }`;
                        return (
                          <td key={role.role} className="p-0 border-l border-muted">
                            <button
                              type="button"
                              aria-label={label}
                              title={label}
                              aria-pressed={held}
                              disabled={state === 'blocked'}
                              onClick={() => toggle(role.role, row.scope)}
                              className={cn(
                                'flex justify-center items-center w-full h-8 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-950 disabled:cursor-not-allowed disabled:hover:bg-transparent',
                                state === 'blocked' && 'bg-gray-50 dark:bg-gray-900',
                                state === 'bad' && 'bg-orange-50 dark:bg-orange-950',
                                held && !was && 'bg-green-100 dark:bg-green-900/40',
                                !held && was && 'bg-red-100 dark:bg-red-900/40',
                              )}
                            >
                              <CellGlyph state={state} />
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
              </tbody>
            );
          })}
        </table>
        {visibleGroups.length === 0 && (
          <p className="p-6 text-sm text-center text-muted-foreground">
            No scope matches this search and filter.
          </p>
        )}
      </div>

      {changes.length > 0 && (
        <div className="flex sticky bottom-4 flex-wrap gap-3 justify-between items-center px-4 py-3 text-sm rounded-md border shadow-lg bg-background">
          <span>
            Unsaved changes:{' '}
            {changes.map((change) => (
              <span key={change.role} className="mr-3 font-mono">
                {change.role} +{change.added.length} −{change.removed.length}
              </span>
            ))}
          </span>
          <div className="flex gap-2">
            <ui.Button variant="outline" onClick={() => setEdits({})}>
              Discard
            </ui.Button>
            <ui.Button onClick={() => setReviewOpen(true)}>Review and save</ui.Button>
          </div>
        </div>
      )}

      <ui.Dialog open={reviewOpen && changes.length > 0} onOpenChange={setReviewOpen}>
        <ui.DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <ui.DialogHeader>
            <ui.DialogTitle>
              Save changes to {changes.length} {changes.length === 1 ? 'role' : 'roles'}
            </ui.DialogTitle>
            <ui.DialogDescription>
              Each role is saved on its own and gets a ROLE_UPDATED Activity row listing what was
              added and removed.
            </ui.DialogDescription>
          </ui.DialogHeader>
          <div className="space-y-3">
            {blockers.map((problem) => (
              <p
                key={problem}
                className="px-3 py-2 text-sm text-red-900 bg-red-50 rounded-md border border-red-300 dark:bg-red-950 dark:text-red-100"
              >
                {problem}
              </p>
            ))}
            {changes.map((change) => {
              const privileged = change.added.filter(isPrivilegedScope);
              return (
                <div key={change.role} className="p-3 space-y-1.5 rounded-md border">
                  <p className="font-mono text-sm font-semibold">{change.role}</p>
                  {privileged.length > 0 && (
                    <p className="text-sm text-red-800 dark:text-red-300">
                      Adds privileged {privileged.length === 1 ? 'scope' : 'scopes'}:{' '}
                      {privileged.join(', ')}
                    </p>
                  )}
                  {change.role === 'ADMIN' && change.removed.length > 0 && (
                    <p className="text-sm text-orange-800 dark:text-orange-300">
                      Every admin loses the removed scopes once the admin bypass is gone.
                    </p>
                  )}
                  <ul className="font-mono text-xs">
                    {change.added.map((scope) => (
                      <li key={`+${scope}`} className="text-green-800 dark:text-green-300">
                        + {scope}
                      </li>
                    ))}
                    {change.removed.map((scope) => (
                      <li key={`-${scope}`} className="text-red-800 line-through dark:text-red-300">
                        − {scope}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <ui.DialogFooter>
            <ui.Button variant="outline" onClick={() => setReviewOpen(false)}>
              Back
            </ui.Button>
            <ui.Button onClick={saveAll} disabled={blockers.length > 0}>
              Save {changes.length === 1 ? changes[0].role : 'all'}
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>

      <ui.Dialog open={resetRole !== null} onOpenChange={(value) => !value && setResetRole(null)}>
        <ui.DialogContent>
          <ui.DialogHeader>
            <ui.DialogTitle>Reset {resetRole} to its code default</ui.DialogTitle>
            <ui.DialogDescription>
              This deletes the stored row for {resetRole}, and any unsaved changes to it. The role
              then holds its code default until it is saved again. A ROLE_UPDATED Activity row
              records the reset.
            </ui.DialogDescription>
          </ui.DialogHeader>
          <ui.DialogFooter>
            <ui.Button variant="outline" onClick={() => setResetRole(null)}>
              Cancel
            </ui.Button>
            <ui.Button variant="destructive" onClick={confirmReset}>
              Reset {resetRole}
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </div>
  );
}
