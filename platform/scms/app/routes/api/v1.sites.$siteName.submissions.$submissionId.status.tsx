import {
  ensureJsonBodyFromMethod,
  validate,
  getPrismaClient,
  $updateSubmissionVersion,
  SlackEventType,
  withAPISubmissionContext,
  sites,
  StorageBackend,
  KnownBuckets,
  syncSubmissionAssets,
  assertHandshakeBoundToJob,
  escapeSlackText,
  CLI_TRACKED_JOB_TYPES,
  jobTokenDetails,
  registerExtensionJobs,
} from '@curvenote/scms-server';
import { type ActionFunctionArgs } from 'react-router';
import { z } from 'zod';
import { JobStatus } from '@curvenote/scms-db';
import {
  site,
  error401,
  error403,
  httpError,
  asSiteSubmissionUrl,
  getWorkflows,
  registerExtensionWorkflows,
  KnownJobTypes,
  machine,
  type Workflow,
} from '@curvenote/scms-core';
import { extensions } from '../../extensions/server';

const SubmissionStatusUpdateSchema = z.object({
  status: z.string(),
  // Workers still send it (scms-tasks putStatus); it is ignored, the job row names the user
  userId: z.string().optional(),
});

/**
 * Job types that never set a status through this route: types a user can create over HTTP, and
 * the core types that run in process and set statuses directly.
 */
const REFUSED_JOB_TYPES: ReadonlySet<string> = new Set([
  ...CLI_TRACKED_JOB_TYPES,
  KnownJobTypes.PUBLISH,
  KnownJobTypes.UNPUBLISH,
  KnownJobTypes.CONVERTER_TASK,
  KnownJobTypes.CHECK,
]);

/** Jobs that own the published / unpublished states; only their transitions may set them. */
const PUBLISHING_JOB_TYPES: ReadonlySet<string> = new Set([
  KnownJobTypes.PUBLISH,
  KnownJobTypes.UNPUBLISH,
]);

/**
 * Whether a state makes the version public (`published`, or `visible` to readers) or belongs to
 * the publish / unpublish jobs (the target of a transition they run). Such states are set by
 * those jobs, which also mint DOIs, set dates and check publishing scopes, never through here.
 */
function isPublishingState(workflow: Workflow, stateName: string): boolean {
  const state = workflow.states[stateName];
  if (state?.published || state?.visible) return true;
  return workflow.transitions.some((t) => {
    const jobType = t.options?.jobType;
    return (
      t.targetStateName === stateName &&
      typeof jobType === 'string' &&
      PUBLISHING_JOB_TYPES.has(jobType)
    );
  });
}

/**
 * The states a job token may set on this submission: those its submission detail for
 * the submission names. None when it has no such detail or the detail names no states. Read from
 * the verified token, never from the request.
 */
function tokenStates(details: ReturnType<typeof jobTokenDetails>, submissionId: string): string[] {
  return details.flatMap((detail) =>
    detail.type === 'submission' && detail.id === submissionId ? (detail.states ?? []) : [],
  );
}

