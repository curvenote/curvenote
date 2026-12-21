import { useState, type ReactNode } from 'react';
import { labelErrors, type FilesRow } from '../files.js';
import { slotTaker, type DropTarget } from '../filesDrop.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from '../schema.js';
import { FilesDropZone } from './FilesDropZone.js';
import { FilesTable, type SlotOption } from './FilesTable.js';
import { FilesTiles } from './FilesTiles.js';
import { RemoveUpload } from './RemoveUpload.js';
import { SlotUpload } from './SlotUpload.js';
import { useFilesDrop } from './useFilesDrop.js';
import { Checkbox } from '@curvenote/design/checkbox';
import { Label } from '@curvenote/design/label';

function slotOptions(step: FilesStepConfig): SlotOption[] {
  return [
    ...step.slots.map(({ slot, label }) => ({ slot, label })),
    { slot: LEAVE_OUT_SLOT, label: 'Do not send' },
  ];
}

type FilesStepProps = {
  step: FilesStepConfig;
  rows: FilesRow[];
  addedPaths: string[];
  certified: boolean;
  readOnly?: boolean;
  upload?: DropTarget;
  uploadNote?: ReactNode;
};

function uploadSlotOf(upload: DropTarget, path: string): string {
  return upload.uploaded.find((file) => file.path === path)?.slot ?? upload.otherSlot;
}

export function FilesStep({
  step,
  rows,
  addedPaths,
  certified,
  readOnly,
  upload,
  uploadNote,
}: FilesStepProps) {
  const files = useFilesDrop(step, rows, upload);
  const [removing, setRemoving] = useState<FilesRow[]>([]);
  const [removeFailure, setRemoveFailure] = useState<string>();
  const [checked, setChecked] = useState(certified);
  const options = slotOptions(step);
  const added = new Set(addedPaths);
  const hasAdded = rows.some(({ path }) => added.has(path));
  const [hadAdded, setHadAdded] = useState(hasAdded);
  if (hasAdded !== hadAdded) {
    setHadAdded(hasAdded);
    if (hasAdded) {
      setChecked(false);
    }
  }
  const errors = labelErrors(files.rows);
  const onServer = new Set(rows.map(({ path }) => path));
  const uploading = new Map(
    files.rows
      .filter(({ path }) => !onServer.has(path))
      .map(({ path }) => [path, files.progress.get(path) ?? 0]),
  );

  function remove(row: FilesRow) {
    if (removing.some(({ path }) => path === row.path)) {
      return;
    }
    setRemoveFailure(undefined);
    setRemoving((current) => [...current, row]);
  }

  function removed(row: FilesRow, failed: string | undefined) {
    setRemoving((current) => current.filter(({ path }) => path !== row.path));
    if (failed) {
      setRemoveFailure(failed);
      return;
    }
    files.forget(row.path);
  }

  function removeAction(): ((row: FilesRow) => void) | undefined {
    if (!upload || files.batches.length > 0) {
      return undefined;
    }
    return remove;
  }

  if (readOnly) {
    return <FilesTiles options={options} rows={rows} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="-mt-3 text-sm text-muted-foreground">
        Choose what each file is.
        {step.labels !== false &&
          ' Labels should match how the text cites each item, for example 2a, 2b.'}
      </p>
      {uploadNote && <p className="text-sm text-muted-foreground">{uploadNote}</p>}
      {upload && !uploadNote && (
        <div className="flex flex-col gap-1.5">
          <FilesDropZone compact={files.rows.length > 0} onFiles={files.drop} />
          {files.failures.map((failure) => (
            <p key={failure} role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          ))}
        </div>
      )}
      {files.batches.length > 0 && <input type="hidden" name="uploading" value="on" />}
      {files.batches.map((batch) => (
        <SlotUpload
          key={batch.id}
          batch={batch}
          onProgress={files.track}
          onSettled={(failed) => files.settle(batch, failed)}
        />
      ))}
      {removeFailure && (
        <p role="alert" className="text-sm text-destructive">
          {removeFailure}
        </p>
      )}
      {upload &&
        removing.map((row) => (
          <RemoveUpload
            key={row.path}
            path={row.path}
            slot={uploadSlotOf(upload, row.path)}
            onSettled={(failed) => removed(row, failed)}
          />
        ))}
      {files.rows.length > 0 && (
        <FilesTable
          rows={files.rows}
          added={added}
          options={options}
          errors={errors}
          labels={step.labels !== false}
          uploading={uploading}
          canTake={slotTaker(step)}
          onChange={files.choose}
          onRemove={removeAction()}
        />
      )}
      <div className="flex gap-3 items-start p-4 rounded-md border bg-background">
        <Checkbox
          id="files-certified"
          checked={checked}
          onCheckedChange={(value) => setChecked(value === true)}
        />
        {checked && <input type="hidden" name="certified" value="on" />}
        <Label htmlFor="files-certified" className="text-sm font-normal">
          {step.certification}
        </Label>
      </div>
    </div>
  );
}
