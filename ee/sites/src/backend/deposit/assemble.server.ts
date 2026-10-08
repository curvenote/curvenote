import { DoiBatch, preprintXml } from 'crossref-utils-sdk';
import type { DoiBatchOptions } from 'crossref-utils-sdk';
import { DOI_CONTENT_TYPE } from '@curvenote/scms-core';
import type { Context } from '@curvenote/scms-server';
import { journalDepositXml } from './journal.js';
import { toDeposit } from './mapper.js';
import { DepositSourceError, loadDepositSource } from './source.server.js';
import { DEPOSITOR_NAME } from './types.js';
import type { AssembledDeposit, DepositBody, DepositTarget } from './types.js';

export type AssembleOptions = {
  doi: string;
  batchId: string;
  depositorEmail: string;
  /** `app.extensions.sites.crossref.resourceUrlBase`, no trailing slash. */
  resourceUrlBase: string;
  timestamp?: number;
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

/**
 * Loader -> mapper -> Crossref XML + DoiBatch. The single entry point for the DOI page readiness
 * check and for `startRegistration`, so what the page promises and what gets sent cannot
 * drift apart. `ready` only when nothing blocks.
 *
 * No local XSD validation: Crossref validates the deposit against the same schema on receipt and
 * the poll reports any schema error as a failed registration with Crossref's message.
 *
 * Never throws for a loader failure (missing submission version, no CDN content, no index page):
 * those are reported as a blocking issue, same as a mapper failure, so callers get one
 * `{ issues, doi }` shape instead of having to also catch `DepositSourceError`.
 */
export async function assembleDeposit(
  ctx: Context,
  submissionVersionId: string,
  opts: AssembleOptions,
): Promise<AssembledDeposit> {
  let source;
  try {
    source = await loadDepositSource(ctx, submissionVersionId);
  } catch (e) {
    if (e instanceof DepositSourceError) {
      return {
        ready: false,
        issues: [{ severity: 'blocking', code: e.code, message: e.message }],
        doi: opts.doi,
      };
    }
    throw e;
  }
  const mapped = toDeposit(source, {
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
