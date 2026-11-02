import type { FormTemplate } from './schema.js';

export type StepRefusal = { ok: false; message: string };

export type StepCheck = { ok: true } | StepRefusal;

export type StepEntriesCheck = { ok: true; entries: Record<string, string> } | StepRefusal;

export type StepCheckOptions = { complete: boolean };

export function parseStepIndex(
  template: FormTemplate,
  search: URLSearchParams,
): number | undefined {
  const raw = search.get('step');
  if (!raw || !/^\d+$/.test(raw)) {
    return undefined;
  }
  const index = Number(raw) - 1;
  return index >= 0 && index < template.steps.length ? index : undefined;
}

export function stepSearch(index: number): string {
  return `?step=${index + 1}`;
}

export function isLastStep(template: FormTemplate, index: number): boolean {
  return index === template.steps.length - 1;
}
