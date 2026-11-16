import type { DraftFormStep } from './newWorkSteps.js';

export type StepRefusal = { ok: false; message: string };

export type StepCheck = { ok: true } | StepRefusal;

export type StepEntriesCheck = { ok: true; entries: Record<string, string> } | StepRefusal;

export type StepCheckOptions = { complete: boolean };

type StepList = { steps: readonly unknown[] };

export function parseStepIndex(form: StepList, search: URLSearchParams): number | undefined {
  const raw = search.get('step');
  if (!raw || !/^\d+$/.test(raw)) {
    return undefined;
  }
  const index = Number(raw) - 1;
  return index >= 0 && index < form.steps.length ? index : undefined;
}

export function stepSearch(index: number): string {
  return `?step=${index + 1}`;
}

export function isLastStep(form: StepList, index: number): boolean {
  return index === form.steps.length - 1;
}

const OWN_HEADING_STEPS = new Set<DraftFormStep['type']>(['preview', 'questions']);

export function hasOwnHeading(step: DraftFormStep): boolean {
  return OWN_HEADING_STEPS.has(step.type);
}
