/** Types for config-secrets.mjs, the one copy of the signing-secret rules. */

export declare const SIGNING_SECRET_MIN_LENGTH: 32;
export declare const WEBHOOK_MIN_KEY_BYTES: 32;

export declare const RELAXED_SECRET_ENVIRONMENTS: readonly string[];

export declare const SAMPLE_SECRET_VALUES: readonly string[];

export declare const TEST_MACHINE_PUBLIC_KEY_SPKI: string;

export declare function isTestMachineKey(pem: unknown): boolean;
export declare function isTestMachinePublicKey(pem: unknown): boolean;

export declare function configEnvironmentFromEnv(
  env?: Record<string, string | undefined>,
): string | undefined;

export declare function isRelaxedSecretEnvironment(environment: string | undefined): boolean;

export type SecretProblem =
  | { type: 'shared'; keys: string[] }
  | { type: 'control'; key: string }
  | { type: 'short'; key: string }
  | { type: 'weak_key'; key: string }
  | { type: 'sample'; key: string }
  /** A format flag (its path) that mints a scoped machine token with no `api.machineTokens`. */
  | { type: 'machine_tokens_missing'; key: string }
  /** Test-only keys (`api.platformIdentity.testJwks`) outside test, ci-test and development. */
  | { type: 'test_keys'; key: string };

export declare function listSigningSecretKeys(config: unknown): string[];

export declare function findSharedSecrets(config: unknown): { keys: string[] }[];

export declare function findSecretProblems(
  config: unknown,
  environment: string | undefined,
  options?: { sampleValues?: Iterable<string> },
): SecretProblem[];

export declare function describeSecretProblem(problem: SecretProblem): string;

export declare function formatSecretProblems(problems: SecretProblem[]): string;
