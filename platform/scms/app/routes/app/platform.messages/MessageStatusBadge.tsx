import { ui } from '@curvenote/scms-core';
import {
  CircleAlert,
  CircleCheck,
  CircleMinus,
  CircleX,
  Clock,
  Send,
  TriangleAlert,
  Undo2,
} from 'lucide-react';

const STATUS_LOOKS: Record<string, ui.BadgeLook> = {
  PENDING: { variant: 'yellow', icon: Clock },
  ACCEPTED: { variant: 'teal', icon: Send },
  SUCCESS: { variant: 'green', icon: CircleCheck },
  PARTIAL: { variant: 'orange', icon: CircleAlert },
  ERROR: { variant: 'red', icon: CircleX },
  BOUNCED: { variant: 'pink', icon: Undo2 },
  IGNORED: { variant: 'grey', icon: CircleMinus },
};

const UNKNOWN_STATUS_LOOK: ui.BadgeLook = { variant: 'outline', icon: CircleMinus };

/**
 * A message's status is how far we got handling the message, not what the message says.
 * An inbound email that reports an error is SUCCESS once we have applied it.
 */
const INBOUND_EMAIL_STATUS_HELP: Record<string, string> = {
  PENDING: 'The email was received and has not been processed yet.',
  SUCCESS:
    'We processed this email: everything it reports on was applied. This is the status of our processing, not of the email’s contents. An email that reports an error is SUCCESS once that error has been recorded.',
  PARTIAL:
    'We processed this email, but only some of what it reports on was applied. The processing results list the errors.',
  ERROR:
    'Processing this email failed and nothing it reports on was applied. The processing results list the errors.',
  IGNORED:
    'No handler acted on this email, or it matched nothing in the Workspace. The processing results give the reason.',
};

const OUTBOUND_EMAIL_STATUS_HELP: Record<string, string> = {
  PENDING: 'The email has been created and not sent yet.',
  ACCEPTED: 'The email provider accepted the email for delivery.',
  SUCCESS: 'The email was handed to the email provider for delivery.',
  ERROR: 'Sending this email failed. The processing results list the errors.',
  BOUNCED: 'The email was sent but bounced.',
};

function statusHelp(type: string, status: string): string | undefined {
  if (type === 'inbound_email') return INBOUND_EMAIL_STATUS_HELP[status];
  if (type === 'outbound_email') return OUTBOUND_EMAIL_STATUS_HELP[status];
  return undefined;
}

const REPORTED_SEVERITY = ['success', 'warning', 'error'] as const;
type ReportedStatus = (typeof REPORTED_SEVERITY)[number];

/**
 * What a PMC bulk submission email reports, as opposed to how we processed it: the worst
 * package status in `results.parsedResult.packages` (error > warning > success).
 */
export function pmcReportedStatus(module: string, results: unknown): ReportedStatus | undefined {
  if (module !== 'PMC') return undefined;
  const packages = (results as any)?.parsedResult?.packages;
  if (!Array.isArray(packages)) return undefined;
  let worst = -1;
  for (const pkg of packages) {
    worst = Math.max(worst, REPORTED_SEVERITY.indexOf(pkg?.status));
  }
  return worst >= 0 ? REPORTED_SEVERITY[worst] : undefined;
}

const REPORTED_LOOKS: Record<ReportedStatus, ui.BadgeLook> = {
  success: { variant: 'green', icon: CircleCheck },
  warning: { variant: 'orange', icon: TriangleAlert },
  error: { variant: 'red', icon: CircleX },
};

const PMC_REPORTED_HELP: Record<ReportedStatus, string> = {
  success: 'NIHMS accepted every package this email reports on.',
  warning:
    'NIHMS accepted the packages this email reports on, with warnings. See the message body.',
  error: 'NIHMS reported an error for at least one package in this email. See the message body.',
};

/** What NIHMS reported in a PMC bulk submission email, e.g. "PMC: ERROR". Nothing for other messages. */
export function PmcReportedStatusBadge({ module, results }: { module: string; results: unknown }) {
  const reported = pmcReportedStatus(module, results);
  if (!reported) return null;
  return (
    <ui.SimpleTooltip title={PMC_REPORTED_HELP[reported]} className="max-w-xs">
      <ui.StatusBadge look={REPORTED_LOOKS[reported]}>PMC: {reported.toUpperCase()}</ui.StatusBadge>
    </ui.SimpleTooltip>
  );
}

/** The message's processing status, labelled "email: …" for emails, with a tooltip saying what it means. */
export function MessageStatusBadge({
  type,
  status,
}: {
  type: string;
  status: string | null | undefined;
}) {
  const value = (status ?? '').toUpperCase();
  const isEmail = type === 'inbound_email' || type === 'outbound_email';
  const badge = (
    <ui.StatusBadge look={STATUS_LOOKS[value] ?? UNKNOWN_STATUS_LOOK}>
      {isEmail ? `email: ${status}` : status}
    </ui.StatusBadge>
  );
  const help = statusHelp(type, value);
  if (!help) return badge;
  return (
    <ui.SimpleTooltip title={help} className="max-w-xs">
      {badge}
    </ui.SimpleTooltip>
  );
}
