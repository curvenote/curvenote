import type { ReceiverStore } from '@curvenote/submission-receiver';
import { claimDueOut, enqueueOut, listOut, messagesOut, updateOutEntry } from './outbox.server.js';
import type { ReceivingSite } from './records.server.js';
import {
  claimReceivedFiles,
  findReceivedByARef,
  findReceivedByBId,
  findReceivedByKey,
  releaseReceivedFiles,
  settleReceivedFiles,
} from './submissions.server.js';
import { addReceivedVersion, updateReceivedVersion } from './versions.server.js';

export function createDbReceiverStore(site: ReceivingSite): ReceiverStore {
  return {
    findByBId: findReceivedByBId,
    findByARef: findReceivedByARef,
    findByKey: findReceivedByKey,
    addVersion: (head, version) => addReceivedVersion({ site, head, version }),
    updateVersion: updateReceivedVersion,
    claimFiles: claimReceivedFiles,
    releaseFiles: releaseReceivedFiles,
    settleFiles: (bId, version, state) => settleReceivedFiles({ bId, version, state }),
    enqueue: enqueueOut,
    claimDue: claimDueOut,
    updateEntry: updateOutEntry,
    outbox: listOut,
    messagesFor: messagesOut,
  };
}
