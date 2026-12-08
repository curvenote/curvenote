import type { SenderStore, SentSubmission } from './store.js';

export function createMemorySenderStore(): SenderStore {
  const submissions = new Map<string, SentSubmission>();
  const messageIds = new Set<string>();
  return {
    find: async (aRef) => structuredClone(submissions.get(aRef) ?? null),
    save: async (submission) => {
      submissions.set(submission.aRef, structuredClone(submission));
    },
    recordMessage: async (message) => {
      if (messageIds.has(message.id)) {
        return false;
      }
      messageIds.add(message.id);
      return true;
    },
  };
}
