import assert from 'node:assert/strict';
import test from 'node:test';
import { generatePackageJson, packageNameToVarName } from './generate-extensions.js';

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

test('adds extension packages as optional dependencies', () => {
  const pkg = JSON.parse(generatePackageJson([{ name: '@test/extension' }]));

  assert.equal(pkg.optionalDependencies['@test/extension'], '*');
  assert.equal(pkg.dependencies['@test/extension'], undefined);
});
