import type { ZodError } from 'zod';

/** Serialized validation errors are diagnostics, not a copy of the input: keep them bounded. */
export const MAX_VALIDATION_ERROR_ISSUES = 20;
export const MAX_VALIDATION_ERROR_MESSAGE_LENGTH = 4096;

const MAX_VALIDATION_ISSUE_MESSAGE_LENGTH = 512;
const MAX_VALIDATION_ISSUE_PATH_SEGMENTS = 20;
const MAX_VALIDATION_ISSUE_PATH_SEGMENT_LENGTH = 128;
const MAX_VALIDATION_ISSUE_ARRAY_ITEMS = 20;
const TRUNCATED_VALIDATION_ERROR = '... validation error truncated';

function truncateText(text: string, maxLength: number) {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 3)}...`;
}

function truncatePathSegment(segment: unknown) {
  if (typeof segment === 'number') return segment;
  return truncateText(String(segment), MAX_VALIDATION_ISSUE_PATH_SEGMENT_LENGTH);
}

function boundedScalar(value: unknown) {
  if (typeof value === 'string') return truncateText(value, MAX_VALIDATION_ISSUE_MESSAGE_LENGTH);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
  return undefined;
}

function boundedIssueField(value: unknown) {
  const scalar = boundedScalar(value);
  if (scalar !== undefined || value === null) return scalar;
  if (!Array.isArray(value)) return undefined;
  return value
    .slice(0, MAX_VALIDATION_ISSUE_ARRAY_ITEMS)
    .map(boundedScalar)
    .filter((item) => item !== undefined);
}

/**
 * Bounds the count and size of raw Zod issues before they are serialized. Diagnostics keep scalar
 * fields and short primitive arrays, but never copy nested input or error objects back to the caller.
 */
export function boundedValidationIssues<T extends ZodError['issues'][number]>(issues: T[]): T[] {
  return issues.slice(0, MAX_VALIDATION_ERROR_ISSUES).map((issue) => {
    const { message, path, ...fields } = issue as any;
    const bounded: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(fields)) {
      const boundedValue = boundedIssueField(value);
      if (boundedValue !== undefined) bounded[key] = boundedValue;
    }
    return {
      ...bounded,
      message: truncateText(String(message), MAX_VALIDATION_ISSUE_MESSAGE_LENGTH),
      path: Array.isArray(path)
        ? path.slice(0, MAX_VALIDATION_ISSUE_PATH_SEGMENTS).map(truncatePathSegment)
        : path,
    } as T;
  });
}

export function formatValidationIssue(issue: ZodError['issues'][number]) {
  const { message, code, path, expected, received } = issue as any;
  let msg = `${message}[${code}](path: ${path.join('.')}`;
  if (expected) msg += `, expected: ${expected}`;
  if (received) msg += `, received: ${received}`;
  msg += ')';
  return msg;
}

export function serializeValidationIssues(
  issues: ZodError['issues'],
  formatIssue: (issue: ZodError['issues'][number]) => string = formatValidationIssue,
) {
  const boundedIssues = boundedValidationIssues(issues);
  const omitted = Math.max(0, issues.length - boundedIssues.length);
  const omittedText =
    omitted > 0 ? `, and ${omitted} more validation issue${omitted === 1 ? '' : 's'} omitted` : '';
  let details = boundedIssues.map(formatIssue).join(', ');
  if (details.length + omittedText.length > MAX_VALIDATION_ERROR_MESSAGE_LENGTH) {
    const keep = Math.max(
      0,
      MAX_VALIDATION_ERROR_MESSAGE_LENGTH - omittedText.length - TRUNCATED_VALIDATION_ERROR.length,
    );
    details = `${details.slice(0, keep)}${TRUNCATED_VALIDATION_ERROR}`;
  }
  return `${details}${omittedText}`;
}
