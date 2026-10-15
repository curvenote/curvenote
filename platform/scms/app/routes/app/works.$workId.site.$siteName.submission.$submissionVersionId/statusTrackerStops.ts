import type { Workflow } from '@curvenote/scms-core';
import type { SubmissionActivity } from './submissionTimelineSections';
import { isCancelledTransition } from './submissionTimelineSections';

export type StatusTrackerStop = {
  key: string;
  label: string;
  state: 'done' | 'current' | 'upcoming' | 'error';
  date?: string;
};

export type StatusChange = { status: string; date: string };

export function getStatusChanges(
  activities: SubmissionActivity[],
  submissionVersionId: string,
): StatusChange[] {
  return activities.flatMap((activity) =>
    activity.submission_version_id === submissionVersionId &&
    activity.status &&
    !isCancelledTransition(activity)
      ? [{ status: activity.status, date: activity.date_created }]
      : [],
  );
}

function isErrorState(workflow: Workflow, name: string): boolean {
  return workflow.states[name]?.tags.includes('error') ?? false;
}

function getHappyPath(workflow: Workflow): string[] {
  const start = workflow.initialState;
  const previous = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    if (workflow.states[current]?.published) {
      const path: string[] = [];
      for (let name: string | null = current; name !== null; name = previous.get(name) ?? null) {
        path.unshift(name);
      }
      return path;
    }
    for (const transition of workflow.transitions) {
      const target = workflow.states[transition.targetStateName];
      if (transition.sourceStateName !== current || !target) continue;
      if (previous.has(target.name) || target.authorOnly || isErrorState(workflow, target.name)) {
        continue;
      }
      previous.set(target.name, current);
      queue.push(target.name);
    }
  }
  return [start];
}

export function getStatusTrackerStops({
  workflow,
  status,
  submittedAt,
  statusChanges,
}: {
  workflow: Workflow;
  status: string;
  submittedAt: string;
  statusChanges: StatusChange[];
}): StatusTrackerStop[] {
  const enteredAt = (name: string) => {
    const dates = statusChanges
      .filter((change) => change.status === name)
      .map((change) => change.date)
      .sort();
    return dates[dates.length - 1] ?? (name === workflow.initialState ? submittedAt : undefined);
  };
  const stop = (name: string, state: StatusTrackerStop['state']): StatusTrackerStop => ({
    key: name,
    label: workflow.states[name]?.label ?? name,
    state,
    date: state === 'upcoming' ? undefined : enteredAt(name),
  });
  const submitted: StatusTrackerStop = {
    key: 'submitted',
    label: 'Submitted',
    state: 'done',
    date: submittedAt,
  };

  const path = getHappyPath(workflow);
  const index = path.indexOf(status);
  if (index >= 0) {
    const last = path.length - 1;
    return [
      submitted,
      ...path.map((name, i) =>
        stop(name, i < index || index === last ? 'done' : i === index ? 'current' : 'upcoming'),
      ),
    ];
  }

  let fromIndex = -1;
  path.forEach((name, i) => {
    const leadsToStatus = workflow.transitions.some(
      (transition) => transition.sourceStateName === name && transition.targetStateName === status,
    );
    if (leadsToStatus) fromIndex = i;
  });
  return [
    submitted,
    ...path.slice(0, fromIndex + 1).map((name) => stop(name, 'done')),
    stop(status, isErrorState(workflow, status) ? 'error' : 'current'),
  ];
}
