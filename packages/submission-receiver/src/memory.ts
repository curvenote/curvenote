import type { OutboxMessage, ReceivedSubmission, ReceiverStore } from './store.js';

export function createMemoryReceiverStore(): ReceiverStore {
  const submissions = new Map<string, ReceivedSubmission>();
  let entries: OutboxMessage[] = [];

  function all(): ReceivedSubmission[] {
    return [...submissions.values()];
  }

  function byKey(key: string) {
    for (const submission of all()) {
      const version = submission.versions.find((item) => item.idempotencyKey === key);
      if (version) {
        return { submission, version };
      }
    }
    return null;
  }

  function byARef(peerOrigin: string, aRef: string) {
    return all().find((item) => item.peerOrigin === peerOrigin && item.aRef === aRef) ?? null;
  }

  return {
    findByBId: async (bId) => structuredClone(submissions.get(bId) ?? null),
    findByARef: async (peerOrigin, aRef) => structuredClone(byARef(peerOrigin, aRef)),
    findByKey: async (key) => structuredClone(byKey(key)),
    addVersion: async (head, version) => {
      if (byKey(version.idempotencyKey)) {
        return false;
      }
      const existing = byARef(head.peerOrigin, head.aRef);
      if (existing && existing.bId !== head.bId) {
        return false;
      }
      if (existing?.versions.some((item) => item.version === version.version)) {
        return false;
      }
      const target = existing ?? { ...head, versions: [] };
      target.versions.push(structuredClone(version));
      submissions.set(target.bId, target);
      return true;
    },
    updateVersion: async (bId, version) => {
      const submission = submissions.get(bId);
      if (!submission) {
        return;
      }
      submission.versions = submission.versions.map((item) =>
        item.version === version.version ? structuredClone(version) : item,
      );
    },
    claimFiles: async (bId, number) => {
      const version = submissions.get(bId)?.versions.find((item) => item.version === number);
      if (version?.filesState !== 'waiting') {
        return false;
      }
      version.filesState = 'fetching';
      return true;
    },
    settleFiles: async (bId, number, state) => {
      const version = submissions.get(bId)?.versions.find((item) => item.version === number);
      if (version?.filesState !== 'waiting' && version?.filesState !== 'fetching') {
        return false;
      }
      version.filesState = state;
      return true;
    },
    releaseFiles: async (bId, number) => {
      const version = submissions.get(bId)?.versions.find((item) => item.version === number);
      if (version?.filesState === 'fetching') {
        version.filesState = 'waiting';
      }
    },
    enqueue: async (message, { peerOrigin, dueAt }) => {
      const sameVersion = entries.filter(
        (item) => item.message.bId === message.bId && item.message.version === message.version,
      );
      const entry: OutboxMessage = {
        message: { ...message, seq: sameVersion.length + 1 },
        peerOrigin,
        state: 'pending',
        attempts: 0,
        dueAt,
      };
      entries.push(entry);
      return structuredClone(entry);
    },
    claimDue: async (now) => {
      const due = entries.filter((item) => item.state === 'pending' && item.dueAt <= now);
      for (const item of due) {
        item.state = 'sending';
      }
      return structuredClone(due);
    },
    updateEntry: async (entry) => {
      entries = entries.map((item) =>
        item.message.id === entry.message.id ? structuredClone(entry) : item,
      );
    },
    outbox: async () => structuredClone(entries),
    messagesFor: async (bId, version) =>
      structuredClone(
        entries
          .map((item) => item.message)
          .filter((message) => message.bId === bId && message.version === version)
          .sort((first, second) => first.seq - second.seq),
      ),
  };
}
