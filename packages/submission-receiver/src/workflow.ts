import type { Workflow, WorkflowState, WorkflowTransition } from '@curvenote/scms-peer';

export const REVISE_TRANSITION = 'revise';

const NAMES = [
  'RECEIVED',
  'PROCESSED',
  'IN_SCREENING',
  'CHANGES_REQUESTED',
  'ACCEPTED',
  'POSTED',
  'REJECTED',
  'WITHDRAWN',
] as const;

function state(name: string, label: string): WorkflowState {
  return {
    name,
    label,
    tags: [],
    authorOnly: false,
    inbox: false,
    visible: true,
    published: false,
  };
}

type Edge = { name: string; from: string; to: string; userTriggered: boolean };

function transition({ name, from, to, userTriggered }: Edge): WorkflowTransition {
  return {
    version: 1,
    name,
    sourceStateName: from,
    targetStateName: to,
    labels: {},
    userTriggered,
    help: '',
    requiredScopes: [],
    requiresJob: false,
  };
}

const EDGES: Edge[] = [
  { name: 'process', from: 'RECEIVED', to: 'PROCESSED', userTriggered: false },
  { name: 'start_screening', from: 'PROCESSED', to: 'IN_SCREENING', userTriggered: true },
  { name: 'request_changes', from: 'IN_SCREENING', to: 'CHANGES_REQUESTED', userTriggered: true },
  { name: REVISE_TRANSITION, from: 'CHANGES_REQUESTED', to: 'RECEIVED', userTriggered: false },
  { name: 'accept', from: 'IN_SCREENING', to: 'ACCEPTED', userTriggered: true },
  { name: 'post', from: 'ACCEPTED', to: 'POSTED', userTriggered: false },
  { name: 'reject', from: 'IN_SCREENING', to: 'REJECTED', userTriggered: true },
  { name: 'withdraw', from: 'IN_SCREENING', to: 'WITHDRAWN', userTriggered: true },
  {
    name: 'withdraw_after_changes',
    from: 'CHANGES_REQUESTED',
    to: 'WITHDRAWN',
    userTriggered: true,
  },
];

export const RECEIVER_WORKFLOW: Workflow = {
  version: 1,
  name: 'PEER_RECEIVER',
  label: 'Peer receiver',
  states: Object.fromEntries(NAMES.map((name) => [name, state(name, name)])),
  transitions: EDGES.map(transition),
  initialState: 'RECEIVED',
};
