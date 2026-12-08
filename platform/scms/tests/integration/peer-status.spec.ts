/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { uuidv7 } from 'uuidv7';
import type { Workflow } from '@curvenote/scms-core';
import { SiteRole } from '@curvenote/scms-db';
import {
  applyPeerStatus,
  dbCreateUserWithPrimaryLinkedAccount,
  getConfig,
  getPrismaClient,
} from '@curvenote/scms-server';
import { createTestData, type TestData } from './helpers/mocks';

function transition(name: string, sourceStateName: string | null, targetStateName: string) {
  return {
    version: 1,
    name,
    sourceStateName,
    targetStateName,
    labels: {},
    userTriggered: false,
    help: '',
    requiredScopes: [],
    requiresJob: false,
  };
}

const workflow = {
  version: 1,
  name: 'PEER_TEST',
  label: 'Peer test',
  states: {},
  initialState: 'PENDING',
  transitions: [
    transition('request-changes', 'IN_REVIEW', 'CHANGES_REQUESTED'),
    transition('withdraw', null, 'WITHDRAWN'),
    transition('publish', 'IN_REVIEW', 'PUBLISHED'),
  ],
} as Workflow;

async function ensureServiceAccount() {
  const config = await getConfig();
  const id = config.api.submissionsServiceAccount.id;
  const prisma = await getPrismaClient();
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) {
    await dbCreateUserWithPrimaryLinkedAccount({
      id,
      email: `service-${id}@example.com`,
      username: `service-${id}`,
      primaryProvider: 'local',
      displayName: 'Service account',
      profile: { id },
    });
  }
  return id;
}

describe('applyPeerStatus', () => {
  let testData: TestData;
  let versionId: string;

  async function createVersion(status: string) {
    const prisma = await getPrismaClient();
    const now = new Date().toISOString();
    versionId = uuidv7();
    await prisma.submissionVersion.create({
      data: {
        id: versionId,
        date_created: now,
        date_modified: now,
        status,
        submission: { connect: { id: testData.submissionId } },
        work_version: { connect: { id: testData.workVersionId } },
        submitted_by: { connect: { id: testData.userId } },
      },
    });
  }

  async function readVersion() {
    const prisma = await getPrismaClient();
    return prisma.submissionVersion.findUniqueOrThrow({
      where: { id: versionId },
      include: { submission_activity: true, submission: true },
    });
  }

  beforeEach(async () => {
    testData = await createTestData(SiteRole.ADMIN);
  });

  afterEach(async () => {
    const prisma = await getPrismaClient();
    await prisma.activity.deleteMany({ where: { submission_version_id: versionId } });
    await prisma.submissionVersion.deleteMany({ where: { id: versionId } });
  });

  test('a version in another state than the source state is left as it was', async () => {
    await createVersion('PENDING');
    const result = await applyPeerStatus(versionId, {
      workflow,
      transitionName: 'request-changes',
    });
    expect(result).toEqual({ ok: false, reason: 'wrong-state' });
    const version = await readVersion();
    expect(version.status).toBe('PENDING');
    expect(version.submission_activity).toHaveLength(0);
  });

  test('a transition the workflow does not have is unknown', async () => {
    await createVersion('IN_REVIEW');
    const result = await applyPeerStatus(versionId, { workflow, transitionName: 'nope' });
    expect(result).toEqual({ ok: false, reason: 'unknown-transition' });
  });

  test('a transition with no source state applies from any state', async () => {
    await createVersion('PENDING');
    const result = await applyPeerStatus(versionId, { workflow, transitionName: 'withdraw' });
    expect(result).toEqual({ ok: true, state: 'WITHDRAWN' });
    expect((await readVersion()).status).toBe('WITHDRAWN');
  });

  test('the note lands on the activity, written by the service account', async () => {
    const serviceAccountId = await ensureServiceAccount();
    await createVersion('IN_REVIEW');
    const result = await applyPeerStatus(versionId, {
      workflow,
      transitionName: 'request-changes',
      context: { note: 'Add the ethics statement', data: {} },
    });
    expect(result).toEqual({ ok: true, state: 'CHANGES_REQUESTED' });
    const version = await readVersion();
    expect(version.status).toBe('CHANGES_REQUESTED');
    expect(version.submission_activity).toHaveLength(1);
    expect(version.submission_activity[0]).toMatchObject({
      activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
      activity_by_id: serviceAccountId,
      status: 'CHANGES_REQUESTED',
      data: { note: 'Add the ethics statement' },
    });
  });

  test('the clicking user is the actor when one is given', async () => {
    await createVersion('IN_REVIEW');
    await applyPeerStatus(versionId, {
      workflow,
      transitionName: 'request-changes',
      actorId: testData.userId,
    });
    const version = await readVersion();
    expect(version.submission_activity[0].activity_by_id).toBe(testData.userId);
    expect(version.submission_activity[0].data).toBeNull();
  });

  test('a doi in the context data lands on the submission', async () => {
    await ensureServiceAccount();
    await createVersion('IN_REVIEW');
    const doi = `10.1234/${uuidv7()}`;
    await applyPeerStatus(versionId, {
      workflow,
      transitionName: 'publish',
      context: { note: null, data: { doi } },
    });
    expect((await readVersion()).submission.doi).toBe(doi);
  });
});
