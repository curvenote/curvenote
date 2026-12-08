import type { ReceivedSubmission, ReceivedVersion } from './store.js';

export function latestVersion(submission: ReceivedSubmission): ReceivedVersion | null {
  let latest: ReceivedVersion | null = null;
  for (const version of submission.versions) {
    if (!latest || version.version > latest.version) {
      latest = version;
    }
  }
  return latest;
}
