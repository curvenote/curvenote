import { DoiBatch, preprintXml } from 'crossref-utils-sdk';
import type { DoiBatchOptions } from 'crossref-utils-sdk';
import { DOI_CONTENT_TYPE } from '@curvenote/scms-core';
import type { DoiContentType } from '@curvenote/scms-core';
import type { Context } from '@curvenote/scms-server';
import { journalDepositXml } from './journal.js';
import { toDeposit } from './mapper.js';
import { DepositSourceError, loadDepositSource } from './source.server.js';
import { DEPOSITOR_NAME } from './types.js';
import type { AssembledDeposit, DepositBody, DepositSource, DepositTarget } from './types.js';

export type AssembleOptions = {
  doi: string;
  batchId: string;
  depositorEmail: string;
  /** `app.extensions.sites.crossref.resourceUrlBase`, no trailing slash. */
  resourceUrlBase: string;
  timestamp?: number;
  contentType?: DoiContentType;
};

function build(batch: DoiBatchOptions, body: DepositBody): { xml: string; target: DepositTarget } {
  if (body.contentType === DOI_CONTENT_TYPE.JOURNAL_ARTICLE) {
    const { journal, journalUrl, article } = body;
    return {
      xml: new DoiBatch(batch, journalDepositXml(journal, journalUrl, article)).toXml(),
      target: { contentType: body.contentType, journal },
    };
  }
  // preprintXml writes no `type` attribute: `preprint` is the schema default for posted_content.
  return {
    xml: new DoiBatch(batch, preprintXml(body.preprint)).toXml(),
    target: { contentType: body.contentType },
  };
}

function withContentType(source: DepositSource, contentType?: DoiContentType): DepositSource {
  if (!contentType) {
    return source;
  }
  return { ...source, kind: { ...source.kind, doiContentType: contentType } };
}

function assembleFromSource(source: DepositSource, opts: AssembleOptions): AssembledDeposit {
  const mapped = toDeposit(withContentType(source, opts.contentType), {
    doi: opts.doi,
    batchId: opts.batchId,
    timestamp: opts.timestamp ?? Date.now(),
    resourceUrl: `${opts.resourceUrlBase}/${opts.doi}`,
    depositor: { name: DEPOSITOR_NAME, email: opts.depositorEmail },
  });
  if (!mapped.ready) {
    return { ready: false, issues: mapped.issues, doi: opts.doi };
  }
  const { summary, issues } = mapped;
  return { ready: true, ...build(mapped.batch, mapped.body), summary, issues, doi: opts.doi };
}

export type DepositAssembler = (opts: AssembleOptions) => AssembledDeposit;

/**
 * Loader -> mapper -> Crossref XML + DoiBatch. The single path for the DOI page readiness check
 * and for `startRegistration`, so what the page promises and what gets sent cannot drift apart.
 * The source is loaded once; the assembler maps it for each DOI and content type asked of it.
 * `ready` only when nothing blocks.
 *
 * No local XSD validation: Crossref validates the deposit against the same schema on receipt and
 * the poll reports any schema error as a failed registration with Crossref's message.
 *
 * Never throws for a loader failure (missing submission version, no CDN content, no index page):
 * those are reported as a blocking issue, same as a mapper failure, so callers get one
 * `{ issues, doi }` shape instead of having to also catch `DepositSourceError`.
 */
export async function loadDepositAssembler(
  ctx: Context,
  submissionVersionId: string,
): Promise<DepositAssembler> {
  let source: DepositSource;
  try {
    source = await loadDepositSource(ctx, submissionVersionId);
  } catch (e) {
    if (e instanceof DepositSourceError) {
      const issue = { severity: 'blocking' as const, code: e.code, message: e.message };
      return (opts) => ({ ready: false, issues: [issue], doi: opts.doi });
    }
    throw e;
  }
  return (opts) => assembleFromSource(source, opts);
}

export async function assembleDeposit(
  ctx: Context,
  submissionVersionId: string,
  opts: AssembleOptions,
): Promise<AssembledDeposit> {
  const assemble = await loadDepositAssembler(ctx, submissionVersionId);
  return assemble(opts);
}
