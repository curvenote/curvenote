import {
  createManualClock,
  createSignedRequest,
  jwksResponse,
  RECEIVER_INTEGRATION,
  STATUS_PATH,
  SUBMIT_PATH,
  WEBHOOK_PATH,
  type PeerContext,
  type PeerRow,
  type PeerStatus,
  type StatusMessage,
  type TransitionContext,
  type Workflow,
  type WorkflowPort,
} from '@curvenote/scms-peer';
import {
  createFakeKeyPair,
  createFakeVerifier,
  createMemoryNetwork,
  createMemoryPeerStore,
  createSequentialIds,
} from '@curvenote/scms-peer/memory';
import { createMemorySenderStore } from '../src/memory.js';
import {
  createSender,
  DEFAULT_MESSAGE_ACTIONS,
  SENDER_WORKFLOW,
  type MessageActions,
  type SubmitInput,
} from '../src/index.js';

export const A = 'https://a.example';
export const B = 'https://b.example';
export const B2 = 'https://b2.example';
const STRANGER = 'https://stranger.example';
const WEBHOOK_URL = `${A}${WEBHOOK_PATH}`;

export const POSTED_WITHOUT_TRANSITION: MessageActions = {
  ...DEFAULT_MESSAGE_ACTIONS,
  posted: { kind: 'transition', transition: 'not_in_workflow', note: 'Posted' },
};

export function createWorkflowPort(workflow: Workflow): WorkflowPort {
  const states = new Map<string, string>();
  return {
    start: async (ref) => {
      states.set(ref, workflow.initialState);
      return workflow.initialState;
    },
    state: async (ref) => states.get(ref) ?? null,
    transition: async (ref, name) => {
      const current = states.get(ref);
      const found = workflow.transitions.find((item) => item.name === name);
      if (!found) {
        return { ok: false, reason: 'unknown-transition' };
      }
      if (found.sourceStateName !== null && found.sourceStateName !== current) {
        return { ok: false, reason: 'wrong-state' };
      }
      states.set(ref, found.targetStateName);
      return { ok: true, state: found.targetStateName };
    },
  };
}

export function submitInput(over: Partial<SubmitInput> = {}): SubmitInput {
  return {
    aRef: 'sub_1',
    version: 1,
    versionId: 'ver_1',
    metadata: { work: { title: 'A paper' } },
    files: [{ name: 'paper.pdf', label: 'Manuscript', slot: 'manuscript', url: `${A}/files/1` }],
    ...over,
  };
}

export function message(over: Partial<StatusMessage> = {}): StatusMessage {
  return {
    id: 'msg_1',
    type: 'received',
    seq: 1,
    sentAt: '2026-11-10T00:00:00.000Z',
    aRef: 'sub_1',
    bId: 'b_1',
    version: 1,
    data: {},
    ...over,
  };
}

type HarnessOptions = {
  actions?: MessageActions;
  peerStatus?: PeerStatus;
  throwOnSend?: boolean;
  transitionThrows?: boolean;
  transitionStale?: boolean;
};

export type WorkflowCall = { ref: string; name: string; context?: TransitionContext };

type Submission = { key: string | null; body: string; path: string };

type ScriptedReceiver = {
  submitStatus: number;
  submitError: string | null;
  submissions: Submission[];
  history: StatusMessage[] | null;
  statusQueries: unknown[];
};

type Signer = 'other' | 'stranger';

export function createHarness(options: HarnessOptions = {}) {
  const clock = createManualClock(1_700_000_000_000);
  const network = createMemoryNetwork({ mode: 'auto' });
  const rows: PeerRow[] = [
    { integration: RECEIVER_INTEGRATION, origin: B, status: options.peerStatus ?? 'ACTIVE' },
    { integration: RECEIVER_INTEGRATION, origin: B2, status: 'ACTIVE' },
  ];
  const peers = createMemoryPeerStore(rows);

  function contextFor(origin: string): PeerContext {
    const nextId = createSequentialIds();
    const transport = network.transportFor(origin);
    return {
      origin,
      keys: createFakeKeyPair(origin),
      verifier: createFakeVerifier(transport),
      peers,
      clock,
      transport,
      newId: (prefix) => (prefix === 'jti' ? `${new URL(origin).hostname}_` : '') + nextId(prefix),
    };
  }

  const context = contextFor(A);
  const receiver = contextFor(B);
  const otherReceiver = contextFor(B2);
  const signers = { other: otherReceiver, stranger: contextFor(STRANGER) };
  const scripted: ScriptedReceiver = {
    submitStatus: 202,
    submitError: null,
    submissions: [],
    history: null,
    statusQueries: [],
  };
  const throwing = async (): Promise<Response> => {
    throw new Error('timeout');
  };
  const store = createMemorySenderStore();
  const workflow = createWorkflowPort(SENDER_WORKFLOW);
  let starts = 0;
  const workflowCalls: WorkflowCall[] = [];
  const sender = createSender({
    context: options.throwOnSend ? { ...context, transport: throwing } : context,
    receiverOrigin: B,
    store,
    workflow: {
      ...workflow,
      transition: async (ref, name, transitionContext) => {
        workflowCalls.push({ ref, name, context: transitionContext });
        if (options.transitionThrows) {
          throw new Error('engine down');
        }
        if (options.transitionStale) {
          return { ok: false, reason: 'stale' };
        }
        return workflow.transition(ref, name, transitionContext);
      },
      start: async (ref) => {
        starts += 1;
        return workflow.start(ref);
      },
    },
    actions: options.actions ?? DEFAULT_MESSAGE_ACTIONS,
  });

  network.register(A, sender.handle);
  network.register(B, async (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === SUBMIT_PATH) {
      const body = await request.text();
      scripted.submissions.push({
        key: request.headers.get('idempotency-key'),
        body,
        path: pathname,
      });
      if (scripted.submitError) {
        return Response.json({ error: scripted.submitError }, { status: scripted.submitStatus });
      }
      return Response.json({ bId: 'b_1', status: 'received' }, { status: scripted.submitStatus });
    }
    if (pathname === STATUS_PATH) {
      const query: unknown = await request.json();
      scripted.statusQueries.push(query);
      if (!scripted.history) {
        return Response.json({ error: 'unknown-submission' }, { status: 404 });
      }
      return Response.json({ messages: scripted.history });
    }
    return jwksResponse(receiver.keys.jwks);
  });
  network.register(B2, async () => jwksResponse(otherReceiver.keys.jwks));

  async function signed(body: string, from = receiver): Promise<Request> {
    return createSignedRequest(WEBHOOK_URL, body, { context: from, audience: A });
  }

  async function deliver(value: StatusMessage, from?: Signer): Promise<Response> {
    const signer = from ? signers[from] : receiver;
    const request = await signed(JSON.stringify(value), signer);
    return sender.handle(request);
  }

  async function deliverBody(body: string): Promise<Response> {
    const request = await signed(body);
    return sender.handle(request);
  }

  return {
    sender,
    store,
    workflow,
    peers,
    clock,
    b: scripted,
    workflowCalls,
    starts: () => starts,
    deliver,
    deliverBody,
  };
}
