import { formatDate } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import type { TimelineNote } from '@curvenote/submission-sender';

export type NotedRow = { id: string; version: number; notes: Prisma.JsonValue };

function storedNotes(row: NotedRow): TimelineNote[] {
  if (!Array.isArray(row.notes)) {
    return [];
  }
  return row.notes as TimelineNote[];
}

function sameNote(first: TimelineNote, second: TimelineNote): boolean {
  return (
    first.version === second.version &&
    first.at === second.at &&
    first.text === second.text &&
    first.detail === second.detail &&
    first.flagged === second.flagged
  );
}

export function readNotes(rows: NotedRow[]): TimelineNote[] {
  return rows.flatMap(storedNotes).sort((first, second) => first.at.localeCompare(second.at));
}

function notesFor(row: NotedRow, rows: NotedRow[], notes: TimelineNote[]): TimelineNote[] {
  const versions = new Set(rows.map(({ version }) => version));
  const latest = rows[rows.length - 1];
  return notes.filter(
    (note) => note.version === row.version || (row === latest && !versions.has(note.version)),
  );
}

export async function appendNotes(
  tx: Prisma.TransactionClient,
  rows: NotedRow[],
  notes: TimelineNote[],
): Promise<void> {
  const stored = rows.flatMap(storedNotes);
  for (const row of rows) {
    const fresh = notesFor(row, rows, notes).filter(
      (note) => !stored.some((known) => sameNote(known, note)),
    );
    if (fresh.length === 0) {
      continue;
    }
    await tx.$executeRaw`UPDATE "PeerSentVersion" SET notes = notes || ${JSON.stringify(fresh)}::jsonb, date_modified = ${formatDate()} WHERE id = ${row.id}`;
  }
}
