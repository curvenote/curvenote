import type { ReceiverDeps } from './receiver.js';

export async function inTransaction<T>(
  deps: ReceiverDeps,
  work: (scoped: ReceiverDeps) => Promise<T>,
): Promise<T> {
  if (!deps.transaction) {
    return work(deps);
  }
  return deps.transaction((unit) =>
    work({ ...deps, store: { ...deps.store, ...unit.store }, workflow: unit.workflow }),
  );
}
