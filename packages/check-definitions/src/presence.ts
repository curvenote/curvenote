import { fail, pass } from './results.js';
import type { CheckResult } from './types.js';
import { isBlank } from './utils.js';

export type FundingFields = { statement?: string; awards?: unknown[] };

export function validateTitleExists(title: string | undefined): CheckResult {
  if (isBlank(title)) {
    return fail('No title found', { help: 'Add a title' });
  }
  return pass('Title exists', { nice: 'Title exists 🏷️' });
}

export function validateAbstractExists(abstract: string | undefined): CheckResult {
  if (isBlank(abstract)) {
    return fail('No abstract found', { help: 'Add an abstract' });
  }
  return pass('Abstract exists', { nice: 'Abstract exists 💯' });
}

function declaresFunding({ statement, awards }: FundingFields): boolean {
  return !isBlank(statement) || (awards?.length ?? 0) > 0;
}

export function validateFundingExists(funding: FundingFields[]): CheckResult {
  if (!funding.some(declaresFunding)) {
    return fail('No funding statement found', {
      help: 'Add your funding, or state that the work received no funding',
    });
  }
  return pass('Funding is declared', { nice: 'Funding is declared 💰' });
}

export function validateLicenseExists(license: string | undefined): CheckResult {
  if (isBlank(license)) {
    return fail('No license found', { help: 'Choose a license' });
  }
  return pass(`License is ${license}`, { nice: 'License is set ⚖️' });
}

export function validateCompetingInterestsExist(statement: string | undefined): CheckResult {
  if (isBlank(statement)) {
    return fail('No competing interests statement found', {
      help: 'Declare any competing interests, or state that there are none',
    });
  }
  return pass('Competing interests are declared', { nice: 'Competing interests are declared 🤝' });
}
