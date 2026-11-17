export type ReplacesWorkMenuHandle = { replacesWorkMenu: (loaderData: unknown) => boolean };

type RouteMatch = { handle: unknown; loaderData: unknown };

function hasReplacesWorkMenu(handle: unknown): handle is ReplacesWorkMenuHandle {
  return (
    typeof handle === 'object' &&
    handle !== null &&
    'replacesWorkMenu' in handle &&
    typeof handle.replacesWorkMenu === 'function'
  );
}

export function replacesWorkMenu(matches: RouteMatch[]): boolean {
  return matches.some(
    ({ handle, loaderData }) => hasReplacesWorkMenu(handle) && handle.replacesWorkMenu(loaderData),
  );
}
