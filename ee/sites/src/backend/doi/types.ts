import type { DoiContentType } from '@curvenote/scms-core';
import type { Prisma } from '@curvenote/scms-db';
import type { getPrismaClient } from '@curvenote/scms-server';
import type { CrossrefCredentials } from '../crossref/client.server.js';

/** Form intents of the Site > DOI Registration action. Also the `action` stored on the activity. */
export const DOI_INTENTS = [
  'configure-curvenote',
  'configure-custom',
  'update-prefix',
  'bind-role',
  'unlink-role',
  'reset',
  'update-kind-mapping',
  'update-journal',
  'search-journal',
  'generate-journal-doi',
  'remove-journal',
] as const;
export type DoiIntent = (typeof DOI_INTENTS)[number];

/** What the activity log keeps of a SiteDoiConfig row. */
export type DoiConfigSnapshot = {
  mode: string;
  prefix: string;
  prefix_owner: string | null;
  role: string | null;
  status: string;
};

/** What the screen needs. Forms post `occ` back so a stale tab is refused. */
export type SiteDoiConfigDTO = DoiConfigSnapshot & {
  occ: number;
};

/** The columns a DOI write may change. */
export type DoiConfigRowData = Partial<
  Pick<DoiConfigSnapshot, 'prefix' | 'prefix_owner' | 'role' | 'status'>
>;

/**
 * `field` names the input the error belongs to, shown next to it. `matches` carries the journals
 * Crossref already has when a save is refused for that reason.
 */
export type DoiFailure = {
  ok: false;
  status: 400 | 403 | 409 | 502;
  error: string;
  field?: DoiField;
  matches?: JournalMatchDTO[];
};

export type JournalField = 'title' | 'abbrevTitle' | 'doi' | 'issnElectronic' | 'issnPrint';
/** `journalIds` is the ISSN-or-DOI group as a whole. */
export type JournalErrorField = JournalField | 'journalIds';
export type DoiField = JournalErrorField | 'prefix';

/** A journal as Crossref has it, shown in the modal before the admin uses it. */
export type CrossrefJournalDTO = {
  title: string;
  /** Null for a journal Crossref knows by its ISSN alone. */
  doi: string | null;
  issnElectronic: string | null;
  issnPrint: string | null;
};

/** `outsidePrefix`: a journal DOI under another prefix, which this Site can't register into. */
export type JournalMatchDTO = CrossrefJournalDTO & {
  takenByOtherSite: boolean;
  outsidePrefix?: boolean;
};

/**
 * `info` replaces the intent's default success message; `matches` answers search-journal and
 * `doi` answers generate-journal-doi.
 */
export type DoiResult =
  | {
      ok: true;
      config: SiteDoiConfigDTO | null;
      info?: string;
      matches?: JournalMatchDTO[];
      doi?: string;
    }
  | DoiFailure;

export type DoiDeps = {
  prisma: Awaited<ReturnType<typeof getPrismaClient>>;
  creds: CrossrefCredentials;
  fetch?: typeof fetch;
};
/** Who acts, and whether they hold system:doi:roles:manage, read from their scopes only. */
export type DoiActor = { userId: string; canManageDoiRoles: boolean };
export type DoiTx = Prisma.TransactionClient;

/** What the activity log keeps of a kind whose DOI content type a write changed. */
export type KindMappingSnapshot = {
  id: string;
  name: string;
  doi_content_type: DoiContentType | null;
};

/** One row of the Eligible Submission Kinds card. */
export type EligibleKindDTO = {
  id: string;
  title: string;
  doiContentType: DoiContentType | null;
  publishedCount: number;
};

/** Values of `SiteDoiContainer.type`. A Site with no container row is a General Site. */
export const SITE_DOI_CONTAINER_TYPE = { JOURNAL: 'JOURNAL' } as const;

export type SiteJournalDTO = {
  title: string;
  abbrevTitle: string | null;
  /** Null for a journal identified by its ISSN alone. */
  doi: string | null;
  issnElectronic: string | null;
  issnPrint: string | null;
  /** Crossref had this journal when its title, DOI and ISSNs were last saved. */
  crossrefKnown: boolean;
};

/** What the activity log keeps of a journal, and what a save writes. */
export type JournalSnapshot = Omit<SiteJournalDTO, 'crossrefKnown'>;
