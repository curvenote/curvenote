/**
 * The test-only Pub/Sub capture seam (the handshake flows suite): under the test config, a message
 * that would be published is POSTed as a push envelope to SCMS_TEST_PUBSUB_CAPTURE_URL when it is
 * set, and nothing happens otherwise.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import {
  TEST_PUBSUB_CAPTURE_URL_ENV,
  captureTestPubSubMessage,
  sendJobPubSubMessage,
} from '../../src/backend/jobs/pubsub.server.js';
import { startConverterService } from '../../src/backend/jobs/processing/startConverterService.js';

type Captured = { topic: string | undefined; body: any };
const captured: Captured[] = [];
let server: http.Server;
let url: string;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      captured.push({ topic: req.headers['x-scms-test-topic'] as string, body: JSON.parse(raw) });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ messageId: `captured-${captured.length}` }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

afterEach(() => {
  delete process.env[TEST_PUBSUB_CAPTURE_URL_ENV];
  captured.length = 0;
});

const pubSub = { projectId: 'p', credentialsJson: '{}', topicName: 'checks' };

describe('test Pub/Sub capture', () => {
  test('without the variable, test mode publishes nothing and returns the fake id', async () => {
    expect(await captureTestPubSubMessage('t', { a: 'b' })).toBe('testPubSubId');
    expect(await sendJobPubSubMessage({ attributes: { a: 'b' }, pubSub })).toBe('testPubSubId');
    expect(captured).toHaveLength(0);
  });

  test('with the variable, the push envelope goes to the capture URL with its topic', async () => {
    process.env[TEST_PUBSUB_CAPTURE_URL_ENV] = url;
    const id = await sendJobPubSubMessage({
      attributes: { handshake: 'h' },
      data: { job_id: 'job-1', x: 1 },
      pubSub,
    });
    expect(id).toBe('captured-1');
    expect(captured[0].topic).toBe('checks');
    expect(captured[0].body.message.attributes).toEqual({ handshake: 'h', job_id: 'job-1' });
    const data = JSON.parse(Buffer.from(captured[0].body.message.data, 'base64').toString());
    expect(data).toEqual({ job_id: 'job-1', x: 1 });
  });

  test('the converter dispatch is captured under the converter topic', async () => {
    process.env[TEST_PUBSUB_CAPTURE_URL_ENV] = url;
    await startConverterService({ jobUrl: 'u', userId: 'x' }, { taskId: 'job-2' });
    expect(captured[0].topic).toBe('converter');
    expect(captured[0].body.message.attributes).toMatchObject({ job_id: 'job-2', jobUrl: 'u' });
  });

  test('a capture that does not answer 2xx throws', async () => {
    process.env[TEST_PUBSUB_CAPTURE_URL_ENV] = `${url}missing`;
    server.removeAllListeners('request');
    server.on('request', (_req, res) => {
      res.writeHead(500);
      res.end();
    });
    await expect(captureTestPubSubMessage('t', {})).rejects.toThrow(/500/);
  });
});