export async function action(args: ActionFunctionArgs) {
  const ctx = await withAPISubmissionContext(args, [site.submissions.update], {
    allowHandshake: true,
    // A job token with the status grant on this submission (403 before any lookup)
    allowJobToken: true,
    jobScope: machine.submissionStatusWrite,
    extensionJobs: registerExtensionJobs(extensions),
  });

  // Directly updating the status is only allowed by direct call from a trusted job: its legacy
  // handshake or its job token
  const viaJobToken = ctx.authorized.job && !!ctx.$jobPrincipal;
  if (!viaJobToken && (!ctx.authorized.handshake || !ctx.claims.handshake?.jobId)) {
    throw error401('Unauthorized');
  }

  const jobId = viaJobToken ? ctx.$jobPrincipal!.jobId : ctx.claims.handshake!.jobId;
  const prisma = await getPrismaClient();

  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: {
      SubmissionVersion: {
        include: {
          submission: {
            include: {
              submitted_by: true,
              // The workflow, resolved as dbGetWorkflowForSubmission does
              collection: { select: { workflow: true } },
              site: { select: { default_workflow: true } },
            },
          },
        },
      },
    },
  });

  // The handshake token must also declare a running jobId that corresponds to the submission in the path
  if (!job) throw error401('Unauthorized');
  // A job token's type was checked against the row when it verified
  if (!viaJobToken) assertHandshakeBoundToJob(ctx, { id: job.id, job_type: job.job_type });
  if (job.status !== JobStatus.RUNNING) {
    throw error401('Unauthorized');
  }
  if (!job.SubmissionVersion || job.SubmissionVersion.submission.id !== ctx.submission.id) {
    throw error401('Unauthorized');
  }
  if (REFUSED_JOB_TYPES.has(job.job_type)) {
    throw error403(`${job.job_type} jobs cannot set a submission status`);
  }

  // The change is attributed to the user who started the job, never to a user the caller names
  const actingUserId = job.invoked_by_id ?? ctx.$config.api.submissionsServiceAccount.id;

  const body = await ensureJsonBodyFromMethod(args.request, ['PUT'], { config: ctx.$config });
  const { status, userId } = validate(SubmissionStatusUpdateSchema, body);
  if (userId !== undefined && userId !== actingUserId) {
    console.warn('[status] ignoring userId from body', {
      jobId,
      actingIsServiceAccount: actingUserId === ctx.$config.api.submissionsServiceAccount.id,
    });
  }

  // A job token sets only the states it names, whatever the body says
  if (viaJobToken && !tokenStates(jobTokenDetails(ctx), ctx.submission.id).includes(status)) {
    throw error403();
  }

  // The status must be a state of the submission's workflow (collection's, else the site's
  // default, else SIMPLE), and not one that makes the version public.
  const { submission } = job.SubmissionVersion;
  const workflowName = submission.collection?.workflow || submission.site?.default_workflow;
  const workflows = getWorkflows(ctx.$config, registerExtensionWorkflows(extensions));
  const workflow = (workflowName ? workflows[workflowName] : undefined) ?? workflows.SIMPLE;
  if (!Object.prototype.hasOwnProperty.call(workflow.states, status)) {
    throw httpError(400, `status is not a state of the ${workflow.name} workflow`);
  }
  if (isPublishingState(workflow, status)) {
    throw error403(`${status} can only be set by publishing or unpublishing`);
  }

  // Not validated against the current transition: the job sets its target state, which a job
  // token names
  await $updateSubmissionVersion(actingUserId, job.SubmissionVersion.id, {
    status,
    transition: undefined, // clear the transition
    jobId, // record the job.id for posterity (later this should be stashed on the activity)
  });

  // A job can publish or unpublish here without the PUBLISH/UNPUBLISH handlers, so bring the
  // public copy of the submission's assets in line with its versions' statuses.
  await syncSubmissionAssets(
    new StorageBackend(ctx, [KnownBuckets.prv, KnownBuckets.pub]),
    ctx.submission.id,
  );

  const submissionUrl = asSiteSubmissionUrl(ctx.asBaseUrl, ctx.site.name, ctx.submission.id);
  await ctx.sendSlackNotification({
    eventType: SlackEventType.SUBMISSION_STATUS_CHANGED,
    message: `Submission status changed to ${escapeSlackText(status)}`,
    user: { id: actingUserId },
    metadata: {
      status: escapeSlackText(status),
      site: ctx.site.name,
      submissionId: ctx.submission.id,
      submissionVersionId: job.SubmissionVersion.id,
      submissionUrl,
    },
  });

  const dto = await sites.submissions.formatSubmissionDTO(ctx, ctx.submission, extensions);
  return Response.json(dto);
}
