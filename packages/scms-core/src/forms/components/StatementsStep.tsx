import type { StatementsStepConfig } from '../schema.js';
import { isStatementAccepted, statementField, type AcceptedStatements } from '../statements.js';
import { StatusIcon } from './StatusIcon.js';
import { Checkbox } from '@curvenote/design/checkbox';
import { Label } from '@curvenote/design/label';

type StatementsStepProps = {
  step: StatementsStepConfig;
  accepted: AcceptedStatements;
  readOnly?: boolean;
};

function acceptance(accepted: boolean): string {
  if (accepted) {
    return 'Accepted';
  }
  return 'Not accepted';
}

type ReadOnlyStatementsProps = Pick<StatementsStepProps, 'step' | 'accepted'>;

function ReadOnlyStatements({ step, accepted }: ReadOnlyStatementsProps) {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {step.statements.map((statement) => {
        const isAccepted = isStatementAccepted(statement, accepted);
        return (
          <li key={statement.id} className="flex gap-3 items-start">
            <StatusIcon passed={isAccepted} label={acceptance(isAccepted)} />
            {statement.text}
          </li>
        );
      })}
    </ul>
  );
}

export function StatementsStep({ step, accepted, readOnly }: StatementsStepProps) {
  if (readOnly) {
    return <ReadOnlyStatements step={step} accepted={accepted} />;
  }

  return (
    <div className="flex flex-col rounded-md border divide-y bg-background">
      {step.statements.map((statement) => (
        <div key={statement.id} className="flex gap-3 items-start p-4">
          <Checkbox
            id={`statement-${statement.id}`}
            name={statementField(statement.id)}
            defaultChecked={isStatementAccepted(statement, accepted)}
          />
          <Label
            htmlFor={`statement-${statement.id}`}
            className="flex-1 text-sm font-normal leading-snug cursor-pointer"
          >
            {statement.text}
          </Label>
        </div>
      ))}
    </div>
  );
}
