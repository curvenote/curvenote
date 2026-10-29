import assert from 'node:assert/strict';
import test from 'node:test';
import { packageNameToVarName } from './generate-extensions.js';

test('creates unique identifiers from scoped extension package names', () => {
  assert.equal(packageNameToVarName('@deposit-ext/compliance'), 'depositExtCompliance');
  assert.equal(
    packageNameToVarName('@other-ext-dashboard/compliance'),
    'otherExtDashboardCompliance',
  );
  assert.notEqual(
    packageNameToVarName('@deposit-ext/compliance'),
    packageNameToVarName('@other-ext-dashboard/compliance'),
  );
});
