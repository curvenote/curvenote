# @curvenote/scms-tasks

SCMS tasks library for cloud runners: unified SCMS client and shared helpers used by Cloud Run services (e.g. converter, PMC FTP). A runner that depends only on `@curvenote/scms-tasks` can perform job updates, submission status, works API (work version metadata), and uploads without depending on `@curvenote/cli`.

## Contents

- **SCMSClient** – unified client with a clear structure:
  - **jobs** – job status (completed, failed, running), PATCH job URL
  - **submissions** – put submission status (PUT status URL)
  - **works** – get v1 base URL, update work version metadata (PATCH)
  - **uploads** – upload single file to CDN (stage → resumable upload → commit)
- **createJobsHandler**, **createSubmissionsHandler** – factories used by SCMSClient (exported for testing or custom wiring)
- **getWorksApiBase**, **addFilesToWorkVersion** – works API helpers (also exposed via `client.works`)
- **uploadSingleFileToCdn**, **stageUploadRequest**, **commitUploads** – upload API (also exposed via `client.uploads`)
- **removeFolder**, **pubsubError** – utilities for Pub/Sub handlers and temp cleanup
- **withPubSubHandler** – wraps POST handler with validation, temp folder, and **SCMSClient** in context
- GCP Pub/Sub setup for task-converter lives in `services/task-converter/pubsub/` (see `pubsub.sh` and `.env.sample` there).

This package is not published to the public registry. From the repo root, the workspace resolves it when you run `bun install`.

## Usage

```ts
import {
  SCMSClient,
  withPubSubHandler,
  getWorksApiBase,
  removeFolder,
  pubsubError,
} from '@curvenote/scms-tasks';

// In a Pub/Sub handler (withPubSubHandler creates SCMSClient from attributes):
const handler = withPubSubHandler<MyPayload>(async (ctx) => {
  const { client, payload, tmpFolder, res } = ctx;
  await client.jobs.running(res, 'Starting...');
  const result = await client.uploads.uploadSingleFileToCdn({
    cdn,
    cdnKey,
    localPath,
    storagePath,
  });
  await client.works.addFilesToWorkVersion(workId, workVersionId, files);
  await client.jobs.completed(res, 'Done', { exportPath: result.path });
});

// Or create SCMSClient directly:
const baseUrl = getWorksApiBase({ jobUrl, statusUrl });
const client = new SCMSClient(jobUrl, statusUrl, handshake, { baseUrl, loggingOnlyMode: false });
await client.jobs.completed(res, 'Done', {});
await client.works.addFilesToWorkVersion(workId, workVersionId, files);
await client.uploads.uploadSingleFileToCdn({ cdn, cdnKey, localPath, storagePath });
```

## Worker configuration: SCMS origins

A Pub/Sub message names its own `jobUrl` and `statusUrl`, so a worker sends a token (the
message's `handshake`, an exchanged job token or a renewed one) only to the SCMS origins its own
configuration names:

- `withPubSubHandler(handler, { scmsOrigins: ['https://scms.example.org'] })`, or
- the `SCMS_ALLOWED_ORIGINS` environment variable (origins separated by commas or spaces), read
  when the option is not given.

Configured, a message whose `jobUrl` is on another origin is acked with an error and nothing is
called, and the token goes only to `jobUrl`'s origin: a `statusUrl` elsewhere is refused with a
logged error and never called. Not configured (the default), a message with a `handshake` runs
exactly as before, and a message asking for the token exchange (`tokenExchange: 'v1'`, the SCMS's
`both` and `exchange` dispatch modes) is acked with an error. Set the origins on every worker of a
job type before the SCMS dispatches that type in `both` or `exchange`.

An exchange message also carries `tokenExchangeNonce`, the nonce the SCMS made for that dispatch;
the worker sends it to the exchange and never logs it. A message without it is refused (in `both`
the worker falls back to the `handshake`).

## Build

```bash
bun run build
```
