import {
  getWorksApiBase,
  addFilesToWorkVersion,
  mergeContainsIntoWorkAndVersion,
  type WorkVersionFileEntry,
} from './works.js';
import {
  uploadSingleFileToCdn,
  uploadFolderToCdn,
  type UploadResult,
  type UploadFolderResult,
} from './uploads.js';
import { createJobsHandler, type JobsHandler } from './jobs.js';
import { createSubmissionsHandler, type SubmissionsHandler } from './submissions.js';
import { dockerAwareFetch } from './dockerFetch.js';
import { tokenDestinationCheck } from './origins.js';

/** Renew a job token before a call when fewer than this many seconds remain. */
export const RENEW_BEFORE_SECONDS = 600;

const JOB_TOKEN_TYP = 'scms-job+jwt';

/** A JWT segment as JSON, unverified (the client holds no key); undefined when it is not one. */
function decodeSegment(token: string, index: number): Record<string, unknown> | undefined {
  const segment = token.split('.')[index];
  if (!segment) return undefined;
  try {
    const value = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The `exp` of a scoped job token (header `typ: scms-job+jwt`); undefined for anything else. */
function jobTokenExpiry(token: string): number | undefined {
  if (decodeSegment(token, 0)?.typ !== JOB_TOKEN_TYP) return undefined;
  const exp = decodeSegment(token, 1)?.exp;
  return typeof exp === 'number' ? exp : undefined;
}

/** The job id at the end of a job URL (`…/jobs/<id>`, a trailing slash allowed). */
function jobIdFromUrl(jobUrl: string): string | undefined {
  try {
    const match = new URL(jobUrl).pathname.match(/\/jobs\/([^/]+)\/?$/);
    return match?.[1];
  } catch {
    return undefined;
  }
}

/** Options when creating the SCMS client. */
export type SCMSClientOptions = {
  /** v1 API base URL (e.g. https://api.example.com/v1). Defaults to derived from jobUrl. */
  baseUrl?: string;
  /** When true, all SCMS HTTP calls (jobs, submissions, works, uploads) are skipped and only logged. */
  loggingOnlyMode?: boolean;
  /**
   * The origins the token may be sent to (`withPubSubHandler` passes the job URL's, once it is
   * on the worker's allowed SCMS origins). A request to any other origin is never made: a status
   * PUT is skipped with a logged error, a works or upload call throws `TokenDestinationRefused`,
   * and a renewal is not attempted. Default: any origin (as before).
   */
  tokenOrigins?: readonly string[];
};

/**
 * Unified SCMS client: jobs, submissions, works, and uploads.
 * Use this in cloud runners to interact with the SCMS API without depending on @curvenote/cli.
 *
 * - jobs: update job status (completed, failed, running)
 * - submissions: put submission status (putStatus)
 * - works: get base URL, add files to work version metadata, merge contains
 * - uploads: upload single file or folder to CDN (stage → upload → commit)
 *
 * Use client.jobs.*, client.submissions.*, client.works.*, client.uploads.* only.
 */
export class SCMSClient {
  readonly jobUrl: string;
  readonly statusUrl: string;
  readonly baseUrl: string;
  readonly loggingOnlyMode: boolean;

  readonly jobs: JobsHandler;
  readonly submissions: SubmissionsHandler;

  readonly works: {
    getBaseUrl: () => string;
    addFilesToWorkVersion: (
      workId: string,
      workVersionId: string,
      files: WorkVersionFileEntry[],
    ) => Promise<void>;
    mergeContainsIntoWorkAndVersion: (
      workId: string,
      workVersionId: string,
      contains: string[],
    ) => Promise<void>;
  };

  readonly uploads: {
    uploadSingleFileToCdn: (opts: {
      cdn: string;
      cdnKey: string;
      localPath: string;
      storagePath: string;
      resume?: boolean;
    }) => Promise<UploadResult>;
    uploadFolderToCdn: (opts: {
      cdn: string;
      cdnKey: string;
      localFolder: string;
      resume?: boolean;
      concurrency?: number;
    }) => Promise<UploadFolderResult>;
  };

  /** The token requests send now: the constructor's, or the last renewal's. */
  private token: string;
  /** The renewal in flight, so calls made at once renew once. */
  private renewing?: Promise<void>;
  /** Throws `TokenDestinationRefused` for a URL the token may not go to. */
  private readonly checkDestination: (url: string) => void;

  constructor(jobUrl: string, statusUrl: string, handshake: string, options?: SCMSClientOptions) {
    this.jobUrl = jobUrl;
    this.statusUrl = statusUrl;
    this.token = handshake;
    this.baseUrl = options?.baseUrl ?? getWorksApiBase({ jobUrl, statusUrl });
    this.loggingOnlyMode = options?.loggingOnlyMode ?? false;

    // Every SCMS request reads the token through this: only for a URL on an allowed origin,
    // after renewing a job token near its expiry
    this.checkDestination = tokenDestinationCheck(options?.tokenOrigins);
    const getToken = async (url: string) => {
      this.checkDestination(url);
      await this.ensureFreshToken();
      return this.token;
    };

    this.jobs = createJobsHandler(this.jobUrl, getToken, this.loggingOnlyMode);
    this.submissions = createSubmissionsHandler(this.statusUrl, getToken, this.loggingOnlyMode);

    this.works = {
      getBaseUrl: () => this.baseUrl,
      addFilesToWorkVersion: (
        workId: string,
        workVersionId: string,
        files: WorkVersionFileEntry[],
      ) =>
        addFilesToWorkVersion(
          workId,
          workVersionId,
          files,
          getToken,
          this.baseUrl,
          dockerAwareFetch,
          this.loggingOnlyMode,
        ),
      mergeContainsIntoWorkAndVersion: (
        workId: string,
        workVersionId: string,
        contains: string[],
      ) =>
        mergeContainsIntoWorkAndVersion(
          workId,
          workVersionId,
          contains,
          getToken,
          this.baseUrl,
          dockerAwareFetch,
          this.loggingOnlyMode,
        ),
    };

    const getAuthHeaders = async (url: string): Promise<Record<string, string>> => {
      const token = await getToken(url);
      return token ? { Authorization: `Bearer ${token}` } : ({} as Record<string, string>);
    };

    this.uploads = {
      uploadSingleFileToCdn: (opts) =>
        uploadSingleFileToCdn(this.baseUrl, getAuthHeaders, {
          ...opts,
          loggingOnlyMode: this.loggingOnlyMode,
        }),
      uploadFolderToCdn: (opts) =>
        uploadFolderToCdn(this.baseUrl, getAuthHeaders, {
          ...opts,
          loggingOnlyMode: this.loggingOnlyMode,
        }),
    };
  }

  /** The token requests send now (the constructor's, or the last renewal). */
  currentToken(): string {
    return this.token;
  }

  /** The token requests send now; kept for callers that read the constructor's handshake. */
  get handshake(): string {
    return this.token;
  }

  /**
   * When the token is a scoped job token (header `typ: scms-job+jwt`) with fewer than
   * `RENEW_BEFORE_SECONDS` left at `now` (seconds; default the clock), POST
   * `{baseUrl}/jobs/<id>/token` with it and keep the token the SCMS returns. A legacy handshake is
   * never renewed. Never throws: on any failure the old token is kept and only the status is
   * logged. Never logs a token.
   */
  ensureFreshToken(now?: number): Promise<void> {
    if (this.loggingOnlyMode) return Promise.resolve();
    const exp = jobTokenExpiry(this.token);
    if (exp === undefined) return Promise.resolve();
    const at = now ?? Math.floor(Date.now() / 1000);
    if (exp - at >= RENEW_BEFORE_SECONDS) return Promise.resolve();
    this.renewing ??= this.renew().finally(() => {
      this.renewing = undefined;
    });
    return this.renewing;
  }

  private async renew(): Promise<void> {
    const jobId = jobIdFromUrl(this.jobUrl);
    if (!jobId || !this.baseUrl) {
      console.error('[scms-tasks] renewal failed no-job-url');
      return;
    }
    const url = `${this.baseUrl.replace(/\/$/, '')}/jobs/${encodeURIComponent(jobId)}/token`;
    try {
      this.checkDestination(url);
    } catch {
      console.error('[scms-tasks] renewal failed off-origin');
      return;
    }
    try {
      const response = await dockerAwareFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` },
        body: '{}',
      });
      if (!response.ok) {
        console.error(`[scms-tasks] renewal failed ${response.status}`);
        return;
      }
      const body = (await response.json()) as { token?: unknown };
      if (typeof body?.token !== 'string' || jobTokenExpiry(body.token) === undefined) {
        console.error('[scms-tasks] renewal failed bad-response');
        return;
      }
      this.token = body.token;
      console.log('[scms-tasks] job token renewed');
    } catch (error: unknown) {
      console.error(`[scms-tasks] renewal failed ${error instanceof Error ? error.name : 'error'}`);
    }
  }
}
