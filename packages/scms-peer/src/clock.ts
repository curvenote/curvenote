export type Clock = { now(): number };

export type ManualClock = Clock & { advance(ms: number): void };

export function createManualClock(start: number): ManualClock {
  let current = start;
  return {
    now: () => current,
    advance: (ms) => {
      current += ms;
    },
  };
}
