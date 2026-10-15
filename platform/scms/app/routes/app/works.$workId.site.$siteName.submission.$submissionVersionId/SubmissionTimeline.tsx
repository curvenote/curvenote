import { Send } from 'lucide-react';
import {
  CheckServiceRunTimelineItem,
  DateWithPopover,
  Timeline,
  TimelineItemPlain,
  TimelineSection,
  ui,
} from '@curvenote/scms-core';
import type { ClientExtensionCheckService, Workflow } from '@curvenote/scms-core';
import type { CheckServiceRunRow } from '../works.$workId/checkServiceRun.shared';
import type { SubmissionActivity } from './submissionTimelineSections';
import {
  getSubmissionActivityMessage,
  getSubmissionTimelineSections,
} from './submissionTimelineSections';

type TimelineVersion = {
  id: string;
  status: string;
  date_created: string;
  work_version_id: string;
};

export function SubmissionTimeline({
  submissionVersions,
  activities,
  checkRunsByWorkVersionId,
  checkServices,
  workflow,
  siteTitle,
  submissionVersionNumberById,
  workVersionNumberById,
  workBasePath,
}: {
  submissionVersions: TimelineVersion[];
  activities: SubmissionActivity[];
  checkRunsByWorkVersionId: Record<string, CheckServiceRunRow[]>;
  checkServices: ClientExtensionCheckService[];
  workflow: Workflow;
  siteTitle: string;
  submissionVersionNumberById: Record<string, number>;
  workVersionNumberById: Record<string, number>;
  workBasePath: string;
}) {
  const sections = getSubmissionTimelineSections({
    submissionVersions,
    activities,
    checkRunsByWorkVersionId,
  });
  const serviceById = Object.fromEntries(checkServices.map((service) => [service.id, service]));
  return (
    <Timeline title="Submission timeline">
      {sections.map(({ submissionVersion, entries }) => (
        <TimelineSection
          key={submissionVersion.id}
          label={
            <span className="flex gap-2 items-center">
              <ui.Badge variant="mono-dark">
                v{submissionVersionNumberById[submissionVersion.id]}
              </ui.Badge>
              <ui.Badge variant="primary">
                {workflow.states[submissionVersion.status]?.label ?? submissionVersion.status}
              </ui.Badge>
              <span className="text-sm text-muted-foreground">
                from work v{workVersionNumberById[submissionVersion.work_version_id]}
              </span>
            </span>
          }
          empty={entries.length === 0}
        >
          {entries.map((entry) =>
            entry.kind === 'activity' ? (
              <TimelineItemPlain
                key={entry.activity.id}
                icon={<Send className="w-4 h-4" aria-hidden />}
                message={getSubmissionActivityMessage({
                  activity: entry.activity,
                  workflow,
                  siteTitle,
                })}
                date={
                  <DateWithPopover
                    date={entry.activity.date_created}
                    dateCreated={entry.activity.date_created}
                    dateModified={entry.activity.date_modified}
                  />
                }
              />
            ) : (
              <CheckServiceRunTimelineItem
                key={entry.run.id}
                run={entry.run}
                checkService={serviceById[entry.run.kind] ?? null}
                basePath={workBasePath}
                canDispatchChecks={false}
              />
            ),
          )}
        </TimelineSection>
      ))}
    </Timeline>
  );
}
