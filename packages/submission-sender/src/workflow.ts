import type { Workflow, WorkflowState, WorkflowTransition } from '@curvenote/scms-peer';

const NAMES = [
  'PENDING',
  'RECEIPT_CONFIRMED',
  'NEW_VERSION_REQUESTED',
  'PUBLISHED',
  'REJECTED',
] as const;

function state(name: string): WorkflowState {
  return {
    name,
    label: name,
    tags: [],
    authorOnly: false,
    inbox: false,
    visible: true,
    published: name === 'PUBLISHED',
  };
}

/** `from: null` runs from any state. */
type Edge = { name: string; from: string | null; to: string };

function transition({ name, from, to }: Edge): WorkflowTransition {
  return {
    version: 1,
    name,
    sourceStateName: from,
    targetStateName: to,
    labels: {},
    userTriggered: false,
    help: '',
    requiredScopes: [],
    requiresJob: false,
  };
}

const EDGES: Edge[] = [
  // Every transition runs from any state on purpose, PUBLISHED included: B has the last word, and
  // A may have missed the message that would have moved it first, such as `received`, when it
  // could not catch up. A new version's receipt brings A back from NEW_VERSION_REQUESTED.
  { name: 'confirm_receipt', from: null, to: 'RECEIPT_CONFIRMED' },
  { name: 'request_new_version', from: null, to: 'NEW_VERSION_REQUESTED' },
  { name: 'publish', from: null, to: 'PUBLISHED' },
  { name: 'reject', from: null, to: 'REJECTED' },
];

export const SENDER_WORKFLOW: Workflow = {
  version: 1,
  name: 'PEER_SENDER',
  label: 'Peer sender',
  states: Object.fromEntries(NAMES.map((name) => [name, state(name)])),
  transitions: EDGES.map(transition),
  initialState: 'PENDING',
};
