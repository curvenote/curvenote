import { appendFileSync } from 'node:fs';

/**
 * Route coverage: the persona sweep and the UI tests note each request they make here, one JSON
 * line each, when ROUTE_COVERAGE_LOG names a file, so the lines can be matched to the app's
 * routes. Nothing is written when the variable is unset.
 */
export type RouteRequest = {
  source: 'persona' | 'ui';
  method: string;
  /** The URL as requested; only its path and query are used. */
  url: string;
  /** The form's intent field, for a request that sent one. */
  intent?: string;
  /**
   * The response's status and redirect, where the source knows them. An intent or a query param
   * counts as covered only for a request the route didn't refuse.
   */
  status?: number;
  location?: string;
};

export function logRouteRequest(request: RouteRequest) {
  const file = process.env.ROUTE_COVERAGE_LOG;
  if (!file) return;
  try {
    appendFileSync(file, `${JSON.stringify(request)}\n`);
  } catch {
    // Coverage is a report: a log that can't be written never fails a test.
  }
}

/** The intent field of a urlencoded or multipart form body, if it has one. */
export function intentFromBody(body: string | undefined, contentType: string | undefined) {
  if (!body) return undefined;
  if (contentType?.includes('application/x-www-form-urlencoded')) {
    return new URLSearchParams(body).get('intent') ?? undefined;
  }
  if (contentType?.includes('multipart/form-data')) {
    return /name="intent"\r?\n\r?\n([^\r\n]*)/.exec(body)?.[1];
  }
  if (contentType?.includes('application/json')) {
    try {
      const intent = JSON.parse(body)?.intent;
      return typeof intent === 'string' ? intent : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}
