import assert from 'node:assert/strict';
import test from 'node:test';
import { packageNameToVarName } from './generate-extensions.js';

test('creates unique identifiers from scoped extension package names', () => {
  assert.equal(packageNameToVarName('@demo/compliance'), 'demoCompliance');
  assert.equal(packageNameToVarName('@sample-extensions/compliance'), 'sampleExtensionsCompliance');
  assert.notEqual(
    packageNameToVarName('@demo/compliance'),
    packageNameToVarName('@sample-extensions/compliance'),
  );
});
