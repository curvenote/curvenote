/**
 * People in a flow: a user row (tests/e2e/helpers), their session token minted with the test
 * config's keys as the SCMS mints one (`generateTestToken`), and the requests they make with it.
 * App routes take the same bearer as the API.
 */
import { randomUUID } from 'node:crypto';
import { SystemRole, getLowLevelPrismaClient, type SiteRole } from '@curvenote/scms-db';
import { createTestUser, generateTestToken, loadTestConfig } from '../../e2e/helpers';
import { BASE_URL } from './server.mjs';

export type FlowUser = { id: string; token: string; email: string };

/** A role granting the works feature and PDF export, created by the suite like its users. */
export const WORKS_EXPORT_ROLE = 'flows-works-export';

async function ensureRole(name: string, scopes: string[]) {
  const prisma = await getLowLevelPrismaClient();
  const now = new Date().toISOString();
  const config = (await loadTestConfig()).fullConfig as any;
  await prisma.role.upsert({
    where: { name },
    update: { scopes },
    create: {
      id: `role-${name}`,
      date_created: now,
      date_modified: now,
      name,
      title: name,
      description: 'Created by the handshake flows suite',
      scopes,
      createdBy: config.api.submissionsServiceAccount.id,
    },
  });
}

/**
 * A user with a session token. The rows are left in place: the suite's database is reset when it
 * starts (vitest.setup.flows.mjs), and a work or job the flow made keeps pointing at its user.
 */
export async function createFlowUser(
  opts: {
    role?: SystemRole;
    roles?: string[];
    siteRoles?: { siteName: string; role: SiteRole }[];
  } = {},
): Promise<FlowUser> {
  if (opts.roles?.includes(WORKS_EXPORT_ROLE)) {
    await ensureRole(WORKS_EXPORT_ROLE, [
      'app:works:feature',
      'app:works:upload',
      'app:works:export',
    ]);
  }
  const user = await createTestUser(opts.role ?? SystemRole.USER, {
    roles: opts.roles,
    siteRoles: opts.siteRoles,
  });
  const token = await generateTestToken(user as any);
  return { id: user.id, token, email: user.email ?? '' };
}

/** A JSON request to the API as `user` (or with `token`). */
export async function api(
  path: string,
  init: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<Response> {
  return fetch(`${BASE_URL}/v1/${path.replace(/^\//, '')}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

/**
 * A form POST to an app route's action, as the browser's fetcher sends it (React Router's single
 * fetch: `<route>.data`), with the user's bearer. Returns the status and the raw body.
 */
export async function appAction(
  route: string,
  form: Record<string, string>,
  token: string,
): Promise<{ status: number; text: string }> {
  const response = await fetch(`${BASE_URL}${route}.data`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(form).toString(),
    redirect: 'manual',
  });
  return { status: response.status, text: await response.text() };
}

/**
 * A work as the user makes it: POST /v1/works with a title (the API), then the Word file the user
 * uploads, as the upload writes it to the version (a key on the public CDN and the file in its
 * metadata). The upload's bytes go to storage, which the test config does not have, so only the
 * rows the upload leaves are written here.
 */
export async function createWorkWithWordFile(user: FlowUser): Promise<{
  workId: string;
  workVersionId: string;
  cdn: string;
  cdnKey: string;
}> {
  const response = await api('works', { token: user.token, body: { title: 'A flows work' } });
  if (response.status !== 201) {
    throw new Error(`POST /v1/works answered ${response.status} ${response.statusText}`);
  }
  const { id: workId } = (await response.json()) as { id: string };
  const prisma = await getLowLevelPrismaClient();
  const version = await prisma.workVersion.findFirstOrThrow({
    where: { work_id: workId },
    select: { id: true },
  });
  const config = (await loadTestConfig()).fullConfig as any;
  const pub: string = config.api.knownBucketInfoMap.pub.cdn;
  const cdn = pub.endsWith('/') ? pub : `${pub}/`;
  const cdnKey = randomUUID();
  await prisma.workVersion.update({
    where: { id: version.id },
    data: {
      cdn,
      cdn_key: cdnKey,
      metadata: {
        version: 1,
        files: {
          'manuscript.docx': {
            name: 'manuscript.docx',
            size: 1024,
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            path: `${cdnKey}/manuscript.docx`,
            md5: '0cc175b9c0f1b6a831c399e269772661',
            uploadDate: new Date().toISOString(),
            slot: 'source',
          },
        },
      },
    },
  });
  return { workId, workVersionId: version.id, cdn, cdnKey };
}
