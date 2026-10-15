import type { CurvenoteSiteManifest } from '@curvenote/cdn';

type MystPackagePage = { title: string; level: number };

export type MystPackageOutline = { pages: MystPackagePage[] };

export type MystPackageResponse = MystPackageOutline | { error: string };

export function mystPackageOutline(config: CurvenoteSiteManifest): MystPackageOutline {
  const pages = config.projects?.[0]?.pages ?? [];
  return { pages: pages.map(({ title, level }) => ({ title, level })) };
}
