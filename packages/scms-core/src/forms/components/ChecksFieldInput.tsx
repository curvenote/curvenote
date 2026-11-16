import { useId, useState } from 'react';
import * as ui from '../../components/ui/index.js';
import type { ChecksEditing } from '../checksEditing.js';
import { CHECKS_FIELD } from '../checksFields.js';
import type { ChecksChoices } from '../schema.js';

type TextFieldProps = {
  label: string;
  name: string;
  defaultValue?: string;
  multiline?: boolean;
};

function TextField({ label, name, defaultValue, multiline }: TextFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <ui.Label htmlFor={id} className="sr-only">
        {label}
      </ui.Label>
      {multiline ? (
        <ui.Textarea
          id={id}
          name={name}
          defaultValue={defaultValue}
          placeholder={label}
          className="bg-background"
        />
      ) : (
        <ui.Input
          id={id}
          name={name}
          defaultValue={defaultValue}
          placeholder={label}
          className="bg-background"
        />
      )}
    </div>
  );
}

type StatementFieldProps = {
  label: string;
  name: string;
  none: { name: string; label?: string };
};

type NoneBoxProps = { name: string; label: string };

function NoneBox({ name, label }: NoneBoxProps) {
  const id = useId();
  return (
    <div className="flex gap-2 items-center">
      <ui.Checkbox id={id} name={name} />
      <ui.Label htmlFor={id} className="font-normal">
        {label}
      </ui.Label>
    </div>
  );
}

function StatementField({ label, name, none }: StatementFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <TextField label={label} name={name} multiline />
      {none.label && <NoneBox name={none.name} label={none.label} />}
    </div>
  );
}

type FundingFieldProps = {
  noFunding?: string;
};

function FundingField({ noFunding }: FundingFieldProps) {
  const [rows, setRows] = useState(1);
  return (
    <div className="flex flex-col gap-2">
      <p className="flex gap-2 items-center text-sm text-muted-foreground">
        <ui.Badge variant="warning">TODO</ui.Badge>
        Funding fields are still to be confirmed
      </p>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="grid gap-2 sm:grid-cols-2">
          <TextField label="Funder" name={CHECKS_FIELD.funder} />
          <TextField label="Award number" name={CHECKS_FIELD.award} />
        </div>
      ))}
      <ui.Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => setRows(rows + 1)}
      >
        Add another funder
      </ui.Button>
      {noFunding && <NoneBox name={CHECKS_FIELD.noFunding} label={noFunding} />}
    </div>
  );
}

type LicenseFieldProps = {
  licenses: NonNullable<ChecksChoices['licenses']>;
};

function LicenseField({ licenses }: LicenseFieldProps) {
  const id = useId();
  return (
    <ui.RadioGroup name={CHECKS_FIELD.license} className="grid gap-2 sm:grid-cols-2">
      {licenses.map((choice) => (
        <div key={choice.id} className="flex gap-2 items-center">
          <ui.RadioGroupItem value={choice.id} id={`${id}-${choice.id}`} />
          <ui.Label htmlFor={`${id}-${choice.id}`} className="font-normal">
            {choice.label}
          </ui.Label>
        </div>
      ))}
    </ui.RadioGroup>
  );
}

type ChecksFieldInputProps = {
  rowId: string;
  editing: ChecksEditing;
};

export function ChecksFieldInput({ rowId, editing }: ChecksFieldInputProps) {
  const choices = editing.choices ?? {};
  switch (rowId) {
    case 'title-exists':
      return <TextField label="Title" name={CHECKS_FIELD.title} />;
    case 'abstract-exists':
      return <TextField label="Abstract" name={CHECKS_FIELD.abstract} multiline />;
    case 'authors-corresponding-phone':
      if (!editing.contactName) {
        return null;
      }
      return (
        <TextField label={`Phone number of ${editing.contactName}`} name={CHECKS_FIELD.phone} />
      );
    case 'funding-exists':
      return <FundingField noFunding={choices.noFunding} />;
    case 'license-exists':
      if (!choices.licenses) {
        return null;
      }
      return <LicenseField licenses={choices.licenses} />;
    case 'competing-interests-exist':
      return (
        <StatementField
          label="Competing interests statement"
          name={CHECKS_FIELD.competingInterests}
          none={{
            name: CHECKS_FIELD.noCompetingInterests,
            label: choices.noCompetingInterests,
          }}
        />
      );
    default:
      return null;
  }
}
