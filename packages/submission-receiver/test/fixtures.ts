import {
  authorizeRequest,
  createManualClock,
  createSignedRequest,
  jwksResponse,
  RECEIVER_INTEGRATION,
  SENDER_INTEGRATION,
  STATUS_PATH,
  SUBMIT_PATH,
  WEBHOOK_PATH,
  type PeerContext,
  type PeerStatus,
  type PeerRow,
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
import { createMemoryReceiverStore } from '../src/memory.js';
import {
  createReceiver,
  type ReceiverDeps,
  type ReceiverStore,
  type TransitionMessages,
  DEFAULT_TRANSITION_MESSAGES,
  RECEIVER_WORKFLOW,
} from '../src/index.js';

export const A = 'https://a.example';
export const B = 'https://b.example';
export const C = 'https://c.example';
const STRANGER = 'https://stranger.example';
export const SUBMIT_URL = `${B}${SUBMIT_PATH}`;
export const STATUS_URL = `${B}${STATUS_PATH}`;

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

export function submitBody(over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    aRef: 'sub_1',
    version: 1,
    metadata: { work: { title: 'A paper' } },
    files: [{ name: 'paper.pdf', label: 'Manuscript', slot: 'manuscript', url: `${A}/files/1` }],
    ...over,
  });
}

type HarnessOptions = {
  workflow?: Workflow;
  messages?: TransitionMessages;
  peerStatus?: PeerStatus;
  wrapStore?: (store: ReceiverStore) => ReceiverStore;
  saveFile?: ReceiverDeps['saveFile'];
  fileTransport?: ReceiverDeps['fileTransport'];
  maxFileBytes?: ReceiverDeps['maxFileBytes'];
  transaction?: ReceiverDeps['transaction'];
};

export type WorkflowCall = { ref: string; name: string; context?: TransitionContext };

type Webhook = { issuer: string; message: StatusMessage };

type ScriptedSender = {
  webhookStatus: number;
  fileStatus: Record<string, number>;
  fileGate: Promise<void> | null;
  webhooks: Webhook[];
};

export function holdReads(
  store: ReceiverStore,
  { readers, skip = 0 }: { readers: number; skip?: number },
): ReceiverStore {
  let arrived = 0;
  let release: () => void = () => {};
  const everyoneRead = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    ...store,
    findByARef: async (peerOrigin, aRef) => {
      const found = await store.findByARef(peerOrigin, aRef);
      if (skip > arrived) {
        arrived += 1;
        return found;
      }
      arrived += 1;
      if (arrived >= skip + readers) {
        release();
      }
      await everyoneRead;
      return found;
    },
  };
}

type Signer = 'other' | 'stranger';

