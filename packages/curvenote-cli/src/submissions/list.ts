import chalk from 'chalk';
import Table from 'cli-table3';
import type { ISession } from '../session/types.js';
import type { MySubmissionsListingDTO, SubmissionsListItemDTO } from '@curvenote/common';
import { formatDate } from './utils.js';
import { getFromJournals } from '../utils/api.js';
import { filterBySubmissionTag } from './tags.js';

function logSubmissionItem(session: ISession, submission: SubmissionsListItemDTO) {
  const table = new Table({
    chars: {
      top: '',
      'top-mid': '',
      'top-left': '',
      'top-right': '',
      bottom: '',
      'bottom-mid': '',
      'bottom-left': '',
      'bottom-right': '',
      left: '',
      'left-mid': '',
      mid: '',
      'mid-mid': '',
      right: '',
      'right-mid': '',
      middle: '  ',
    },
    style: { 'padding-left': 0, 'padding-right': 0 },
  });

  session.log.info(`\n\n${chalk.bold.cyan(submission.title)}`);
  session.log.info(
    chalk.bold(
      `Submitted as a ${chalk.green(submission.kind.name)} to ${chalk.green(
        submission.site_name,
      )} on ${chalk.green(formatDate(submission.date_created))}`,
    ),
  );
  if (submission.description) session.log.info(chalk.grey(submission.description));
  if (submission.authors)
    session.log.info(`Authors: ${chalk.grey(submission.authors.map((a) => a.name).join(', '))}`);

  table.push(
    ['Submission Date', formatDate(submission.date_created)],
    ['Published?', submission.published_version ? 'Yes' : 'No'],
  );

  if (submission.published_version) {
    if (submission.date_published) {
      table.push(['Publication Date', formatDate(submission.date_published)]);
    }
    table.push([
      'Published Version Submitted',
      formatDate(submission.published_version.date_created),
    ]);
  }

  table.push(
    [chalk.grey('Active Version Status'), chalk.grey(submission.status)],
    [chalk.grey('Num Versions'), chalk.grey(submission.num_versions)],
  );

  if (submission.submission_tags?.length) {
    table.push(['Submission Tags', submission.submission_tags.map((t) => t.label).join(', ')]);
  }

  if (submission.last_activity)
    table.push([
      chalk.grey('Date of last activity'),
      chalk.grey(formatDate(submission.last_activity.date)),
    ]);

  session.log.info(table.toString());
}

export async function list(session: ISession, opts: { venue?: string; submissionTag?: string }) {
  if (session.isAnon) {
    throw new Error(
      '⚠️ You must be authenticated for this command. Use `curvenote token set [token]`',
    );
  }

  const { venue } = opts;

  session.log.info(chalk.bold(`📡 Checking your submissions...`));

  if (venue) {
    try {
      await getFromJournals(session, `/sites/${venue}`);
      // TODO check if submissions are allowed from this user
    } catch (err) {
      session.log.error(`${chalk.bold.red(`🤕 venue "${venue}" not found.`)}`);
      process.exit(1);
    }
  }

  const query = venue ? `?site=${encodeURIComponent(venue)}` : '';
  const submissions = (await getFromJournals(
    session,
    `/my/submissions/${query}`,
  )) as MySubmissionsListingDTO;

  if (venue) {
    session.log.info(`📥 You have made ${submissions.items.length} submissions to "${venue}".`);
  } else if (!submissions.items.length) {
    session.log.info(`🫙 You have no submissions.`);
    return;
  } else {
    session.log.info(`📥 You have ${submissions.items.length} submissions.`);
  }

  if (opts.submissionTag) {
    submissions.items = filterBySubmissionTag(submissions.items, opts.submissionTag);
    session.log.info(
      `🏷️  ${submissions.items.length} with the submission tag "${opts.submissionTag}".`,
    );
  }

  submissions.items.forEach((item: SubmissionsListItemDTO) => {
    logSubmissionItem(session, item);
  });
}
