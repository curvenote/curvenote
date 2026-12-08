import type { Transport } from './token.js';

const RETRY_WAITS_MS = [1_000, 5_000, 30_000, 120_000] as const;

export function retryDelay(attempts: number): number | null {
  if (attempts < 1) {
    return null;
  }
  return RETRY_WAITS_MS[attempts - 1] ?? null;
}

export async function trySend(transport: Transport, request: Request): Promise<Response | null> {
  try {
    return await transport(request);
  } catch {
    return null;
  }
}
