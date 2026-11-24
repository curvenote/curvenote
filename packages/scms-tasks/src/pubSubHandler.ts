/**
 * Pub/Sub handler wrapper for SCMS job handlers (e.g. converter).
 *
 * Validates request/message/attributes/data, creates temp folder and job client,
 * decodes the JSON payload, then invokes the provided handler with (client,
 * attributes, payload, tmpFolder, res). On success the handler is responsible
 * for client.submissions.putStatus and client.jobs.completed(); the wrapper only removes the temp
 * folder. On error the wrapper handles cleanup, optionally calls onFailure
 * (e.g. to update submission status), then failed().
 */

import type { Request, Response } from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { removeFolder, pubsubError } from './utils.js';
import { redact, redactAttributes, redactString } from './redact.js';
import { getWorksApiBase } from './works.js';
import { SCMSClient } from './client.js';
import { originOf, resolveScmsOrigins } from './origins.js';
import {
  InvalidJobUrl,
  TokenExchangeRefused,
  exchangeForJobToken,
  gcpMetadataIdentityTokenSource,
  type IdentityTokenSource,
} from './identity.js';

/**
 * Message attributes structure expected from the pub/sub system.
 * jobUrl and userId are required, and handshake or tokenExchange. statusUrl,
 * successState, and failureState are optional (e.g. for job-only flows with no submission status
 * transition).
 */
export type Attributes = {
  jobUrl: string;
  /**
   * After the wrapper runs: the token in use, the message's or the exchanged job
   * token, so handlers that read it work unchanged.
   */
  handshake: string;
  userId: string;
  /** `v1` when the worker exchanges its identity for its job token. */
  tokenExchange?: 'v1';
  /** The dispatch's nonce, sent to the exchange (required with `tokenExchange`). */
  tokenExchangeNonce?: string;
  statusUrl?: string;
  successState?: string;
  failureState?: string;
};

/** The job id for logs: the `job_id` attribute, or the last segment of `jobUrl` (`…/jobs/:id`). */
function jobIdForLog(attrs: Record<string, unknown> | undefined): string | undefined {
  if (typeof attrs?.job_id === 'string') return attrs.job_id;
  if (typeof attrs?.jobUrl !== 'string') return undefined;
  try {
    const match = new URL(attrs.jobUrl).pathname.match(/\/jobs\/([^/]+)\/?$/);
    return match?.[1];
  } catch {
    return undefined;
  }
}

/**
 * Context passed to the converter handler: client, attributes, decoded payload, temp folder, and response (for progress updates).
 * client is SCMSClient (jobs, submissions, works, uploads); use client.completed/client.jobs, client.works, client.uploads, etc.
 */
export type HandlerContext<TPayload = unknown> = {
  client: SCMSClient;
  attributes: Attributes;
  payload: TPayload;
  tmpFolder: string;
  res: Response;
};

/**
 * Optional result from a successful handler (e.g. for typing; success path is handler responsibility).
 */
export type HandlerSuccessResult = {
  message?: string;
  taskId?: string;
  [key: string]: unknown;
};

/**
 * Converter handler: receives (client, attributes, payload, tmpFolder, res).
 * On success the handler must call client.submissions.putStatus and client.jobs.completed(); then the wrapper removes the temp folder.
 * Throw on failure (wrapper handles cleanup, optional onFailure, then client.jobs.failed()).
 */
export type ConverterHandler<TPayload = unknown> = (
  ctx: HandlerContext<TPayload>,
) => Promise<HandlerSuccessResult | void>;

/**
 * Optional callback invoked on failure. Receives failureState, userId, and res
 * (and client when invoking) so the caller can e.g. update submission status.
 */
export type OnFailureCallback = (
  client: SCMSClient,
  failureState: string,
  userId: string,
  res: Response,
) => Promise<void>;

export type WithPubSubHandlerOptions = {
  onFailure?: OnFailureCallback;
  /** When true, SCMSClient job/submission calls skip HTTP and only log (for development). */
  clientLoggingOnlyMode?: boolean;
  tmpFolderRoot?: string;
  preserveTmpFolder?: boolean;
  /**
   * Where an exchange-mode message's identity token comes from. Default the Cloud Run
   * metadata server (`gcpMetadataIdentityTokenSource()`).
   */
  identityTokenSource?: IdentityTokenSource;
  /**
   * The SCMS origins this worker serves (e.g. `['https://scms.example.org']`). Default the
   * `SCMS_ALLOWED_ORIGINS` environment variable (comma or space separated). When set, a message's
   * `jobUrl` must be on one of them (else it is acked with an error and nothing is called), and a
   * token goes only to `jobUrl`'s origin: a `statusUrl` elsewhere is refused with a logged error.
   * When neither is set, a bearer message runs exactly as before, and a message asking for the
   * token exchange (`both` or `exchange`) is acked with an error: set this before the SCMS
   * dispatches a job type for exchange. An entry that is not an http(s) URL throws here.
   */
  scmsOrigins?: readonly string[];
};

