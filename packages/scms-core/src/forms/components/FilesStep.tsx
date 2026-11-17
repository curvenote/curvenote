import { useState, type ReactNode } from 'react';
import * as ui from '../../components/ui/index.js';
import { labelErrors, type FilesRow } from '../files.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from '../schema.js';
import { FilesTable, type SlotOption } from './FilesTable.js';
import { FilesTiles } from './FilesTiles.js';

function slotOptions(step: FilesStepConfig): SlotOption[] {
  return [
    ...step.slots.map(({ slot, label }) => ({ slot, label })),
    { slot: LEAVE_OUT_SLOT, label: 'Leave out' },
  ];
}

type FilesStepProps = {
  step: FilesStepConfig;
  rows: FilesRow[];
  certified: boolean;
  readOnly?: boolean;
  uploadRow?: ReactNode;
};

export function FilesStep({ step, rows, certified, readOnly, uploadRow }: FilesStepProps) {
  const [current, setCurrent] = useState(rows);
  const [checked, setChecked] = useState(certified);
  const options = slotOptions(step);
  const errors = labelErrors(current);

  if (readOnly) {
    return <FilesTiles options={options} rows={rows} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="-mt-3 text-sm text-muted-foreground">
        Choose what each file is. Labels should match how the text cites each item, for example 2a,
        2b.
      </p>
      <FilesTable
        rows={current}
        options={options}
        errors={errors}
        onChange={(index, changed) =>
          setCurrent(current.map((item, itemIndex) => (itemIndex === index ? changed : item)))
        }
        uploadRow={uploadRow}
      />
      <div className="flex gap-3 items-start p-4 rounded-md border bg-background">
        <ui.Checkbox
          id="files-certified"
          checked={checked}
          onCheckedChange={(value) => setChecked(value === true)}
        />
        {checked && <input type="hidden" name="certified" value="on" />}
        <ui.Label htmlFor="files-certified" className="text-sm font-normal">
          {step.certification}
        </ui.Label>
      </div>
    </div>
  );
}
