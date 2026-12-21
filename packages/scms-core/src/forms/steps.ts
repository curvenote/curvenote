import type { DraftFormStep } from './newWorkSteps.js';
import { readResumeStep } from './stamp.js';

export type StepRefusal = { ok: false; message: string };

export type StepCheck = { ok: true } | StepRefusal;

export type StepEntriesCheck = { ok: true; entries: Record<string, string> } | StepRefusal;

export type StepCheckOptions = { complete: boolean };

type StepList = { steps: readonly unknown[] };

function stepInForm(form: StepList, index: number): number | undefined {
  return index >= 0 && index < form.steps.length ? index : undefined;
}

export function parseStepIndex(form: StepList, search: URLSearchParams): number | undefined {
  const raw = search.get('step');
  if (!raw || !/^\d+$/.test(raw)) {
    return undefined;
  }
  return stepInForm(form, Number(raw) - 1);
}

type VersionedStepList = StepList & { version: number };

export function resumeStepIndex(form: VersionedStepList, metadata: unknown): number | undefined {
  const saved = readResumeStep(metadata);
  if (saved?.version !== form.version) {
    return undefined;
  }
  return stepInForm(form, saved.index);
}

export function furthestStepIndex(form: VersionedStepList, metadata: unknown): number | undefined {
  const saved = readResumeStep(metadata);
  if (saved?.version !== form.version) {
    return undefined;
  }
  return stepInForm(form, saved.furthest ?? saved.index);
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
