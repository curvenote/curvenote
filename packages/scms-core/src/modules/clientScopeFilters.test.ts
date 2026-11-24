// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { ClientExtension, WorkCreateOption } from './extensions/types.js';
import { getAvailableScopedTasks } from './extensions/tasks.js';
import { getAllowedBuiltinTaskIds } from './builtinTasks/metadata.js';
import { BUILTIN_TASK_IDS } from './builtinTasks/ids.js';
import {
  getAvailableWorkCreateOptions,
  getExtensionWorkCreateOptions,
} from './workCreate/workCreateOptions.js';
import { scopes } from '../scopes.js';

/**
 * The work-create options, the built-in dashboard tasks and the extension tasks are
 * filtered with `clientHasScope`, so an admin sees an item through the bypass only while the
 * server says it is in bypass mode (`admin_bypass`), and otherwise by holding its scopes. Holding
 * `system:admin` alone no longer shows everything.
 */
const ADMIN_BYPASS = { scopes: [scopes.system.admin], admin_bypass: true };
const ADMIN_NO_BYPASS = { scopes: [scopes.system.admin], admin_bypass: false };
const HOLDER = { scopes: [scopes.app.works.upload, scopes.app.works.checks.feature] };
const NONE = { scopes: [scopes.app.works.feature] };

const scopedOption: WorkCreateOption = {
  id: 'deposit-form',
  label: 'Deposit',
  metadataKey: 'deposit',
  startPath: '/app/works/deposit',
  scopes: [scopes.app.works.upload],
};

const extension: ClientExtension = {
  id: 'deposit-ext',
  name: 'Deposit',
  description: 'Deposit',
  registerNavigation: () => [],
  getWorkCreateOptions: () => [scopedOption],
  getTasks: () => [
    {
      id: 'scoped-task',
      name: 'Scoped',
      description: '',
      scopes: [scopes.app.works.upload],
    } as never,
    { id: 'open-task', name: 'Open', description: '' } as never,
  ],
} as ClientExtension;

const CONFIG = { 'deposit-ext': { routes: true, task: true } };

describe('work-create options', () => {
  it('an admin in bypass mode sees an option whose scope it lacks', () => {
    expect(getExtensionWorkCreateOptions(CONFIG, [extension], ADMIN_BYPASS)).toHaveLength(1);
  });

  it('system:admin without admin_bypass does not show it', () => {
    expect(getExtensionWorkCreateOptions(CONFIG, [extension], ADMIN_NO_BYPASS)).toEqual([]);
    expect(getExtensionWorkCreateOptions(CONFIG, [extension], [scopes.system.admin])).toEqual([]);
  });

  it('a holder of the scopes sees it; a user without them does not', () => {
    expect(getExtensionWorkCreateOptions(CONFIG, [extension], HOLDER)).toHaveLength(1);
    expect(getExtensionWorkCreateOptions(CONFIG, [extension], NONE)).toEqual([]);
  });

  it('the built-in check option follows the same rule', () => {
    const ids = (holder: Parameters<typeof getAvailableWorkCreateOptions>[2]) =>
      getAvailableWorkCreateOptions({}, [], holder).map(({ id }) => id);
    expect(ids(ADMIN_BYPASS)).toContain('check');
    expect(ids(ADMIN_NO_BYPASS)).not.toContain('check');
    expect(ids(HOLDER)).toContain('check');
    expect(ids(NONE)).not.toContain('check');
  });
});

describe('built-in dashboard tasks', () => {
  const builtins = [BUILTIN_TASK_IDS.automatedChecks];

  it('an admin in bypass mode sees the automated checks task', () => {
    expect(getAllowedBuiltinTaskIds(builtins, ADMIN_BYPASS)).toEqual(builtins);
  });

  it('system:admin without admin_bypass does not; a holder of the scope does', () => {
    expect(getAllowedBuiltinTaskIds(builtins, ADMIN_NO_BYPASS)).toEqual([]);
    expect(getAllowedBuiltinTaskIds(builtins, [scopes.system.admin])).toEqual([]);
    expect(getAllowedBuiltinTaskIds(builtins, HOLDER)).toEqual(builtins);
    expect(getAllowedBuiltinTaskIds(builtins, NONE)).toEqual([]);
  });
});

describe('extension tasks', () => {
  it('an admin in bypass mode sees every task', () => {
    expect(getAvailableScopedTasks(CONFIG, [extension], ADMIN_BYPASS)).toEqual({
      'deposit-ext': ['scoped-task', 'open-task'],
    });
  });

  it('system:admin without admin_bypass sees only the tasks with no scopes', () => {
    expect(getAvailableScopedTasks(CONFIG, [extension], ADMIN_NO_BYPASS)).toEqual({
      'deposit-ext': ['open-task'],
    });
  });

  it('a holder sees the scoped task; a user without the scope does not', () => {
    expect(getAvailableScopedTasks(CONFIG, [extension], HOLDER)).toEqual({
      'deposit-ext': ['scoped-task', 'open-task'],
    });
    expect(getAvailableScopedTasks(CONFIG, [extension], NONE)).toEqual({
      'deposit-ext': ['open-task'],
    });
  });
});
