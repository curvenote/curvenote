import { describe, test, beforeAll, expect } from 'vitest';
import {
  expectStatus,
  expectSubmissionVersion,
  expectSuccess,
  findSubmissionVersion,
  getToken,
  users,
} from './helpers';
import { createPreviewToken } from '@curvenote/scms-server';

describe('previews.get', () => {
  let token: string | undefined;
  let previewSignature: string | undefined;
  let versionId = '';

  beforeAll(async () => {
    token = await getToken(users.support);
    // The test seed generates submission ids, so look one up.
    const version = await findSubmissionVersion('science');
    versionId = version.id;
    previewSignature = createPreviewToken(version.submission_id, 'http://localhost:3031', 'qwerty');
  });
  test.each(['previews/submissionVersionId'])(
    'GET /v1/%s - bad auth header - 401',
    async (endpoint: string) => {
      await expectStatus(401, endpoint, {
        method: 'GET',
        headers: {
          Authorization: `Bearer qwerty123456`,
        },
      });
    },
  );
  test.each(['previews/submissionVersionId'])(
    'GET /v1/%s - bad signature - 401',
    async (endpoint: string) => {
      await expectStatus(401, `${endpoint}?preview=qwerty`, {
        method: 'GET',
      });
    },
  );
  test.each(['previews/submissionVersionId'])(
    'GET /v1/%s - no signature - 401',
    async (endpoint: string) => {
      await expectStatus(401, endpoint, {
        method: 'GET',
      });
    },
  );

  test('GET /previews/:submissionVersionId - good signature - 200', async () => {
    expect(previewSignature).toBeTypeOf('string');
    await expectSuccess(`previews/${versionId}?preview=${previewSignature}`, {
      method: 'GET',
    });
  });
  test('GET /previews/:submissionVersionId - good auth header - 200', async () => {
    const resp = await expectStatus(200, `previews/${versionId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    const submissionVersion = (await resp.json()) as any;
    expectSubmissionVersion(submissionVersion);
  });
});
