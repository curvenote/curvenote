/**
 * The converter worker: the real task-converter service (`createService` from
 * packages/task-converter: express, `withPubSubHandler` and `SCMSClient` from scms-tasks), listening
 * on a local port and given Pub/Sub push envelopes over HTTP, as Cloud Run is.
 *
 * Stubbed, and nothing else:
 * - the conversion itself: the service's handler for the conversion type is replaced by one that
 *   writes a small PDF instead of running pandoc, LibreOffice or Typst;
 * - storage: the test config's buckets are placeholders, so the PDF's bytes are not sent. The stub
 *   still makes the storage calls the SCMS authorizes (POST /v1/uploads/stage and /commit, with no
 *   objects), then records the PDF on the version (`addFilesToWorkVersion`) and its contents
 *   (`mergeContainsIntoWorkAndVersion`) as the real handler does after an upload;
 * - the GCP metadata server (tests/flows/harness/network.ts).
 *
 * The worker is configured with the test server as its one SCMS origin (SCMS_ALLOWED_ORIGINS),
 * which a worker needs before the SCMS dispatches it for exchange.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import { commitUploads, stageUploadRequest } from '../../../../../packages/scms-tasks/src/index.js';
import { createService } from '../../../../../packages/task-converter/src/service.js';
import { HANDLERS } from '../../../../../packages/task-converter/src/handlers/index.js';
import type { ConversionHandlerContext } from '../../../../../packages/task-converter/src/handlers/types.js';
import { BASE_URL } from './server.mjs';
import { installNetwork } from './network';
import type { PushEnvelope } from './pubsub';

export const STUB_CONTAINS = 'flows-converted-pdf';

/** What the stub does on the next delivery, set by a flow. */
export type ConversionBehaviour = {
  /**
   * Called after the PDF is written and before anything is uploaded. Return 'crash' to stop there
   * as a worker that dies does: no further call to the SCMS, and the delivery never answers.
   */
  midway?: (ctx: ConversionHandlerContext) => Promise<void | 'crash'>;
};

export type DeliveryResult = { status: number; body: any };

export type ConverterWorker = {
  url: string;
  behaviour: ConversionBehaviour;
  /** Pushes an envelope to the worker and waits for its answer (200 acks; 4xx/5xx redeliver). */
  deliver(envelope: PushEnvelope): Promise<DeliveryResult>;
  /** Pushes an envelope without waiting (a delivery to a worker that will crash). */
  deliverAndForget(envelope: PushEnvelope): void;
  stop(): Promise<void>;
};

function exportName(payload: ConversionHandlerContext['payload']): string {
  return payload.filename?.trim() || 'converted.pdf';
}

/** Auth headers from the client's current token (renewed by the client's own calls before). */
function authHeaders(client: ConversionHandlerContext['client']) {
  return async () => ({ Authorization: `Bearer ${client.currentToken()}` });
}

async function stubConversion(
  ctx: ConversionHandlerContext,
  behaviour: ConversionBehaviour,
): Promise<string> {
  const { client, payload, tmpFolder, res } = ctx;
  const workVersion = payload.workVersion;
  const filename = exportName(payload);
  await client.jobs.running(res, 'Converting (flows stub)');
  const pdfPath = path.join(tmpFolder, filename);
  await fs.writeFile(pdfPath, '%PDF-1.4\n% flows stub\n');
  if ((await behaviour.midway?.(ctx)) === 'crash') {
    // A dead worker: nothing more reaches the SCMS, and Pub/Sub never gets an answer
    await new Promise(() => {});
  }
  await client.jobs.running(res, 'Uploading PDF and updating work version (flows stub)');
  const cdn = workVersion.cdn ?? '';
  const cdnKey = workVersion.cdn_key ?? '';
  const storagePath = `export/${filename}`;
  await stageUploadRequest(client.baseUrl, authHeaders(client), { files: [] });
  await commitUploads(client.baseUrl, authHeaders(client), { cdn, cdnKey, files: [] });
  const stats = await fs.stat(pdfPath);
  await client.works.addFilesToWorkVersion(workVersion.work_id, workVersion.id, [
    {
      name: filename,
      size: stats.size,
      type: 'application/pdf',
      path: `${cdnKey}/${storagePath}`,
      md5: '',
      uploadDate: new Date().toISOString(),
      slot: 'export',
    },
  ]);
  await client.works.mergeContainsIntoWorkAndVersion(workVersion.work_id, workVersion.id, [
    STUB_CONTAINS,
  ]);
  return `${cdnKey}/${storagePath}`;
}

export async function startConverterWorker(): Promise<ConverterWorker> {
  installNetwork();
  process.env.SCMS_ALLOWED_ORIGINS = BASE_URL;
  const behaviour: ConversionBehaviour = {};
  const saved = { ...HANDLERS };
  for (const type of Object.keys(HANDLERS) as (keyof typeof HANDLERS)[]) {
    HANDLERS[type] = (ctx) => stubConversion(ctx, behaviour);
  }
  const app = createService();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const post = (envelope: PushEnvelope) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(envelope),
    });
  return {
    url,
    behaviour,
    async deliver(envelope) {
      const response = await post(envelope);
      const text = await response.text();
      let body: any = text;
      try {
        body = text ? JSON.parse(text) : undefined;
      } catch {
        // not JSON
      }
      return { status: response.status, body };
    },
    deliverAndForget(envelope) {
      post(envelope).catch(() => {});
    },
    async stop() {
      Object.assign(HANDLERS, saved);
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
