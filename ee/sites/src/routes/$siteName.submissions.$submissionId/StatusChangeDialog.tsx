import { useState, type ChangeEvent } from 'react';
import { missingAskedText, ui } from '@curvenote/scms-core';
import type { AskedField } from '@curvenote/scms-core';
import type { StatusChangeConfirmation } from './SubmissionVersionTimeline.utils.js';
import { Input } from '@curvenote/design/input';
import { Label } from '@curvenote/design/label';
import { Textarea } from '@curvenote/design/textarea';

export function TakeOfflineNotice({ doi }: { doi: string }) {
  return (
    <p className="text-sm">
      This submission&apos;s DOI <span className="font-mono">{doi}</span> is registered with
      Crossref. Taking this version offline breaks it: readers who follow the DOI will see &quot;not
      found&quot;, until another version is published. Please contact Curvenote support if you have
      any questions.
    </p>
  );
}

type AskedTextFieldProps = {
  field: AskedField;
  value: string;
  onChange: (value: string) => void;
};

function AskedTextField({ field, value, onChange }: AskedTextFieldProps) {
  const id = `status-text-${field.name}`;
  const props = {
    id,
    name: field.name,
    required: true,
    value,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(event.target.value),
  };
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{field.label}</Label>
      {field.multiline ? <Textarea {...props} /> : <Input {...props} />}
    </div>
  );
}

type StatusTextFieldsProps = {
  asks: AskedField[];
  values: Record<string, string>;
  onValuesChange: (values: Record<string, string>) => void;
};

export function StatusTextFields({ asks, values, onValuesChange }: StatusTextFieldsProps) {
  if (asks.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-4 pt-4">
      {asks.map((field) => (
        <AskedTextField
          key={field.name}
          field={field}
          value={values[field.name] ?? ''}
          onChange={(value) => onValuesChange({ ...values, [field.name]: value })}
        />
      ))}
    </div>
  );
}

type StatusChangeButtonsProps = {
  change: StatusChangeConfirmation;
  values: Record<string, string>;
  onCancel: () => void;
  onConfirm: (values: Record<string, string>) => void;
};

export function StatusChangeButtons({
  change,
  values,
  onCancel,
  onConfirm,
}: StatusChangeButtonsProps) {
  const incomplete = missingAskedText(change.asks, values).length > 0;
  return (
    <>
      <ui.Button variant="outline" onClick={onCancel}>
        Cancel
      </ui.Button>
      <ui.Button
        variant={change.breaksDoi ? 'destructive' : 'default'}
        onClick={() => onConfirm(values)}
        disabled={incomplete}
      >
        {change.action}
      </ui.Button>
    </>
  );
}

export function StatusChangeDialog({
  change,
  open,
  onOpenChange,
  onConfirm,
}: {
  change: StatusChangeConfirmation;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (values: Record<string, string>) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const { title, confirmation, breaksDoi, asks } = change;
  return (
    <ui.SimpleDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <StatusChangeButtons
          change={change}
          values={values}
          onCancel={() => onOpenChange(false)}
          onConfirm={onConfirm}
        />
      }
    >
      {breaksDoi ? (
        <TakeOfflineNotice doi={breaksDoi} />
      ) : (
        <p className="text-sm">{confirmation}</p>
      )}
      <StatusTextFields asks={asks} values={values} onValuesChange={setValues} />
    </ui.SimpleDialog>
  );
}
