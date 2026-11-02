import type { Workflow, ClientExtension } from '@curvenote/scms-core';
import { getWorkflow, getWorkflows, registerExtensionWorkflows } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../backend/prisma.server.js';
import type { SiteContext } from '../backend/context.site.server.js';
import { getAppExtensions } from '../extensions/registry.server.js';

/**
 * Resolves a workflow using extension definitions registered at app bootstrap.
 */
export function getConfiguredWorkflow(ctx: SiteContext, workflowName: string): Workflow {
  return getWorkflow(ctx.$config, registerExtensionWorkflows(getAppExtensions()), workflowName);
}

/**
 * Given the submission ID, we need to determine the workflow in use based on the collection.
 * And then that return that workflow object.
 *
 * @param submissionId
 */
export async function dbGetWorkflowForSubmission(
  ctx: SiteContext,
  submissionId: string,
  extensions: ClientExtension[],
): Promise<Workflow> {
  const prisma = await getPrismaClient();
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: {
      collection: { select: { workflow: true } },
      site: { select: { default_workflow: true } },
    },
  });

  if (!submission) {
    throw new Error(`Submission ${submissionId} not found`);
  }

  // Get the workflow type from the collection, or fall back to the site's default workflow
  const workflowType = submission.collection?.workflow || submission.site.default_workflow;
  return workflowOrSimple(ctx, workflowType, extensions);
}

export async function dbGetWorkflowForCollection(
  ctx: SiteContext,
  collectionId: string,
  extensions: ClientExtension[],
): Promise<Workflow> {
  const prisma = await getPrismaClient();
  const collection = await prisma.collection.findUniqueOrThrow({
    where: { id: collectionId },
    select: { workflow: true, site: { select: { default_workflow: true } } },
  });
  return workflowOrSimple(ctx, collection.workflow || collection.site.default_workflow, extensions);
}

function workflowOrSimple(
  ctx: SiteContext,
  workflowType: string,
  extensions: ClientExtension[],
): Workflow {
  const workflows = getWorkflows(ctx.$config, registerExtensionWorkflows(extensions));
  return workflows[workflowType] ?? workflows.SIMPLE;
}
