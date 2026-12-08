/* eslint-disable import/no-extraneous-dependencies */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { uuidv7 } from 'uuidv7';
import type { PeerSenderSite, ServerExtension } from '@curvenote/scms-core';
import { SiteRole } from '@curvenote/scms-db';
import { getPrismaClient, loadSendingSite, setAppExtensions } from '@curvenote/scms-server';
import { createTestData, type TestData } from './helpers/mocks';
import { jobContext, transition, workflowOf } from './helpers/peerJobs';

const senderWorkflow = workflowOf('TEST_PEER_SENDING_SITE', 'PENDING', [
  transition('not_sent', ['PENDING', 'NOT_SENT']),
]);

let testData: TestData;
let submissionId: string;

function senderExtension(siteName: string): ServerExtension {
  const site: PeerSenderSite = {
    role: 'sender',
    siteName,
    receiverOrigin: () => 'http://localhost:3031',
    messageActions: {} as PeerSenderSite['messageActions'],
    notSentTransition: 'not_sent',
  };
  return {
    id: 'test-peer-sending-site',
    name: 'Test peer sending site',
    description: 'Declares a sending site in tests',
    registerNavigation: () => [],
    getWorkflows: () => ({ workflows: [senderWorkflow] }),
    getPeerSites: () => [site],
  };
}

beforeAll(async () => {
  testData = await createTestData(SiteRole.ADMIN);
  const prisma = await getPrismaClient();
  await prisma.collection.update({
    where: { id: testData.collectionId },
    data: { workflow: senderWorkflow.name },
  });
  const now = new Date().toISOString();
  submissionId = uuidv7();
  await prisma.submission.create({
    data: {
      id: submissionId,
      date_created: now,
      date_modified: now,
      site: { connect: { id: testData.siteId } },
      work: { connect: { id: testData.workId } },
      submitted_by: { connect: { id: testData.userId } },
      kind: { connect: { id: testData.kindId } },
      collection: { connect: { id: testData.collectionId } },
    },
  });
});

afterAll(async () => {
  setAppExtensions([]);
  const prisma = await getPrismaClient();
  await prisma.submission.deleteMany({ where: { id: submissionId } });
});

describe('loadSendingSite', () => {
  test("a submission on a site that sends to a partner gives that site and its collection's workflow", async () => {
    setAppExtensions([senderExtension(testData.siteName)]);
    const ctx = await jobContext();
    const found = await loadSendingSite(ctx, submissionId);
    expect(found?.site.siteName).toBe(testData.siteName);
    expect(found?.workflow.name).toBe(senderWorkflow.name);
  });

  test('an id no submission has gives null', async () => {
    setAppExtensions([senderExtension(testData.siteName)]);
    const ctx = await jobContext();
    const found = await loadSendingSite(ctx, 'not-a-submission');
    expect(found).toBeNull();
  });

  test('a submission on a site that sends to no partner gives null', async () => {
    setAppExtensions([senderExtension('another-site')]);
    const ctx = await jobContext();
    const found = await loadSendingSite(ctx, submissionId);
    expect(found).toBeNull();
  });
});
