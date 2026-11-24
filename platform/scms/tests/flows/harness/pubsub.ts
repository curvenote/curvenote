/**
 * What the SCMS would publish to Pub/Sub, captured: the test-only seam in scms-server
 * (`captureTestPubSubMessage`, read from SCMS_TEST_PUBSUB_CAPTURE_URL under the test config) POSTs
 * each message to this recorder as a Pub/Sub push envelope. A flow then delivers exactly that
 * envelope to the worker, once, twice, late or never.
 *
 * Only the test process sets the variable: the queue consumer, which runs the handlers that
 * publish, runs here. The server never gets it.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';

export type PushEnvelope = {
  message: { attributes: Record<string, string>; data?: string; messageId: string };
  subscription: string;
};

export type Published = {
  topic: string;
  envelope: PushEnvelope;
  attributes: Record<string, string>;
  data: Record<string, any> | undefined;
  jobId: string | undefined;
};

export type PubSubCapture = {
  published: Published[];
  /** The messages published for a job, oldest first. */
  forJob(jobId: string): Published[];
  /** The one message published for a job (fails when there is not exactly one). */
  only(jobId: string): Published;
  close(): Promise<void>;
};

const ENV = 'SCMS_TEST_PUBSUB_CAPTURE_URL';

export async function startPubSubCapture(): Promise<PubSubCapture> {
  const published: Published[] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const body = JSON.parse(raw) as {
        message: { attributes: Record<string, string>; data?: string };
      };
      const messageId = `flows-${published.length + 1}`;
      const data = body.message.data
        ? JSON.parse(Buffer.from(body.message.data, 'base64').toString('utf8'))
        : undefined;
      const attributes = body.message.attributes;
      published.push({
        topic: String(req.headers['x-scms-test-topic'] ?? ''),
        envelope: {
          message: { ...body.message, messageId },
          subscription: 'projects/flows/subscriptions/worker-push',
        },
        attributes,
        data,
        jobId: attributes.job_id ?? data?.taskId ?? data?.job_id,
      });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ messageId }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env[ENV] = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const forJob = (jobId: string) => published.filter((p) => p.jobId === jobId);
  return {
    published,
    forJob,
    only(jobId) {
      const found = forJob(jobId);
      if (found.length !== 1) {
        throw new Error(`Expected one message published for ${jobId}, found ${found.length}`);
      }
      return found[0];
    },
    async close() {
      delete process.env[ENV];
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
