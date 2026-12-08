import {
  JWKS_PATH,
  jwksResponse,
  STATUS_PATH,
  SUBMIT_PATH,
  type PeerContext,
  type SubmitFile,
  type Transport,
  type WorkflowPort,
} from '@curvenote/scms-peer';
import { abandonFetch, fetchFiles } from './files.js';
import { json } from './json.js';
import { flush } from './outbox.js';
import { handleStatus } from './status.js';
import type { ReceiverStore } from './store.js';
import { handleSubmit } from './submit.js';
import type { TransitionMessages } from './table.js';
import { runTransition } from './transition.js';

export type FileToSave = { bId: string; file: SubmitFile; index: number };

export type ReceiverUnit = {
  store: Pick<ReceiverStore, 'findByBId' | 'settleFiles' | 'enqueue'>;
  workflow: WorkflowPort;
};

export type ReceiverDeps = {
  context: PeerContext;
  store: ReceiverStore;
  workflow: WorkflowPort;
  messages: TransitionMessages;
  saveFile(saving: FileToSave, response: Response): Promise<boolean>;
  fileTransport?: Transport;
  maxFileBytes?: number;
  transaction?<T>(work: (unit: ReceiverUnit) => Promise<T>): Promise<T>;
};

export type TransitionEvent = { bId: string; transition: string; data?: Record<string, unknown> };

export type TransitionOutcome = { ok: true; state: string } | { ok: false; issues: string[] };

export type Receiver = {
  handle(request: Request): Promise<Response>;
  fetchFiles(bId: string): Promise<void>;
  abandonFetch(bId: string): Promise<boolean>;
  transition(event: TransitionEvent): Promise<TransitionOutcome>;
  flush(): Promise<void>;
};

export function createReceiver(deps: ReceiverDeps): Receiver {
  return {
    async handle(request) {
      const { pathname } = new URL(request.url);
      if (request.method === 'POST' && pathname === SUBMIT_PATH) {
        return handleSubmit(request, deps);
      }
      if (request.method === 'POST' && pathname === STATUS_PATH) {
        return handleStatus(request, deps);
      }
      if (request.method === 'GET' && pathname === JWKS_PATH) {
        return jwksResponse(deps.context.keys.jwks);
      }
      return json({ error: 'not-found' }, 404);
    },
    fetchFiles: (bId) => fetchFiles(deps, bId),
    abandonFetch: (bId) => abandonFetch(deps, bId),
    transition: (event) => runTransition(deps, event),
    flush: () => flush(deps),
  };
}
