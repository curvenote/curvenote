import type { CheckResult, CheckStatus } from '@curvenote/check-definitions';

export type ProcessedHelp = { help: string; optional: boolean | undefined; status: CheckStatus };

export type Processed = {
  id: string;
  status: CheckStatus;
  title: string;
  hide?: boolean;
  optional?: boolean;
  optionalCause?: boolean;
  purpose: string;
  help?: string;
  processedHelp?: ProcessedHelp[];
  nice: string[];
  tags: string[];
  checks: CheckResult[];
  errors: Processed[];
};

export type Results = {
  results: Processed[];
  checksRan: number;
  checksPassed: number;
  checksFailed: number;
  optionalChecksFailed: number;
};
