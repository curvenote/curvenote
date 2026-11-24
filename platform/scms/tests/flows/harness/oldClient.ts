/**
 * A worker on the old client: scms-tasks as it was before job tokens (commit 5d14f7ed^, the last
 * one before the client read its token through a token source). It sends the message's
 * `handshake` as it came, on every call, and knows nothing newer: no renewal, no token exchange,
 * no allowed-origin check. Reproduced on the wire (the same methods, URLs and bodies), not
 * imported, since that client is no longer in the tree.
 */
import type { PushEnvelope } from './pubsub';

type Payload = {
  taskId?: string;
  workVersion: { id: string; work_id: string; cdn_key: string | null };
  filename?: string;
};

export type OldWorkerResult = { calls: { method: string; path: string; status: number }[] };

function worksBase(jobUrl: string): string {
  const origin = new URL(jobUrl).origin;
  return origin.endsWith('/v1') ? origin : `${origin}/v1`;
}

/** Runs the converter's calls as the old client made them, for the envelope's message. */
export async function runOldConverterWorker(envelope: PushEnvelope): Promise<OldWorkerResult> {
  const { attributes, data } = envelope.message;
  const payload = JSON.parse(Buffer.from(data ?? '', 'base64').toString('utf8')) as Payload;
  const { jobUrl, handshake } = attributes;
  const base = worksBase(jobUrl);
  const calls: OldWorkerResult['calls'] = [];
  const send = async (method: 'PATCH' | 'PUT', url: string, body: unknown) => {
    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(handshake ? { Authorization: `Bearer ${handshake}` } : {}),
      },
      body: JSON.stringify(body),
    });
    calls.push({ method, path: new URL(url).pathname, status: response.status });
    return response;
  };
  const { id, work_id, cdn_key } = payload.workVersion;
  const filename = payload.filename || 'converted.pdf';
  await send('PATCH', jobUrl, { status: 'RUNNING', message: 'Starting converter job...' });
  await send('PATCH', `${base}/works/${work_id}/versions/${id}/files`, {
    files: [
      {
        name: filename,
        size: 22,
        type: 'application/pdf',
        path: `${cdn_key}/export/${filename}`,
        md5: '',
        uploadDate: new Date().toISOString(),
        slot: 'export',
      },
    ],
  });
  await send('PATCH', `${base}/works/${work_id}/versions/${id}/contains`, {
    contains: ['flows-old-client'],
  });
  await send('PATCH', jobUrl, {
    status: 'COMPLETED',
    message: 'PDF conversion completed',
    results: { taskId: payload.taskId },
  });
  return { calls };
}
