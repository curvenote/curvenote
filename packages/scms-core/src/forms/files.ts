import { z } from 'zod';
import { FileMetadataSectionItemSchema } from '../backend/uploads/schema.js';
import { fileLabelError, generateUniqueFileLabel } from '../backend/uploads/utils.js';
import { canBeManuscript } from './fileFormats.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from './schema.js';
import type { StepRefusal } from './steps.js';

export const filesAnswersSchema = z.object({
  certified: z.boolean(),
  files: z.record(z.string(), z.object({ slot: z.string().optional(), label: z.string() })),
});

export type FilesAnswers = z.infer<typeof filesAnswersSchema>;

export const workFileSchema = FileMetadataSectionItemSchema.pick({
  path: true,
  name: true,
  slot: true,
  label: true,
  order: true,
}).merge(FileMetadataSectionItemSchema.pick({ size: true, type: true }).partial());

export type WorkFile = z.infer<typeof workFileSchema>;

export type FilesRow = {
  path: string;
  name: string;
  slot: string | undefined;
  label: string;
  size?: number;
  type?: string;
};

export type FileKind = 'file' | 'image' | 'video' | 'table';

const TABLE_TYPES = ['text/csv', 'application/vnd.ms-excel', 'spreadsheetml'];

export function fileKind(type: string | undefined): FileKind {
  if (type?.startsWith('image/')) {
    return 'image';
  }
  if (type?.startsWith('video/')) {
    return 'video';
  }
  if (type && TABLE_TYPES.some((tableType) => type.includes(tableType))) {
    return 'table';
  }
  return 'file';
}

export type FilesField = { path: string; slot: string; label: string };

export type FilesPosted = { rows: FilesField[]; certified: boolean };

type FilesCheck = { ok: true; answers: FilesAnswers } | StepRefusal;

function workSlotMatch(step: FilesStepConfig, workSlot: string): string | undefined {
  const lastPart = workSlot.split('/').pop();
  return step.slots.find(({ slot }) => slot === lastPart)?.slot;
}

function answerSlots(step: FilesStepConfig): Set<string> {
  return new Set([...step.slots.map(({ slot }) => slot), LEAVE_OUT_SLOT]);
}

function savedSlot(step: FilesStepConfig, slot: string | undefined): string | undefined {
  if (slot && answerSlots(step).has(slot)) {
    return slot;
  }
  return undefined;
}

function slotRank(step: FilesStepConfig, slot: string | undefined): number {
  const index = step.slots.findIndex((item) => item.slot === slot);
  return index === -1 ? step.slots.length : index;
}

function byWorkOrder(a: WorkFile, b: WorkFile): number {
  return (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name);
}

export function filesRows(
  step: FilesStepConfig,
  workFiles: WorkFile[],
  saved?: FilesAnswers,
): FilesRow[] {
  const usedLabels = new Map<string | undefined, Set<string>>();
  const rows = [...workFiles].sort(byWorkOrder).map((file) => {
    const answer = saved?.files[file.path];
    const slot = answer ? savedSlot(step, answer.slot) : workSlotMatch(step, file.slot);
    const labels = usedLabels.get(slot) ?? new Set<string>();
    const label = answer?.label ?? file.label ?? generateUniqueFileLabel(file.name, labels);
    labels.add(label);
    usedLabels.set(slot, labels);
    return { path: file.path, name: file.name, slot, label, size: file.size, type: file.type };
  });
  return rows.sort((a, b) => slotRank(step, a.slot) - slotRank(step, b.slot));
}

function manuscriptFormatError(
  step: FilesStepConfig,
  workFiles: WorkFile[],
  rows: FilesField[],
): string | undefined {
  const manuscript = step.slots.find(({ role }) => role === 'manuscript');
  if (!manuscript) {
    return undefined;
  }
  const byPath = new Map(workFiles.map((file) => [file.path, file]));
  const wrong = rows.some(({ path, slot }) => {
    const file = byPath.get(path);
    return slot === manuscript.slot && file && !canBeManuscript(file);
  });
  if (wrong) {
    return `Only a .docx or .pdf file can be the ${manuscript.label}`;
  }
  return undefined;
}

function structureError(
  step: FilesStepConfig,
  workFiles: WorkFile[],
  rows: FilesField[],
): string | undefined {
  const paths = new Set(workFiles.map(({ path }) => path));
  if (rows.some(({ path }) => !paths.has(path))) {
    return 'These files are not on this work version';
  }
  const slots = answerSlots(step);
  const unknown = rows
    .filter(({ slot }) => slot && !slots.has(slot))
    .map(({ slot }) => `Unknown slot: ${slot}`)[0];
  return unknown ?? manuscriptFormatError(step, workFiles, rows);
}

function slotCountError(step: FilesStepConfig, answers: FilesAnswers): string | undefined {
  const assigned = Object.values(answers.files);
  for (const { slot, label, optional = true, multiple = true } of step.slots) {
    const count = assigned.filter((answer) => answer.slot === slot).length;
    if (!multiple && count > 1) {
      return optional ? `Choose at most one ${label}` : `Choose exactly one ${label}`;
    }
    if (!optional && count === 0) {
      return multiple ? `Choose at least one ${label}` : `Choose exactly one ${label}`;
    }
  }
  return undefined;
}

type LabelledFile = { path: string; slot?: string; label: string };

export function includedFilesCount(rows: { slot?: string }[]): number {
  return rows.filter(({ slot }) => slot && slot !== LEAVE_OUT_SLOT).length;
}

export function labelErrors(rows: LabelledFile[]): Map<string, string> {
  const errors = new Map<string, string>();
  for (const row of rows) {
    if (!row.slot || row.slot === LEAVE_OUT_SLOT) {
      continue;
    }
    const others = rows
      .filter((other) => other !== row && other.slot === row.slot)
      .map((other) => other.label);
    const error = fileLabelError(row.label, others);
    if (error) {
      errors.set(row.path, error);
    }
  }
  return errors;
}

function completeError(
  step: FilesStepConfig,
  workFiles: WorkFile[],
  answers: FilesAnswers,
): string | undefined {
  const errors = labelErrors(
    Object.entries(answers.files).map(([path, answer]) => ({ path, ...answer })),
  );
  for (const file of [...workFiles].sort(byWorkOrder)) {
    if (!answers.files[file.path]?.slot) {
      return `Choose a slot for ${file.name}`;
    }
    const labelError = errors.get(file.path);
    if (labelError) {
      return `${file.name}: ${labelError}`;
    }
  }
  return (
    slotCountError(step, answers) ??
    (answers.certified ? undefined : 'Confirm the files to continue')
  );
}

export function checkFilesAnswers(
  step: FilesStepConfig,
  workFiles: WorkFile[],
  { rows, certified }: FilesPosted,
  { complete }: { complete: boolean },
): FilesCheck {
  const refused = structureError(step, workFiles, rows);
  if (refused) {
    return { ok: false, message: refused };
  }
  const files = Object.fromEntries(
    rows.map(({ path, slot, label }) => [path, slot ? { slot, label } : { label }]),
  );
  const answers = { certified, files };
  const incomplete = complete ? completeError(step, workFiles, answers) : undefined;
  return incomplete ? { ok: false, message: incomplete } : { ok: true, answers };
}
