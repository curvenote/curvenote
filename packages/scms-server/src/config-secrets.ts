/**
 * The signing-secret checks: two signing secrets must not share a value, and outside
 * test, ci-test and development each must be long enough and not a sample value.
 *
 * The rules live once, in `scripts/lib/config-secrets.mjs`, which imports only `node:crypto` so a
 * deploy job that has not installed the workspace can run them
 * (`scripts/check-config-secrets.mjs`). This module re-exports them for `getConfig`
 * and the package's users; `config-secrets.d.mts` beside the rules types them.
 */
export {
  SIGNING_SECRET_MIN_LENGTH,
  RELAXED_SECRET_ENVIRONMENTS,
  SAMPLE_SECRET_VALUES,
  TEST_MACHINE_PUBLIC_KEY_SPKI,
  isTestMachineKey,
  isTestMachinePublicKey,
  configEnvironmentFromEnv,
  isRelaxedSecretEnvironment,
  listSigningSecretKeys,
  findSharedSecrets,
  findSecretProblems,
  describeSecretProblem,
  formatSecretProblems,
} from '../../../scripts/lib/config-secrets.mjs';
export type { SecretProblem } from '../../../scripts/lib/config-secrets.mjs';
