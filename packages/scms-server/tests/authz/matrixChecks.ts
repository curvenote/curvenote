/**
 * The helper calls the shadow tests sweep: every site scope on two sites (through
 * `userHasSiteScope` by id and `userHasScope` by site name), every work scope on two works
 * (`userHasWorkScope`), and every system and app scope plus `work:create` and `work:list` on the
 * platform (`userHasScope`).
 */
import { app, flattenScopeTree, site, system, work } from '@curvenote/scms-core/server';
import {
  needForUserHasScope,
  needForUserHasSiteScope,
  needForUserHasWorkScope,
} from '../../src/backend/authz/legacyNeeds.server.js';
import type { Need } from '../../src/backend/authz/types.js';
import {
  userHasScope,
  userHasSiteScope,
  userHasWorkScope,
} from '../../src/backend/scopes.helpers.server.js';
import { FIXTURE_SITES, FIXTURE_WORKS, type FixtureUser } from '../../src/testing/index.js';

export type MatrixCheck = {
  helper: 'userHasScope' | 'userHasSiteScope' | 'userHasWorkScope';
  label: string;
  run(user: FixtureUser | undefined): boolean;
  /** The need the shadow (and `scopes` mode) gives `authorize` for this check. */
  need(user: FixtureUser | undefined): Need;
};

export function matrixChecks(): MatrixCheck[] {
  const checks: MatrixCheck[] = [];
  const sites = [FIXTURE_SITES.science, FIXTURE_SITES.other];
  for (const scope of flattenScopeTree(site)) {
    for (const s of sites) {
      checks.push({
        helper: 'userHasSiteScope',
        label: `userHasSiteScope ${scope} ${s.id}`,
        run: (user) => userHasSiteScope(user, scope, s.id),
        need: () => needForUserHasSiteScope(scope, s.id),
      });
      checks.push({
        helper: 'userHasScope',
        label: `userHasScope ${scope} siteName=${s.name}`,
        run: (user) => userHasScope(user, scope, s.name),
        need: (user) => needForUserHasScope(user, scope, s.name),
      });
    }
  }
  for (const scope of flattenScopeTree(work.id)) {
    for (const w of [FIXTURE_WORKS.mine, FIXTURE_WORKS.other]) {
      checks.push({
        helper: 'userHasWorkScope',
        label: `userHasWorkScope ${scope} ${w.id}`,
        run: (user) => userHasWorkScope(user, scope, w.id),
        need: () => needForUserHasWorkScope(scope, w.id),
      });
    }
  }
  for (const scope of [...flattenScopeTree({ system, app }), work.create, work.list]) {
    checks.push({
      helper: 'userHasScope',
      label: `userHasScope ${scope}`,
      run: (user) => userHasScope(user, scope),
      need: (user) => needForUserHasScope(user, scope),
    });
  }
  return checks;
}
