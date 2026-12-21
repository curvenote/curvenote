import { useId, useState } from 'react';
import * as ui from '../../components/ui/index.js';
import type { ChecksEditing } from '../checksEditing.js';
import { CHECKS_FIELD } from '../checksFields.js';
import type { ChecksChoices } from '../schema.js';
import { Checkbox } from '@curvenote/design/checkbox';
import { Input } from '@curvenote/design/input';
import { Label } from '@curvenote/design/label';
import { RadioGroup, RadioGroupItem } from '@curvenote/design/radio-group';
import { Textarea } from '@curvenote/design/textarea';

type EditProps = {
  edited: boolean;
  onEdit: () => void;
};

function postedName(name: string, edited: boolean): string | undefined {
  if (edited) {
    return name;
  }
  return undefined;
}

type TextFieldProps = EditProps & {
  label: string;
  name: string;
  defaultValue?: string;
  multiline?: boolean;
};

function TextField({ label, name, defaultValue, multiline, edited, onEdit }: TextFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      {multiline ? (
        <Textarea
          id={id}
          name={postedName(name, edited)}
          defaultValue={defaultValue}
          onChange={onEdit}
          placeholder={label}
          className="bg-background"
        />
      ) : (
        <Input
          id={id}
          name={postedName(name, edited)}
          defaultValue={defaultValue}
          onChange={onEdit}
          placeholder={label}
          className="bg-background"
        />
      )}
    </div>
  );
}

type NoneBoxProps = EditProps & {
  name: string;
  label: string;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
};

function NoneBox({ name, label, checked, onCheckedChange, edited, onEdit }: NoneBoxProps) {
  const id = useId();
  return (
    <div className="flex gap-2 items-center">
      <Checkbox
        id={id}
        name={postedName(name, edited)}
        checked={checked}
        onCheckedChange={(next) => {
          onCheckedChange?.(next === true);
          onEdit();
        }}
      />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}

type StatementFieldProps = EditProps & {
  label: string;
  name: string;
  value?: string;
  none: { name: string; label?: string };
};

function StatementField({ label, name, value, none, edited, onEdit }: StatementFieldProps) {
  const isNone = none.label !== undefined && value === none.label;
  const [noneChecked, setNoneChecked] = useState(isNone);
  let defaultValue = value;
  if (isNone) {
    defaultValue = undefined;
  }
  return (
    <div className="flex flex-col gap-2">
      <TextField
        label={label}
        name={name}
        defaultValue={defaultValue}
        multiline
        edited={edited}
        onEdit={() => {
          setNoneChecked(false);
          onEdit();
        }}
      />
      {none.label && (
        <NoneBox
          name={none.name}
          label={none.label}
          checked={noneChecked}
          onCheckedChange={setNoneChecked}
          edited={edited}
          onEdit={onEdit}
        />
      )}
    </div>
  );
}

type FundingFieldProps = EditProps & {
  noFunding?: string;
};

function FundingField({ noFunding, edited, onEdit }: FundingFieldProps) {
  const [rows, setRows] = useState(1);
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="grid gap-2 sm:grid-cols-2">
          <TextField label="Funder" name={CHECKS_FIELD.funder} edited={edited} onEdit={onEdit} />
          <TextField
            label="Award number"
            name={CHECKS_FIELD.award}
            edited={edited}
            onEdit={onEdit}
          />
        </div>
      ))}
      <ui.Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => {
          setRows(rows + 1);
          onEdit();
        }}
      >
        Add another funder
      </ui.Button>
      {noFunding && (
        <NoneBox name={CHECKS_FIELD.noFunding} label={noFunding} edited={edited} onEdit={onEdit} />
      )}
    </div>
  );
}

type LicenseFieldProps = EditProps & {
  licenses: NonNullable<ChecksChoices['licenses']>;
  value?: string;
};

function LicenseField({ licenses, value, edited, onEdit }: LicenseFieldProps) {
  const id = useId();
  return (
    <RadioGroup
      name={postedName(CHECKS_FIELD.license, edited)}
      defaultValue={licenses.find((choice) => choice.id === value)?.id}
      onValueChange={onEdit}
      className="grid gap-2 sm:grid-cols-2"
    >
      {licenses.map((choice) => (
        <div key={choice.id} className="flex gap-2 items-center">
          <RadioGroupItem value={choice.id} id={`${id}-${choice.id}`} />
          <Label htmlFor={`${id}-${choice.id}`} className="font-normal">
            {choice.label}
          </Label>
        </div>
      ))}
    </RadioGroup>
  );
}

type ChecksFieldInputProps = {
  rowId: string;
  editing: ChecksEditing;
  edited: boolean;
  onEdit?: () => void;
};

function noEdit() {}

export function ChecksFieldInput({
  rowId,
  editing,
  edited,
  onEdit = noEdit,
}: ChecksFieldInputProps) {
  const choices = editing.choices ?? {};
  const values = editing.values;
  switch (rowId) {
    case 'title-exists':
      return (
        <TextField
          label="Title"
          name={CHECKS_FIELD.title}
          defaultValue={values.title}
          edited={edited}
          onEdit={onEdit}
        />
      );
    case 'abstract-exists':
      return (
        <TextField
          label="Abstract"
          name={CHECKS_FIELD.abstract}
          defaultValue={values.abstract}
          multiline
          edited={edited}
          onEdit={onEdit}
        />
      );
    case 'authors-corresponding-phone':
      if (!editing.contactName) {
        return null;
      }
      return (
        <TextField
          label={`Phone number of ${editing.contactName}`}
          name={CHECKS_FIELD.phone}
          defaultValue={values.phone}
          edited={edited}
          onEdit={onEdit}
        />
      );
    case 'funding-exists':
      return <FundingField noFunding={choices.noFunding} edited={edited} onEdit={onEdit} />;
    case 'license-exists':
      if (!choices.licenses) {
        return null;
      }
      return (
        <LicenseField
          licenses={choices.licenses}
          value={values.license}
          edited={edited}
          onEdit={onEdit}
        />
      );
    case 'competing-interests-exist':
      return (
        <StatementField
          label="Competing interests statement"
          name={CHECKS_FIELD.competingInterests}
          value={values.competingInterests}
          none={{
            name: CHECKS_FIELD.noCompetingInterests,
            label: choices.noCompetingInterests,
          }}
          edited={edited}
          onEdit={onEdit}
        />
      );
    default:
      return null;
  }
}
