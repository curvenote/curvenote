import { fileLabelError, generateUniqueFileLabel } from '../backend/uploads/utils.js';
import { getFilePath } from '../components/upload/utils.js';
import { canBeManuscript, mediaTypeOf, type RoleFile } from './fileFormats.js';
import { guessFileRoles, slotOfRole } from './fileRoles.js';
import type { FilesRow } from './files.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from './schema.js';

type DroppedUpload<T extends RoleFile> = { file: T; name: string; md5: string };

type UploadedFile = { path: string; name: string; slot: string; md5?: string };

export type DropTarget = {
  cdnKey: string;
  slots: string[];
  otherSlot: string;
  uploaded: UploadedFile[];
};

export type UploadBatch<T extends RoleFile> = {
  slot: string;
  files: { file: T; path: string; md5: string; type: string }[];
};

type DropPlan<T extends RoleFile> = {
  rows: FilesRow[];
  batches: UploadBatch<T>[];
  skipped: number;
};

type Drop<T extends RoleFile> = {
  current: FilesRow[];
  dropped: DroppedUpload<T>[];
  target: DropTarget;
};

function manuscriptTaken(step: FilesStepConfig, current: FilesRow[]): boolean {
  const manuscript = slotOfRole(step, 'manuscript');
  if (!manuscript) {
    return false;
  }
  return current.some(({ slot }) => slot === manuscript);
}

function newContent<T extends RoleFile>(
  dropped: DroppedUpload<T>[],
  target: DropTarget,
): DroppedUpload<T>[] {
  const seen = new Set(target.uploaded.flatMap(({ md5 }) => (md5 ? [md5] : [])));
  const names = new Set(target.uploaded.map(({ name }) => name));
  return dropped.filter(({ file, md5 }) => {
    if (seen.has(md5) || names.has(file.name)) {
      return false;
    }
    seen.add(md5);
    return true;
  });
}

function labelsBySlot(rows: FilesRow[]): Map<string | undefined, Set<string>> {
  const labels = new Map<string | undefined, Set<string>>();
  for (const { slot, label } of rows) {
    labels.set(slot, (labels.get(slot) ?? new Set()).add(label));
  }
  return labels;
}

function labelFor(
  name: string,
  slot: string | undefined,
  labels: Map<string | undefined, Set<string>>,
) {
  if (slot === LEAVE_OUT_SLOT) {
    return '';
  }
  const used = labels.get(slot) ?? new Set<string>();
  const label = generateUniqueFileLabel(name, used);
  labels.set(slot, used.add(label));
  return label;
}

function uploadSlotOf(slot: string | undefined, target: DropTarget): string {
  if (slot && target.slots.includes(slot)) {
    return slot;
  }
  return target.otherSlot;
}

function numberedName(name: string, count: number): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) {
    return `${name} (${count})`;
  }
  return `${name.slice(0, dot)} (${count})${name.slice(dot)}`;
}

function freeName(name: string, taken: (candidate: string) => boolean): string {
  let candidate = name;
  for (let count = 1; taken(candidate); count++) {
    candidate = numberedName(name, count);
  }
  return candidate;
}

export function planDrop<T extends RoleFile>(
  step: FilesStepConfig,
  { current, dropped, target }: Drop<T>,
): DropPlan<T> {
  const fresh = newContent(dropped, target);
  const roles = guessFileRoles(
    fresh.map(({ file, name }) => ({ name, type: file.type, size: file.size })),
    { manuscriptTaken: manuscriptTaken(step, current) },
  );
  const listed = new Set([...current, ...target.uploaded].map(({ path }) => path));
  const names = new Set([...current, ...target.uploaded].map(({ name }) => name));
  const labels = labelsBySlot(current);
  const rows: FilesRow[] = [];
  const batches = new Map<string, UploadBatch<T>>();
  fresh.forEach(({ file, md5 }, index) => {
    const slot = slotOfRole(step, roles[index]);
    const uploadSlot = uploadSlotOf(slot, target);
    const pathOf = (name: string) => getFilePath(target.cdnKey, uploadSlot, name);
    if (listed.has(pathOf(file.name))) {
      return;
    }
    const name = freeName(file.name, (candidate) => names.has(candidate));
    names.add(name);
    const path = pathOf(name);
    const label = labelFor(name, slot, labels);
    const type = mediaTypeOf(file);
    rows.push({ path, name, slot, label, size: file.size, type });
    const batch = batches.get(uploadSlot) ?? { slot: uploadSlot, files: [] };
    batch.files.push({ file, path, md5, type });
    batches.set(uploadSlot, batch);
  });
  return {
    rows: [...current, ...rows],
    batches: [...batches.values()],
    skipped: dropped.length - rows.length,
  };
}

export function withoutRow(rows: FilesRow[], path: string): FilesRow[] {
  return rows.filter((row) => row.path !== path);
}

export function mergeRows(shown: FilesRow[], server: FilesRow[]): FilesRow[] {
  const known = new Set(shown.map(({ path }) => path));
  const added = server.filter(({ path }) => !known.has(path));
  if (added.length === 0) {
    return shown;
  }
  return [...shown, ...added];
}

function oneFileSlots(step: FilesStepConfig): Set<string> {
  return new Set(step.slots.filter(({ multiple }) => multiple === false).map(({ slot }) => slot));
}

function guessedWithout(step: FilesStepConfig, row: FilesRow): string | undefined {
  const file = { name: row.name, type: row.type ?? '', size: row.size ?? 0 };
  const [role] = guessFileRoles([file], { manuscriptTaken: true });
  return slotOfRole(step, role);
}

function withFreeLabel(row: FilesRow, rows: FilesRow[]): FilesRow {
  if (!row.slot || row.slot === LEAVE_OUT_SLOT) {
    return row;
  }
  const others = rows
    .filter((other) => other.path !== row.path && other.slot === row.slot)
    .map(({ label }) => label);
  if (!fileLabelError(row.label, others)) {
    return row;
  }
  return { ...row, label: generateUniqueFileLabel(row.name, new Set(others)) };
}

export function withSlotChosen(
  step: FilesStepConfig,
  rows: FilesRow[],
  changed: FilesRow,
): FilesRow[] {
  const single = changed.slot !== undefined && oneFileSlots(step).has(changed.slot);
  const slots = new Map(rows.map(({ path, slot }) => [path, slot]));
  const chosen = rows.map((row) => {
    if (row.path === changed.path) {
      return changed;
    }
    if (single && row.slot === changed.slot) {
      return { ...row, slot: guessedWithout(step, row) };
    }
    return row;
  });
  return chosen.map((row) => {
    if (row.slot === slots.get(row.path)) {
      return row;
    }
    return withFreeLabel(row, chosen);
  });
}

export type CanTake = (row: FilesRow, slot: string) => boolean;

export function slotTaker(step: FilesStepConfig): CanTake {
  const manuscript = slotOfRole(step, 'manuscript');
  return (row, slot) => slot !== manuscript || canBeManuscript(row);
}
