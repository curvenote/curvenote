import type { WorkflowTransition } from './types.js';

export type AskedField = { name: string; label: string; multiline: boolean };

const ASKED_FIELDS: Record<string, AskedField[]> = {
  notes: [{ name: 'notes', label: 'Notes for the author', multiline: true }],
  reason: [{ name: 'reason', label: 'Reason', multiline: true }],
  posted: [
    { name: 'doi', label: 'DOI', multiline: false },
    { name: 'url', label: 'Link', multiline: false },
  ],
};

export function askedFields(transition: WorkflowTransition | undefined): AskedField[] {
  const asks = transition?.options?.asks;
  if (typeof asks !== 'string' || !Object.prototype.hasOwnProperty.call(ASKED_FIELDS, asks)) {
    return [];
  }
  return ASKED_FIELDS[asks];
}

export function missingAskedText(fields: AskedField[], values: Record<string, string>): string[] {
  return fields.filter((field) => !values[field.name]?.trim()).map((field) => field.label);
}
