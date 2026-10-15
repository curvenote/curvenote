import type { MystPackageResponse } from './mystPackageOutline';

export function shouldLoadMystPackage(
  openValue: string,
  fetcherState: 'idle' | 'loading' | 'submitting',
  result: MystPackageResponse | undefined,
): boolean {
  if (!openValue || fetcherState !== 'idle') {
    return false;
  }
  return result === undefined || 'error' in result;
}
