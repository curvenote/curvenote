// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import { UNFINISHED_VERSION_STATUSES } from './versionStatus.js';
import {
  CLOSED_REVIEW_WORKFLOW,
  OPEN_REVIEW_WORKFLOW,
  PRIVATE_SITE_WORKFLOW,
  SIMPLE_PUBLIC_WORKFLOW,
} from './workflows.js';

const CORE_WORKFLOWS = [
  SIMPLE_PUBLIC_WORKFLOW,
  PRIVATE_SITE_WORKFLOW,
  OPEN_REVIEW_WORKFLOW,
  CLOSED_REVIEW_WORKFLOW,
];

describe('UNFINISHED_VERSION_STATUSES', () => {
  it.each(CORE_WORKFLOWS.map((workflow) => [workflow.name, workflow]))(
    'are the states only the author sees in the %s workflow',
    (_name, workflow) => {
      const authorOnly = Object.values(workflow.states)
        .filter((state) => state.authorOnly && !state.visible)
        .map((state) => state.name);
      expect(authorOnly.sort()).toEqual([...UNFINISHED_VERSION_STATUSES].sort());
    },
  );
});
