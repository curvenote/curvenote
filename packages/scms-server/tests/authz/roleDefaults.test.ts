/* eslint-disable import/no-extraneous-dependencies */
/**
 * The system roles' code defaults (`DEFAULT_SYSTEM_ROLE_SCOPES`) hold every scope a
 * signed-in-only route asks for, for every role but ANON. USER and SERVICE hold them; ANON stays
 * empty, so a real user with system role ANON is refused by those routes. The same scopes reach
 * existing `SystemRoleScope` rows through the role-scope migrations, which
 * `roleScopeMigrations.test.ts` checks against these defaults.
 */
import { describe, expect, test } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { app, job, work } from '@curvenote/scms-core/server';
import { DEFAULT_SYSTEM_ROLE_SCOPES } from '../../src/backend/roles.server.js';

describe('system role defaults', () => {
  test('USER default holds the four added scopes', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]).toEqual(
      expect.arrayContaining([
        work.create,
        app.uploads.create,
        app.routers.create,
        job.create.cliCheck,
      ]),
    );
  });

  test('USER default does not hold app:works:create-draft (the /app/works new-draft intent)', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]).not.toContain(app.works.createDraft);
  });

  test('SERVICE default holds the four added scopes', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.SERVICE]).toEqual(
      expect.arrayContaining([
        app.works.createDraft,
        app.uploads.create,
        app.routers.create,
        job.create.cliCheck,
      ]),
    );
  });

  test('ANON default is still []', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.ANON]).toEqual([]);
  });
});

describe('system role defaults', () => {
  test('USER default holds app:users:search and app:help:request', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.USER]).toEqual(
      expect.arrayContaining([app.users.search, app.help.request]),
    );
  });

  test('SERVICE default holds app:users:search and app:help:request', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.SERVICE]).toEqual(
      expect.arrayContaining([app.users.search, app.help.request]),
    );
  });

  test('ANON default is []', () => {
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.ANON]).toEqual([]);
  });
});
