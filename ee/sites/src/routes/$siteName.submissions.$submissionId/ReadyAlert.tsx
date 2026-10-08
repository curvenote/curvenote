import { ui } from '@curvenote/scms-core';
import type { DepositIssue } from '../../backend/deposit/types.js';

type WarningListProps = {
  intro: string;
  warnings: DepositIssue[];
};

function WarningList({ intro, warnings }: WarningListProps) {
  if (warnings.length === 0) {
    return null;
  }
  return (
    <>
      <span className="block mt-2 first-of-type:mt-0">{intro}</span>
      <ul className="pl-5 mt-1 mb-0 list-disc [&>li]:my-0">
        {warnings.map((issue, index) => (
          <li key={`${issue.code}-${index}`}>{issue.message}</li>
        ))}
      </ul>
    </>
  );
}

type ReadyAlertProps = {
  warnings: DepositIssue[];
};

/** The design has no slot for warnings, so they ride on the ready callout. */
export function ReadyAlert({ warnings }: ReadyAlertProps) {
  if (warnings.length === 0) {
    return (
      <ui.SimpleAlert
        type="success"
        size="compact"
        message={
          <>
            <strong>Ready to register</strong>
            <br />
            All required information is available.
          </>
        }
      />
    );
  }
  const aboutAnAuthor = (issue: DepositIssue) => issue.path?.startsWith('authors[') ?? false;
  return (
    <ui.SimpleAlert
      type="warning"
      size="compact"
      message={
        <>
          <strong>Ready to register</strong>
          <WarningList
            intro="This DOI can be registered, but some recommended metadata will not be included:"
            warnings={warnings.filter((issue) => !aboutAnAuthor(issue))}
          />
          <WarningList
            intro="Check the author information before registering:"
            warnings={warnings.filter(aboutAnAuthor)}
          />
        </>
      }
    />
  );
}
