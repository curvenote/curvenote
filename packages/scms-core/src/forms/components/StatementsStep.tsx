import * as ui from '../../components/ui/index.js';
import type { StatementsStepConfig } from '../schema.js';
import { isStatementAccepted, statementField, type AcceptedStatements } from '../statements.js';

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
      {step.statements.map((statement) => (
        <li key={statement.id}>
          {statement.text}
          <span className="text-muted-foreground">
            {' '}
            — {acceptance(isStatementAccepted(statement, accepted))}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function StatementsStep({ step, accepted, readOnly }: StatementsStepProps) {
  if (readOnly) {
    return <ReadOnlyStatements step={step} accepted={accepted} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {step.statements.map((statement) => (
        <div key={statement.id} className="flex items-start gap-2">
          <ui.Checkbox
            id={`statement-${statement.id}`}
            name={statementField(statement.id)}
            defaultChecked={isStatementAccepted(statement, accepted)}
          />
          <ui.Label htmlFor={`statement-${statement.id}`} className="text-sm font-normal">
            {statement.text}
          </ui.Label>
        </div>
      ))}
    </div>
  );
}
