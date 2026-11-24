export function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function getVersionFiles(version: {
  metadata?: { files?: unknown } | null;
}): Record<string, unknown> {
  return asRecord(version.metadata?.files) ?? {};
}

export function getFileLabel(key: string, value: unknown): string {
  const file = asRecord(value);
  return (
    (typeof file?.filename === 'string' && file.filename) ||
    (typeof file?.name === 'string' && file.name) ||
    key
  );
}

/**
 * The version the work details card and the Files page show: the newest that isn't a draft.
 * `versions` are newest first, as the work layout loads them.
 */
export function latestPublishedVersion<T extends { draft: boolean }>(versions: T[]): T | null {
  return versions.find((v) => !v.draft) ?? null;
}
