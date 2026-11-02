import { z } from 'zod';
import type { StatementsStepConfig } from './schema.js';
import type { StepCheckOptions, StepEntriesCheck } from './steps.js';

export const acceptedStatementsSchema = z.record(z.string(), z.string());

export type AcceptedStatements = z.infer<typeof acceptedStatementsSchema>;

export function statementField(statementId: string): string {
  return `statement:${statementId}`;
}

export function postedStatements(step: StatementsStepConfig, form: FormData): string[] {
  return step.statements.map(({ id }) => id).filter((id) => form.has(statementField(id)));
}

type Statement = StatementsStepConfig['statements'][number];

export function isStatementAccepted(statement: Statement, accepted: AcceptedStatements): boolean {
  return accepted[statement.id] === statement.text;
}

export function checkStatements(
  step: StatementsStepConfig,
  posted: string[],
  { complete }: StepCheckOptions,
): StepEntriesCheck {
  const ticked = step.statements.filter(({ id }) => posted.includes(id));
  if (complete && ticked.length < step.statements.length) {
    return { ok: false, message: 'Accept every statement to continue' };
  }
  return { ok: true, entries: Object.fromEntries(ticked.map(({ id, text }) => [id, text])) };
}
