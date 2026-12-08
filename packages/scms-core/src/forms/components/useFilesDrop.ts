import { useEffect, useRef, useState } from 'react';
import * as ui from '../../components/ui/index.js';
import { getFileMD5Hash } from '../../components/upload/utils.js';
import { droppedFiles } from '../droppedFiles.js';
import type { FilesRow } from '../files.js';
import {
  failedMessage,
  movedMessage,
  skippedMessage,
  type FailedUploads,
} from '../dropMessages.js';
import {
  mergeRows,
  withoutRow,
  planDrop,
  withSlotChosen,
  type DropTarget,
  type UploadBatch,
} from '../filesDrop.js';
import type { FilesStepConfig } from '../schema.js';

type DropBatch = UploadBatch<File> & { id: number };

async function withHashes(files: File[]) {
  return Promise.all(
    droppedFiles(files).map(async ({ file, name }) => {
      const md5 = await getFileMD5Hash(file);
      return { file, name, md5 };
    }),
  );
}

type FilesDrop = {
  rows: FilesRow[];
  batches: DropBatch[];
  progress: Map<string, number>;
  failures: string[];
  drop: (files: File[]) => Promise<void>;
  track: (path: string, percent: number) => void;
  settle: (batch: DropBatch, failed: FailedUploads) => void;
  choose: (changed: FilesRow) => void;
  forget: (path: string) => void;
};

export function useFilesDrop(
  step: FilesStepConfig,
  serverRows: FilesRow[],
  target: DropTarget | undefined,
): FilesDrop {
  const [rows, setRows] = useState(serverRows);
  const [batches, setBatches] = useState<DropBatch[]>([]);
  const [progress, setProgress] = useState(new Map<string, number>());
  const [failures, setFailures] = useState<string[]>([]);
  const latestRows = useRef(rows);
  const nextBatch = useRef(0);

  useEffect(() => {
    latestRows.current = rows;
  }, [rows]);

  useEffect(() => {
    setRows((shown) => mergeRows(shown, serverRows));
  }, [serverRows]);

  async function drop(files: File[]) {
    if (!target) {
      return;
    }
    setFailures([]);
    const dropped = await withHashes(files);
    const plan = planDrop(step, { current: latestRows.current, dropped, target });
    setRows(plan.rows);
    const added = plan.batches.map((batch) => ({ ...batch, id: nextBatch.current++ }));
    setBatches((current) => [...current, ...added]);
    if (plan.skipped > 0) {
      ui.toastInfo(skippedMessage(plan.skipped));
    }
  }

  function track(path: string, percent: number) {
    setProgress((current) => new Map(current).set(path, percent));
  }

  function settle(batch: DropBatch, failed: FailedUploads) {
    setBatches((current) => current.filter(({ id }) => id !== batch.id));
    if (Object.keys(failed).length === 0) {
      return;
    }
    const message = failedMessage(latestRows.current, failed);
    setFailures((current) => [...current, message]);
    setRows((current) => current.filter(({ path }) => !(path in failed)));
  }

  function choose(chosen: FilesRow) {
    const before = latestRows.current;
    const after = withSlotChosen(step, before, chosen);
    latestRows.current = after;
    setRows(after);
    const moved = movedMessage(step, { before, after, chosen });
    if (moved) {
      ui.toastInfo(moved);
    }
  }

  function forget(path: string) {
    const rest = withoutRow(latestRows.current, path);
    latestRows.current = rest;
    setRows(rest);
  }

  return { rows, batches, progress, failures, drop, track, settle, choose, forget };
}
