import { generateDoi } from 'crossref-utils-sdk';
import { uuidv7 } from 'uuidv7';
import type { DoiContentType, Workflow } from '@curvenote/scms-core';
import type { SiteContext } from '@curvenote/scms-server';
import { getPrismaClient } from '@curvenote/scms-server';
import {
  hasCrossrefBlock,
  registrationCredentialsFromConfig,
} from '../registration/config.server.js';
import { kindLacksDois, siteDoiContentTypes } from '../doi/contentTypes.js';
import { dbGetJournal } from '../doi/journal.db.server.js';
import { kindTitle } from '../kinds.utils.js';
import { loadDepositAssembler } from './assemble.server.js';
import type { DepositAssembler } from './assemble.server.js';
import type { DepositIssue, DepositSummary } from './types.js';

type SettledDoiReadiness = Extract<DoiReadiness, { kind: 'ready' | 'blocked' }>;

export type EnableKindOption = { contentType: DoiContentType; readiness: SettledDoiReadiness };

export type DoiReadiness =
  | { kind: 'not_configured' }
  | { kind: 'not_published' }
  | { kind: 'rejected' }
  | { kind: 'unsupported_workflow' }
  /** The check itself failed (CDN unreachable, unexpected error); nothing is known about the data. */
  | { kind: 'unavailable' }
  | { kind: 'blocked'; issues: DepositIssue[] }
  | { kind: 'ready'; prefix: string; warnings: DepositIssue[]; summary: DepositSummary }
  /** The kind has no DOI content type yet, and the viewer can turn DOIs on for it. */
  | { kind: 'enable_kind'; kindTitle: string; options: EnableKindOption[] };

/**
 * DOI code recognizes workflow states by name: a PUBLISHED version is what gets registered, and a
 * REJECTED latest version picks the rejection copy. A workflow without PUBLISHED cannot register
 * DOIs; one that rejects under another name shows the not_published copy for those submissions.
 */
const PUBLISHED = 'PUBLISHED';
const REJECTED = 'REJECTED';

/** Overlaps the detail page's versions on purpose: keeps readiness self-contained for one small query. */
async function dbLoadSubmissionForDoi(siteId: string, submissionId: string) {
  const prisma = await getPrismaClient();
  return prisma.submission.findFirst({
    where: { id: submissionId, site_id: siteId },
    select: {
      kind: { select: { name: true, content: true, doi_content_type: true } },
      versions: {
        orderBy: { date_created: 'desc' },
        select: { id: true, status: true },
      },
      site: { select: { doiConfig: { select: { prefix: true, status: true } } } },
    },
  });
}

function toSettledReadiness(
  assembled: ReturnType<DepositAssembler>,
  prefix: string,
): SettledDoiReadiness {
  if (!assembled.ready) {
    return {
      kind: 'blocked',
      issues: assembled.issues.filter((issue) => issue.severity === 'blocking'),
    };
  }
  return { kind: 'ready', prefix, warnings: assembled.issues, summary: assembled.summary };
}

type ReadinessOptions = { canEnableKind: boolean };

async function checkDoiReadiness(
  ctx: SiteContext,
  submissionId: string,
  workflow: Workflow,
  options: ReadinessOptions,
): Promise<DoiReadiness> {
  let depositorEmail: string;
  let deploymentPrefix: string;
  let resourceUrlBase: string;
  try {
    const creds = registrationCredentialsFromConfig(ctx.$config);
    depositorEmail = creds.depositorEmail;
    deploymentPrefix = creds.prefix;
    resourceUrlBase = creds.resourceUrlBase;
  } catch (error: any) {
    // Most deployments have no Crossref config yet, so only a present block is worth logging.
    if (hasCrossrefBlock(ctx.$config.app?.extensions?.sites)) {
      console.error('[doi] DOI registration config is invalid', error?.message);
    }
    return { kind: 'not_configured' };
  }

  if (!workflow.states[PUBLISHED]?.published) {
    return { kind: 'unsupported_workflow' };
  }

  const row = await dbLoadSubmissionForDoi(ctx.site.id, submissionId);
  if (!row) {
    return { kind: 'not_published' };
  }
  const published = row.versions.find((version) => version.status === PUBLISHED);
  if (!published) {
    return { kind: row.versions[0]?.status === REJECTED ? 'rejected' : 'not_published' };
  }

  // The site's own prefix when it has a DOI config; otherwise the mapper blocks with
  // site_not_active anyway and the deployment prefix only gives assembleDeposit a value.
  const prefix = row.site.doiConfig?.prefix ?? deploymentPrefix;
  const assemble = await loadDepositAssembler(ctx, published.id);
  const assembleAs = (contentType?: DoiContentType) =>
    toSettledReadiness(
      assemble({
        doi: generateDoi(prefix),
        batchId: uuidv7(),
        depositorEmail,
        resourceUrlBase,
        contentType,
      }),
      prefix,
    );

  const canTurnOnKind =
    options.canEnableKind &&
    kindLacksDois({
      doiSetupStatus: row.site.doiConfig?.status ?? null,
      kindDoiContentType: row.kind.doi_content_type,
    });
  if (!canTurnOnKind) {
    return assembleAs();
  }

  const journal = await dbGetJournal(await getPrismaClient(), ctx.site.id);
  const optionList = siteDoiContentTypes(journal !== null).map((contentType) => ({
    contentType,
    readiness: assembleAs(contentType),
  }));
  return { kind: 'enable_kind', kindTitle: kindTitle(row.kind), options: optionList };
}

/**
 * Can the latest published version of a submission be registered, and what would be sent.
 * Assembles the full deposit (DB + CDN config + index page) so the answer is the one Register
 * gets. The DOI and batch id are throwaway: nothing is reserved or written, Crossref is never
 * called. Never rejects, so the detail page can stream it without an error boundary.
 */
export async function loadDoiReadiness(
  ctx: SiteContext,
  submissionId: string,
  workflow: Workflow,
  options: ReadinessOptions,
): Promise<DoiReadiness> {
  try {
    return await checkDoiReadiness(ctx, submissionId, workflow, options);
  } catch (error: any) {
    const reason =
      error instanceof Response ? `${error.status} ${error.statusText}` : error?.message;
    console.error('[doi] readiness check failed', submissionId, reason);
    return { kind: 'unavailable' };
  }
}
