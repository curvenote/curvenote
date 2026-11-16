import type { ISession } from '../session/types.js';
import { keyFromTransferFile } from './utils.transfer.js';
import { confirmOrExit, writeJsonLogs } from '../utils/utils.js';
import chalk from 'chalk';
import { postNewCliCheckJob, patchUpdateCliCheckJob } from './utils.js';
import {
  confirmUpdateToExistingSubmission,
  updateExistingSubmission,
  createNewSubmission,
  checkForSubmissionKeyInUse as checkIfWorkKeyIsInUseOnAnySubmissionOnThisSite,
  determineCollectionAndKind,
  collectionMoniker,
  getAllSubmissionsThatICanSeeUsingKey,
  getSubmissionToUpdate,
  checkVenueSubmitAccess,
  getVenueCollections,
} from './submit.utils.js';
import { submissionRuleChecks } from '@curvenote/check-implementations';
import type { CompiledCheckResults } from '../check/index.js';
import { logCheckReport, runChecks } from '../check/index.js';
import path from 'node:path';
import fs from 'node:fs';
import { prepareChecksForSubmission } from './check.js';
import {
  checkMyWorkAccess,
  exitOnInvalidKeyOption,
  performCleanRebuild,
  promptForNewKey,
  uploadAndGetCdnKey,
  workDoiFromConfig,
  workKeyFromConfig,
  writeKeyToConfig,
} from '../works/utils.js';
import type {
  CollectionDTO,
  SubmissionKindDTO,
  SubmissionsListItemDTO,
  WorkDTO,
} from '@curvenote/common';
import type { SubmitLog, SubmitOpts } from './types.js';
import { addSourceToLogs } from '../logs/index.js';
import { checkVenueExists, ensureVenue } from '../sites/utils.js';
import { resolveExistingWork } from '../works/resolveExistingWork.js';
import { getFromJournals } from '../utils/api.js';
import { applySubmissionTags } from './tags.js';