/**
 * The token the client sends. A message with `tokenExchange: 'v1'` exchanges the
 * worker's identity for its job token at `${jobUrl}/token/exchange`. With a `handshake` too (mode
 * `both`) any failure falls back to the message token, with one warning. With none (mode
 * `exchange`) a refusal acks the message (200: the job is not this worker's, and the reaper ends
 * it) and anything else asks Pub/Sub to redeliver (400). Returns null when it has answered.
 */
async function tokenInUse(
  attrs: Record<string, string>,
  res: Response,
  identity: IdentityTokenSource,
  log: { jobId?: string; messageId?: string },
): Promise<string | null> {
  const handshake = attrs.handshake || undefined;
  if (attrs.tokenExchange !== 'v1') return handshake ?? null;
  // The exchange asks for the nonce the SCMS published with this dispatch
  const nonce = attrs.tokenExchangeNonce || undefined;
  if (!nonce) {
    if (handshake) {
      console.warn('[scms-tasks] token exchange failed, using the message token', {
        ...log,
        status: 'no-nonce',
      });
      return handshake;
    }
    pubsubError('token exchange refused: the message has no tokenExchangeNonce', res);
    return null;
  }
  try {
    const { token } = await exchangeForJobToken(attrs.jobUrl, identity, { nonce });
    console.log('[scms-tasks] job token exchanged', log);
    return token;
  } catch (error: unknown) {
    const status = error instanceof TokenExchangeRefused ? error.status : undefined;
    if (handshake) {
      console.warn('[scms-tasks] token exchange failed, using the message token', {
        ...log,
        status: status ?? (error instanceof Error ? error.name : 'error'),
      });
      return handshake;
    }
    if (error instanceof TokenExchangeRefused) {
      pubsubError(`token exchange refused (${error.status})`, res);
      return null;
    }
    // A jobUrl that cannot be exchanged at never will be: ack, do not retry
    if (error instanceof InvalidJobUrl) {
      pubsubError(`token exchange refused: ${error.message}`, res);
      return null;
    }
    const reason = error instanceof Error ? redactString(error.message) : 'error';
    pubsubError(`token exchange failed: ${reason}`, res, true);
    return null;
  }
}

/**
 * Wraps the Pub/Sub POST boilerplate and calls the given handler with (client, attributes, payload, tmpFolder, res).
 *
 * - Validates body, message, attributes, data
 * - Creates temp folder, validates required attributes, decodes base64 data to JSON
 * - Creates SCMSClient and calls client.jobs.running()
 * - Invokes handler(ctx)
 * - On success: handler is responsible for client.submissions.putStatus and client.jobs.completed(); wrapper then removes folder
 * - On error: removes folder, calls onFailure(client, failureState, userId, res) when provided, then client.jobs.failed(res, ...)
 *
 * @param handler - Function that receives client, attributes, decoded payload, tmpFolder, and res
 * @param options - Optional; onFailure called on failure with (client, failureState, userId, res)
 * @returns Express request handler (req, res) => Promise<void>
 */
