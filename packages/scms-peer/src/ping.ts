import { z } from 'zod';
import {
  AUTH_FAILURES,
  authorizeRequest,
  createSignedRequest,
  refusalForCaller,
} from './authorize.js';
import { counterpart, pingPath, type PeerIntegration } from './contract.js';
import { parseWith, type Parsed } from './parsed.js';
import type { PeerContext, PeerRow } from './peers.js';

export const PING_REFUSALS = [...AUTH_FAILURES, 'not-trusted', 'not-configured'] as const;

export type PingRefusal = (typeof PING_REFUSALS)[number];

export type PingAnswer = { ok: true } | { ok: false; reason: PingRefusal };

const pingAnswerSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), reason: z.enum(PING_REFUSALS) }),
]);

export function parsePingAnswer(value: unknown): Parsed<PingAnswer> {
  return parseWith(pingAnswerSchema, value);
}

export type PingOutcome =
  | { ok: true }
  | { ok: false; reason: 'no-signing-key' | 'unreachable' }
  | { ok: false; reason: PingRefusal | 'unexpected-response'; status: number };

export async function pingPeer(context: PeerContext, peer: PeerRow): Promise<PingOutcome> {
  const body = JSON.stringify({ ping: new Date(context.clock.now()).toISOString() });
  const request = await createSignedRequest(peer.origin + pingPath(peer.integration), body, {
    context,
    audience: peer.origin,
  });
  let response: Response;
  try {
    response = await context.transport(request);
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
  const json: unknown = await response.json().catch(() => null);
  const answer = parsePingAnswer(json);
  if (!answer.ok || (answer.value.ok && !response.ok)) {
    return { ok: false, reason: 'unexpected-response', status: response.status };
  }
  if (answer.value.ok) {
    return { ok: true };
  }
  return { ok: false, reason: answer.value.reason, status: response.status };
}

export async function answerPing(
  request: Request,
  context: PeerContext | null,
  integration: PeerIntegration,
): Promise<Response> {
  if (!context) {
    return Response.json({ ok: false, reason: 'not-configured' } satisfies PingAnswer, {
      status: 503,
    });
  }
  const result = await authorizeRequest(request, {
    context,
    integration: counterpart(integration),
  });
  if (!result.ok) {
    const refusal = refusalForCaller(result);
    return Response.json({ ok: false, reason: refusal.reason } satisfies PingAnswer, {
      status: refusal.status,
    });
  }
  return Response.json({ ok: true } satisfies PingAnswer);
}
