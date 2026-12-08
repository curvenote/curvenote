import { JWKS_PATH, jwksResponse, WEBHOOK_PATH } from '@curvenote/scms-peer';
import type { MessageActions, PeerContext, SubmitFile, WorkflowPort } from '@curvenote/scms-peer';
import { sync } from './catch-up.js';
import { json } from './json.js';
import { submit } from './submit.js';
import type { SenderStore } from './store.js';
import { handleWebhook } from './webhook.js';

export type SubmitInput = {
  aRef: string;
  version: number;
  versionId: string;
  metadata: Record<string, unknown>;
  files: SubmitFile[];
};

export type SubmitOutcome =
  { ok: true; bId: string } | { ok: false; status: number | null; reason: string | null };

export type SenderDeps = {
  context: PeerContext;
  receiverOrigin: string;
  store: SenderStore;
  workflow: WorkflowPort;
  actions: MessageActions;
};

export type Sender = {
  submit(input: SubmitInput): Promise<SubmitOutcome>;
  sync(aRef: string): Promise<void>;
  handle(request: Request): Promise<Response>;
};

export function createSender(deps: SenderDeps): Sender {
  return {
    submit: (input) => submit(deps, input),
    sync: (aRef) => sync(deps, aRef),
    async handle(request) {
      const { pathname } = new URL(request.url);
      if (request.method === 'POST' && pathname === WEBHOOK_PATH) {
        return handleWebhook(request, deps);
      }
      if (request.method === 'GET' && pathname === JWKS_PATH) {
        return jwksResponse(deps.context.keys.jwks);
      }
      return json({ error: 'not-found' }, 404);
    },
  };
}
