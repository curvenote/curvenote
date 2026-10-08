import { z } from 'zod';

const CONFIG_PATH = 'app.extensions.sites.doiService';

function carriesMoreThanOriginAndPath(url: string) {
  try {
    const { username, password, search, hash } = new URL(url);
    return Boolean(username || password || search || hash);
  } catch {
    return false;
  }
}

const DoiServiceConfigSchema = z.object({
  url: z
    .httpUrl()
    .refine((url) => !carriesMoreThanOriginAndPath(url), {
      message: 'must not carry a username, password, query or fragment',
    })
    .transform((url) => url.replace(/\/$/, '')),
  token: z.string().min(1),
});

export type DoiServiceConfig = z.output<typeof DoiServiceConfigSchema> & { origin: string };

function fieldOf(issue: z.core.$ZodIssue) {
  return [CONFIG_PATH, ...issue.path].join('.');
}

function valueAt(input: unknown, path: PropertyKey[]) {
  return path.reduce<unknown>(
    (value, key) => (value as Record<PropertyKey, unknown>)?.[key],
    input,
  );
}

function describeIssue(doiService: unknown, issue: z.core.$ZodIssue) {
  const field = fieldOf(issue);
  const value = valueAt(doiService, issue.path);
  if (value === undefined || value === null || value === '') {
    return `${field} is not set`;
  }
  if (issue.code === 'custom') {
    return `${field} ${issue.message}`;
  }
  if (issue.path[0] === 'url') {
    return `${field} is not a valid http(s) URL`;
  }
  return `${field} is invalid`;
}

export function doiServiceConfigIssues(doiService: unknown): string[] {
  const parsed = DoiServiceConfigSchema.safeParse(doiService);
  return parsed.success ? [] : parsed.error.issues.map((issue) => describeIssue(doiService, issue));
}

export function doiServiceFromConfig(config: AppConfig): DoiServiceConfig {
  const parsed = DoiServiceConfigSchema.safeParse(config.app?.extensions?.sites?.doiService);
  if (!parsed.success) {
    const fields = parsed.error.issues
      .map((issue) =>
        issue.code === 'custom' ? `${fieldOf(issue)} (${issue.message})` : fieldOf(issue),
      )
      .join(', ');
    throw new Error(`DOI service config is missing or invalid: ${fields}`);
  }
  return { ...parsed.data, origin: new URL(config.api.url).hostname };
}