export function createHarness(options: HarnessOptions = {}) {
  const workflowDefinition = options.workflow ?? RECEIVER_WORKFLOW;
  const clock = createManualClock(1_700_000_000_000);
  const network = createMemoryNetwork({ mode: 'auto' });
  const rows: PeerRow[] = [
    { integration: SENDER_INTEGRATION, origin: A, status: options.peerStatus ?? 'ACTIVE' },
    { integration: SENDER_INTEGRATION, origin: C, status: 'ACTIVE' },
    { integration: RECEIVER_INTEGRATION, origin: B, status: 'ACTIVE' },
  ];
  const peers = createMemoryPeerStore(rows);

  function contextFor(origin: string): PeerContext {
    const nextId = createSequentialIds();
    return {
      origin,
      keys: createFakeKeyPair(origin),
      verifier: createFakeVerifier(network.transportFor(origin)),
      peers,
      clock,
      transport: network.transportFor(origin),
      newId: (prefix) => (prefix === 'jti' ? `${new URL(origin).hostname}_` : '') + nextId(prefix),
    };
  }

  const sender = contextFor(A);
  const otherSender = contextFor(C);
  const signers = { other: otherSender, stranger: contextFor(STRANGER) };
  const context = contextFor(B);
  const scripted: ScriptedSender = {
    webhookStatus: 200,
    fileStatus: {},
    fileGate: null,
    webhooks: [],
  };

  async function handleWebhook(request: Request): Promise<Response> {
    const auth = await authorizeRequest(request, {
      context: sender,
      integration: RECEIVER_INTEGRATION,
    });
    if (!auth.ok) {
      return new Response(null, { status: auth.status });
    }
    scripted.webhooks.push({ issuer: auth.peer.origin, message: JSON.parse(auth.body) });
    return new Response(null, { status: scripted.webhookStatus });
  }

  network.register(A, async (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === WEBHOOK_PATH) {
      return handleWebhook(request);
    }
    if (pathname.startsWith('/files/')) {
      await scripted.fileGate;
      return new Response('file', { status: scripted.fileStatus[pathname] ?? 200 });
    }
    return jwksResponse(sender.keys.jwks);
  });
  network.register(C, async () => jwksResponse(otherSender.keys.jwks));
  const memoryStore = createMemoryReceiverStore();
  const store = options.wrapStore ? options.wrapStore(memoryStore) : memoryStore;
  const memoryWorkflow = createWorkflowPort(workflowDefinition);
  const workflowCalls: WorkflowCall[] = [];
  const workflow: WorkflowPort = {
    ...memoryWorkflow,
    transition: async (ref, name, transitionContext) => {
      workflowCalls.push({ ref, name, context: transitionContext });
      return memoryWorkflow.transition(ref, name, transitionContext);
    },
  };
  const receiver = createReceiver({
    context,
    store,
    workflow,
    saveFile: options.saveFile ?? (async () => true),
    fileTransport: options.fileTransport,
    maxFileBytes: options.maxFileBytes,
    messages: options.messages ?? DEFAULT_TRANSITION_MESSAGES,
    transaction: options.transaction,
  });
  network.register(B, receiver.handle);

  async function sign(body: string, headers: Record<string, string>): Promise<Request> {
    return createSignedRequest(SUBMIT_URL, body, { context: sender, audience: B, headers });
  }

  async function submitAs(
    body: string,
    { key, from }: { key: string; from?: Signer },
  ): Promise<Response> {
    const signer = from ? signers[from] : sender;
    const headers = { 'idempotency-key': key };
    const request = await createSignedRequest(SUBMIT_URL, body, {
      context: signer,
      audience: B,
      headers,
    });
    return receiver.handle(request);
  }

  async function statusAs(body: string, from?: Signer): Promise<Response> {
    const signer = from ? signers[from] : sender;
    const request = await createSignedRequest(STATUS_URL, body, { context: signer, audience: B });
    return receiver.handle(request);
  }

  async function submit(body = submitBody(), key = 'k1'): Promise<string> {
    const response = await submitAs(body, { key });
    const parsed: { bId: string } = await response.json();
    return parsed.bId;
  }

  return {
    receiver,
    store,
    workflow,
    workflowCalls,
    peers,
    network,
    clock,
    a: scripted,
    sign,
    submitAs,
    statusAs,
    submit,
  };
}

type Harness = ReturnType<typeof createHarness>;

export function recordingTransaction(
  harness: () => Harness,
  calls: string[],
): NonNullable<ReceiverDeps['transaction']> {
  return async (work) => {
    const h = harness();
    calls.push('begin');
    const result = await work({
      store: {
        ...h.store,
        enqueue: async (message, entry) => {
          calls.push(`enqueue ${message.type}`);
          return h.store.enqueue(message, entry);
        },
      },
      workflow: {
        ...h.workflow,
        transition: async (ref, name, context) => {
          calls.push(`transition ${name}`);
          return h.workflow.transition(ref, name, context);
        },
      },
    });
    calls.push(`commit with ${h.a.webhooks.length} sent`);
    return result;
  };
}