export async function submit(session: ISession, venue: string, opts?: SubmitOpts) {
  const submitLog: SubmitLog = {
    input: {
      venue,
      opts,
    },
  };
  if (session.isAnon) {
    throw new Error(
      '⛔️ You must be authenticated for this command. Use `curvenote token set [token]`',
    );
  }

  // TODO upload preflight checks
  // TODO check the venue allows for submissions & updates to the submission
  // TODO check user has permission to submit /  update a submission

  venue = await ensureVenue(session, venue, opts);
  await checkVenueExists(session, venue);
  await checkVenueSubmitAccess(session, venue);
  const collections = await getVenueCollections(session, venue);

  // Determine Work key
  let inputKey = workKeyFromConfig(session);
  // Deprecation step to handle old transfer.yml files
  inputKey = (await keyFromTransferFile(session, venue, inputKey, opts)) ?? inputKey;
  if (!inputKey) {
    inputKey = await promptForNewKey(session, opts);
    await writeKeyToConfig(session, inputKey);
  }
  exitOnInvalidKeyOption(session, inputKey);

  // Key should not change after this point
  const key = inputKey;
  submitLog.key = key;
  session.log.info(`📍 Submitting using key: ${chalk.bold(key)}`);
  const lookupMode = opts?.key ?? 'id';
  const doi = workDoiFromConfig(session);

  await addSourceToLogs(submitLog);

  let existing: SubmissionsListItemDTO | undefined;
  let existingWork: WorkDTO | undefined;
  // Only check for submissions to update if we are not creating a new draft
  if (!opts?.draft && !opts?.new) {
    session.log.info(`📡 Checking submission status...`);
    if (lookupMode === 'id') {
      const allExisting = await getAllSubmissionsThatICanSeeUsingKey(session, venue, key, {
        includeDrafts: true,
      });

      const isEmpty = !allExisting || allExisting.length === 0;
      if (isEmpty) {
        // check if the work key is in use on any submission on this site just to give a better error message
        const alreadySubmittedToThisSite = await checkIfWorkKeyIsInUseOnAnySubmissionOnThisSite(
          session,
          venue,
          key,
        );
        if (alreadySubmittedToThisSite) {
          session.log.error(
            `⛔️ This work has already been submitted to "${venue}", but you don't have permission to access that submission.`,
          );
          session.log.info(
            'If you still want to make a new submission, you may explicitly add flag "--new"',
          );
          process.exit(1);
        } else {
          session.log.info(`🔍 No existing submission found at "${venue}" using the key "${key}"`);
        }

        // Before anyting, am I able to do something with the work?
        const { owned, taken } = await checkMyWorkAccess(session, key);
        if (!owned && taken) {
          session.log.error(
            `⛔️ This work exists but you don't have permission submit it to a site.`,
          );
          process.exit(1);
        }
      } else {
        existing = await getSubmissionToUpdate(session, allExisting);
        session.log.info(
          `🔍 Found an existing submission using this key, the existing submission will be updated.`,
        );
      }
    } else {
      existingWork = await resolveExistingWork(session, {
        mode: 'doi',
        doi,
        fallbackCreateKey: key,
        yes: opts?.yes,
        forceNew: opts?.new,
        contextLabel: 'submit',
      });
      if (existingWork) {
        const mine = await getFromJournals(
          session,
          `/my/submissions/?work_id=${encodeURIComponent(existingWork.id)}&site=${encodeURIComponent(
            venue,
          )}`,
        );
        const allExisting = (mine?.items ?? []) as SubmissionsListItemDTO[];
        existing = await getSubmissionToUpdate(session, allExisting);
      }
    }
  }

  //
  // Options, checks and prompts
  //
  let kind: SubmissionKindDTO | undefined;
  let collection: CollectionDTO | undefined;
  if (existing) {
    const confirmed = await confirmUpdateToExistingSubmission(
      session,
      venue,
      collections,
      existing,
      key,
      opts,
    );
    kind = confirmed.kind;
    collection = confirmed.collection;
  } else {
    //
    // NEW SUBMISSIONS
    //
    session.log.debug('Making a new submission...');
    const determined = await determineCollectionAndKind(session, venue, collections, opts);
    kind = determined.kind;
    collection = determined.collection;

    session.log.info(`📚 Submitting a "${kind?.name}" to the "${collectionMoniker(collection)}"`);

    if (opts?.draft)
      session.log.info(
        `📝 ${chalk.bold.yellow(
          `Making a draft submission, this will not be processed by "${venue}".`,
        )}`,
      );

    await confirmOrExit(
      opts?.draft
        ? `Submit your draft to "${venue}" based on the contents of your local folder?`
        : `Start a new submission to "${venue}" based on the contents of your local folder?`,
      opts,
    );
  }

  const checks = prepareChecksForSubmission(session, venue, kind);
  //
  // Process local folder and upload stuff
  //
  if (opts?.skipRebuild) {
    session.log.info(
      chalk.bold.yellow(
        '\n⚠️  SKIPPING REBUILD - Using existing build artifacts from _build directory\n',
      ),
    );
    // Validate that build artifacts exist
    const sitePath = path.join(session.buildPath(), 'site');
    const configPath = path.join(sitePath, 'config.json');
    if (!fs.existsSync(sitePath) || !fs.existsSync(configPath)) {
      session.log.error(
        chalk.bold.red(`\n⛔️ Cannot skip rebuild - no existing build found at "${sitePath}"\n`),
      );
      session.log.info(
        'Please run without --skip-rebuild to build your work first, or run "curvenote build --all" separately.',
      );
      process.exit(1);
    }
    session.log.info(`✅ Existing build validated at ${sitePath}`);
  } else {
    await performCleanRebuild(session, opts);
    session.log.info('🪩  Successfully built your work!');
  }

  //
  // run checks
  //
  let report: CompiledCheckResults | undefined;
  if (checks && checks.length > 0) {
    session.log.info(`🕵️‍♀️  Running checks...`);
    report = await runChecks(session, checks, submissionRuleChecks);
    const reportFilename = path.join(session.buildPath(), 'site', 'checks.json');
    session.log.debug(`💼 adding check report to ${reportFilename} for upload...`);
    fs.writeFileSync(reportFilename, JSON.stringify({ venue, kind, report }, null, 2));
    logCheckReport(session, report, false);
    session.log.info(`🏁 Checks completed`);
  }

  if (!opts?.draft) {
    await confirmOrExit(
      checks
        ? `Build and submission checks completed, are you happy to proceed with submission to "${venue}"?`
        : `Build completed, are you happy to proceed with submission to "${venue}"?`,
      opts,
    );
  }

  //
  // Create a job to track the build and checks
  //
  session.log.info(`⛴  OK! Starting the submission process...`);
  let job = await postNewCliCheckJob(
    session,
    {
      site: venue,
      collection,
      kind,
      source: submitLog.source ?? {},
      key,
    },
    {
      checks: {
        venue,
        kind,
        report,
      },
    },
  );

  try {
    job = await patchUpdateCliCheckJob(session, job.id, 'RUNNING', 'Uploading work files to cdn', {
      ...job.results,
    });

    const cdn = opts?.draft ? session.config.tempCdnUrl : session.config.privateCdnUrl;
    const cdnKey = await uploadAndGetCdnKey(session, cdn, opts);
    session.log.info(`🚀 ${chalk.bold.green(`Content uploaded with key ${cdnKey}`)}.`);
    job = await patchUpdateCliCheckJob(
      session,
      job.id,
      'RUNNING',
      'Creating new work and submission entry',
      {
        ...job.results,
        cdnKey,
      },
    );

    const buildUrl = `${session.config.adminUrl}/build/${job.id}`;
    session.log.info(`🤖 created a job to track this build: ${buildUrl}`);

    //
    // Create work and submission
    //
    if (existing) {
      await updateExistingSubmission(session, submitLog, venue, cdnKey, existing, job.id, opts);
    } else {
      if (opts?.draft) {
        session.log.info(`${chalk.bold(`🖐  Making a draft submission`)}`);
      } else {
        session.log.info(`✨ Making a new submission`);
      }
      if (!kind) {
        session.log.error('🚨 No submission kind found.');
        process.exit(1);
      }
      await createNewSubmission(
        session,
        submitLog,
        venue,
        collection,
        kind,
        cdn,
        cdnKey,
        job.id,
        key,
        opts,
        existingWork,
      );
    }
    session.log.debug(`generating a build artifact for the submission...`);

    if (
      !submitLog.work?.id ||
      !submitLog.workVersion?.id ||
      !submitLog.submission?.id ||
      !submitLog.submissionVersion?.id
    ) {
      // This is just a safety net - it will not be encountered unless we change
      // implementation of create/update submission functions or change the shape
      // of successful API responses.
      throw new Error(`work/submission ids not found from submission response`);
    }
    job = await patchUpdateCliCheckJob(session, job.id, 'COMPLETED', 'Submission completed', {
      ...job.results,
      submissionId: submitLog.submission?.id,
      submissionVersionId: submitLog.submissionVersion?.id,
      workId: submitLog.work?.id,
      workVersionId: submitLog.workVersion?.id,
    });

    submitLog.venue = venue;
    submitLog.kind = kind;
    submitLog.report = report;
    submitLog.job = job;
    submitLog.buildUrl = buildUrl;
    session.log.info(chalk.bold.green(`🔗 build report url: ${buildUrl}`));
    writeJsonLogs(session, 'curvenote.submit.json', submitLog);
  } catch (err: any) {
    await patchUpdateCliCheckJob(session, job.id, 'FAILED', 'Submission from CLI failed', {
      ...job.results,
      error: err.message,
    });
    session.log.error(`📣 ${chalk.bold.red(err.message)}`);
    session.log.info('📨 Please contact support@curvenote.com');
    writeJsonLogs(session, 'curvenote.submit.json', submitLog);
    process.exit(1);
  }
  if (opts?.submissionTags !== undefined && submitLog.submission?.id) {
    await applySubmissionTags(session, {
      venue,
      submissionId: submitLog.submission.id,
      tags: opts.submissionTags,
    });
  }
}
