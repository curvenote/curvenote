import { useState } from 'react';
import * as ui from '../../components/ui/index.js';
import { labelErrors, type FilesRow } from '../files.js';
import { LEAVE_OUT_SLOT, type FilesStepConfig } from '../schema.js';

type SlotOption = { slot: string; label: string };

function slotOptions(step: FilesStepConfig): SlotOption[] {
  return [
    ...step.slots.map(({ slot, label }) => ({ slot, label })),
    { slot: LEAVE_OUT_SLOT, label: 'Leave out' },
  ];
}

type ReadOnlyFilesProps = { options: SlotOption[]; rows: FilesRow[] };

function ReadOnlyFiles({ options, rows }: ReadOnlyFilesProps) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {options.flatMap(({ slot, label }) =>
        rows
          .filter((row) => row.slot === slot)
          .map((row) => (
            <li key={row.path}>
              {label} · {row.name}
              {slot !== LEAVE_OUT_SLOT && (
                <span className="text-muted-foreground"> — {row.label}</span>
              )}
            </li>
          )),
      )}
    </ul>
  );
}

type FilesRowFieldsProps = {
  row: FilesRow;
  options: SlotOption[];
  error: string | undefined;
  onChange: (row: FilesRow) => void;
};

function FilesRowFields({ row, options, error, onChange }: FilesRowFieldsProps) {
  const leftOut = row.slot === LEAVE_OUT_SLOT;
  return (
    <li className="flex flex-col gap-2">
      <input type="hidden" name="path" value={row.path} />
      <input type="hidden" name="slot" value={row.slot ?? ''} />
      <p className="text-sm font-medium break-all">{row.name}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <ui.Select value={row.slot ?? ''} onValueChange={(slot) => onChange({ ...row, slot })}>
          <ui.SelectTrigger aria-label={`Slot for ${row.name}`} className="sm:w-56 shrink-0">
            <ui.SelectValue placeholder="Choose a slot" />
          </ui.SelectTrigger>
          <ui.SelectContent>
            {options.map(({ slot, label }) => (
              <ui.SelectItem key={slot} value={slot}>
                {label}
              </ui.SelectItem>
            ))}
          </ui.SelectContent>
        </ui.Select>
        {leftOut ? (
          <input type="hidden" name="label" value="" />
        ) : (
          <div className="flex flex-col flex-1 min-w-0 gap-1">
            <ui.Input
              name="label"
              aria-label={`Label for ${row.name}`}
              value={row.label}
              onChange={(event) => onChange({ ...row, label: event.target.value })}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
        )}
      </div>
    </li>
  );
}

type FilesStepProps = {
  step: FilesStepConfig;
  rows: FilesRow[];
  certified: boolean;
  readOnly?: boolean;
};

export function FilesStep({ step, rows, certified, readOnly }: FilesStepProps) {
  const [current, setCurrent] = useState(rows);
  const [checked, setChecked] = useState(certified);
  const options = slotOptions(step);
  const errors = labelErrors(current);

  if (readOnly) {
    return <ReadOnlyFiles options={options} rows={rows} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <ul className="flex flex-col gap-4">
        {current.map((row, index) => (
          <FilesRowFields
            key={row.path}
            row={row}
            options={options}
            error={errors.get(row.path)}
            onChange={(changed) =>
              setCurrent(current.map((item, itemIndex) => (itemIndex === index ? changed : item)))
            }
          />
        ))}
      </ul>
      <div className="flex items-start gap-2">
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
