import chalk from 'chalk';
import type { ISession } from '../session/types.js';
import { postToJournals } from '../utils/api.js';

export async function commitUploads(
  session: ISession,
  data: { cdn: string; cdnKey: string; files: any[] },
) {
  session.log.debug(`📦 Committing uploads - ${data.files.length} items`);
  const resp = await postToJournals(session, `/uploads/commit`, data, { method: 'POST' });

  if (resp.ok) {
    const { message, failed } = (await resp.json()) as {
      message: string;
      failed?: { path: string }[];
    };
    // The server answers 200 even when some copies fail; older servers only say so in the message
    const failedCount =
      failed?.length ?? Number(message.match(/(\d+) files failed to deploy/)?.[1]);
    if (failedCount) {
      session.log.error(`🚨 ${message}`);
      for (const f of failed ?? []) session.log.error(`   ${f.path}`);
      throw new Error(`🤕 Failed to commit uploads: ${failedCount} files failed to deploy`);
    }
    session.log.info(`🚚 Transfer complete`);
    session.log.debug(chalk.bold(chalk.green(`\n${message}\n`)));
    return;
  }

  try {
    session.log.debug(await resp.text());
  } catch (e) {
    session.log.debug('Error received but response has no text.');
  }
  throw new Error(`🤕 Failed to commit uploads: ${resp.status} ${resp.statusText}`);
}
