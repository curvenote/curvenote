import type { FilesRow } from './files.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from './schema.js';

export type FailedUploads = Record<string, string>;

function filesCount(count: number): string {
  if (count === 1) {
    return '1 file';
  }
  return `${count} files`;
}

export function skippedMessage(count: number): string {
  return `Skipped ${filesCount(count)} already on the work`;
}

export function failedMessage(rows: FilesRow[], failed: FailedUploads): string {
  const [path, error] = Object.entries(failed)[0];
  const name = rows.find((row) => row.path === path)?.name ?? path;
  const others = Object.keys(failed).length - 1;
  if (others === 0) {
    return `${name} didn't upload: ${error}. Drop it again to retry.`;
  }
  return `${name} and ${others} more didn't upload: ${error}. Drop them again to retry.`;
}

type SlotMove = { before: FilesRow[]; after: FilesRow[]; chosen: FilesRow };

export function movedMessage(
  step: FilesStepConfig,
  { before, after, chosen }: SlotMove,
): string | undefined {
  const slots = new Map(before.map(({ path, slot }) => [path, slot]));
  const moved = after.find(({ path, slot }) => path !== chosen.path && slots.get(path) !== slot);
  if (!moved) {
    return undefined;
  }
  if (moved.slot === LEAVE_OUT_SLOT) {
    return `${moved.name} won't be sent`;
  }
  const label = step.slots.find(({ slot }) => slot === moved.slot)?.label;
  if (!label) {
    return `${moved.name} needs a slot now`;
  }
  return `${moved.name} moved to ${label}`;
}