export function withPubSubHandler<TPayload = unknown>(
  handler: ConverterHandler<TPayload>,
  options?: WithPubSubHandlerOptions,
): (req: Request, res: Response) => Promise<void> {
  const { onFailure, clientLoggingOnlyMode, tmpFolderRoot, preserveTmpFolder } = options ?? {};
  const identityTokenSource = options?.identityTokenSource ?? gcpMetadataIdentityTokenSource();
  // From the worker's configuration only, never from a message; throws on a bad entry
  const allowedOrigins = resolveScmsOrigins(options?.scmsOrigins);

  console.log('withPubSubHandler options', {
    ...options,
    identityTokenSource: options?.identityTokenSource ? 'custom' : undefined,
    scmsOrigins: allowedOrigins ?? 'not configured',
  });
  console.log('env.NODE_ENV', process.env.NODE_ENV);

  return async (req: Request, res: Response): Promise<void> => {
    const { body } = req;
    // Never the body itself: its attributes carry the job handshake
    const messageId: string | undefined = body?.message?.messageId ?? body?.message?.message_id;
    console.log('Received request', {
      messageId,
      subscription: body?.subscription,
      attributeKeys: Object.keys(body?.message?.attributes ?? {}),
    });
    if (!body) {
      pubsubError('no request body', res);
      return;
    }
    const { message } = body;
    if (!message) {
      pubsubError('no request message', res);
      return;
    }
    const { attributes, data } = message;
    if (!data) {
      pubsubError('no message data', res);
      return;
    }
    if (!attributes) {
      pubsubError('no message attributes', res);
      return;
    }

    let taskId: string | undefined;
    let client: SCMSClient | undefined;
    const attrs = attributes as Record<string, string>;

    if (!attrs.jobUrl) {
      pubsubError('jobUrl is required', res);
      return;
    }
    // A bearer, or a request to exchange the worker's identity for one
    if (!attrs.handshake && attrs.tokenExchange !== 'v1') {
      pubsubError('handshake or tokenExchange is required', res);
      return;
    }
    if (!attrs.userId) {
      pubsubError('userId is required', res);
      return;
    }

    const jobId = jobIdForLog(attrs);
    // A token goes only to the SCMS origin, which the worker's configuration names
    const jobOrigin = originOf(attrs.jobUrl);
    if (allowedOrigins) {
      if (!jobOrigin || !allowedOrigins.includes(jobOrigin)) {
        console.error('[scms-tasks] jobUrl refused: not an allowed SCMS origin', {
          jobId,
          messageId,
          origin: jobOrigin ?? 'not a URL',
        });
        pubsubError('jobUrl is not on an allowed SCMS origin', res);
        return;
      }
    } else if (attrs.tokenExchange === 'v1') {
      pubsubError(
        'token exchange refused: the worker has no SCMS origins configured (scmsOrigins or SCMS_ALLOWED_ORIGINS)',
        res,
      );
      return;
    }
    const token = await tokenInUse(attrs, res, identityTokenSource, { jobId, messageId });
    if (token === null) return;
    const validatedAttributes = { ...attrs, handshake: token } as Attributes;
    console.log('Creating temporary folder');
    const root = tmpFolderRoot ?? os.tmpdir();
    await fs.mkdir(root, { recursive: true });
    const tmpFolder = await fs.mkdtemp(path.join(root, 'scms-job'));
    console.log('Temporary folder created', tmpFolder);

    try {
      console.log('Received data', { jobId, messageId, length: String(data).length });
      console.log('Received attributes', JSON.stringify(redactAttributes(attrs), null, 2));

      const dataDecoded = Buffer.from(data, 'base64').toString('utf-8');

      let payload: TPayload;
      try {
        payload = JSON.parse(dataDecoded) as TPayload;
      } catch {
        pubsubError('message data is not valid JSON', res);
        return;
      }
      // Keys only: the data can hold signed URLs and report access tokens
      console.log('Decoded data', {
        jobId,
        keys: payload && typeof payload === 'object' ? Object.keys(payload) : typeof payload,
      });

      const { jobUrl, statusUrl, handshake } = validatedAttributes;
      const effectiveStatusUrl = statusUrl ?? jobUrl;
      const baseUrl = getWorksApiBase(validatedAttributes);
      client = new SCMSClient(jobUrl, effectiveStatusUrl, handshake, {
        baseUrl,
        loggingOnlyMode: clientLoggingOnlyMode ?? false,
        // Configured, the token goes to the job URL's (allowed) origin only
        tokenOrigins: allowedOrigins && jobOrigin ? [jobOrigin] : undefined,
      });
      await client.jobs.running(res, 'Starting converter job...');

      const ctx: HandlerContext<TPayload> = {
        client,
        attributes: validatedAttributes,
        payload,
        tmpFolder,
        res,
      };

      await handler(ctx);

      if (!preserveTmpFolder) {
        await removeFolder(tmpFolder);
      }
      console.log('Removed temporary folder');
    } catch (err: unknown) {
      // Sent to the SCMS as the job's message and results.error: redacted like the log line, e.g. undici's "Failed to parse URL from <signed URL>".
      const errMessage = redactString(err instanceof Error ? err.message : String(err));
      console.error('Error processing converter job:', { jobId, messageId, error: redact(err) });
      if (!preserveTmpFolder) {
        await removeFolder(tmpFolder);
      }
      try {
        if (client) {
          const { failureState, userId } = validatedAttributes;
          if (onFailure && failureState != null && userId != null) {
            await onFailure(client, failureState, userId, res);
          }
          await client.jobs.failed(res, `Converter failed: ${errMessage}`, {
            error: errMessage,
            taskId,
          });
        } else {
          pubsubError('Unable to process converter job', res);
        }
      } catch {
        // Response may already be sent; ignore secondary errors
      }
    }
  };
}
