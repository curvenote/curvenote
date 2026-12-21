import { cn } from '@curvenote/scms-core';

/** Max content width for /app/works/:workId/* pages (details, checks, users, upload, etc.). */
export const WORK_ROUTE_CONTENT_CLASS = cn('w-full max-w-5xl');

export const WORK_ROUTE_WIDE_CONTENT_CLASS = cn('w-full max-w-7xl');

export type WideWorkContentHandle = { wideWorkContent: (loaderData: unknown) => boolean };

type RouteMatch = { handle: unknown; loaderData: unknown };

function isWideWorkContentHandle(handle: unknown): handle is WideWorkContentHandle {
  return (
    typeof handle === 'object' &&
    handle !== null &&
    'wideWorkContent' in handle &&
    typeof handle.wideWorkContent === 'function'
  );
}

export function workContentClass(matches: RouteMatch[]): string {
  const wide = matches.some(
    ({ handle, loaderData }) =>
      isWideWorkContentHandle(handle) && handle.wideWorkContent(loaderData),
  );
  if (wide) {
    return WORK_ROUTE_WIDE_CONTENT_CLASS;
  }
  return WORK_ROUTE_CONTENT_CLASS;
}
