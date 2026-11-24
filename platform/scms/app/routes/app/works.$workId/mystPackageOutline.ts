import type { CurvenoteSiteManifest } from '@curvenote/cdn';

/** A page of the package; `notebook` when its source is a Jupyter notebook. */
type MystPackagePage = { title: string; level: number; notebook?: true };

/** A file the package offers for download, by name only: never its (signed) URL. */
type MystPackageFile = { filename: string; format?: string };

export type MystPackageOutline = {
  pages: MystPackagePage[];
  files: MystPackageFile[];
  /** The package's first page (shown as its abstract) comes from a Jupyter notebook. */
  indexNotebook?: true;
};

export type MystPackageResponse = MystPackageOutline | { error: string };

type TocEntry = { file?: unknown; children?: unknown };

/** The table of contents in reading order, each entry with its source file if it has one. */
function flattenToc(toc: unknown): (string | undefined)[] {
  if (!Array.isArray(toc)) return [];
  return toc.flatMap((entry: TocEntry) => [
    typeof entry?.file === 'string' ? entry.file : undefined,
    ...flattenToc(entry?.children),
  ]);
}

function isNotebook(file: string | undefined) {
  return !!file && file.toLowerCase().endsWith('.ipynb');
}

export function mystPackageOutline(config: CurvenoteSiteManifest): MystPackageOutline {
  const project = config.projects?.[0];
  const pages = project?.pages ?? [];

  // The toc lists the index first, then the pages in the same order as `pages`. Only trust
  // that pairing when the counts agree.
  const [indexFile, ...pageFiles] = flattenToc((project as { toc?: unknown } | undefined)?.toc);
  const pageFileAt = pageFiles.length === pages.length ? pageFiles : [];

  const files = new Map<string, MystPackageFile>();
  for (const item of [...(project?.exports ?? []), ...(project?.downloads ?? [])]) {
    const filename = 'filename' in item ? item.filename : undefined;
    if (typeof filename !== 'string' || !filename || files.has(filename)) continue;
    const format = 'format' in item && typeof item.format === 'string' ? item.format : undefined;
    files.set(filename, format ? { filename, format } : { filename });
  }

  return {
    pages: pages.map(({ title, level }, index) =>
      isNotebook(pageFileAt[index]) ? { title, level, notebook: true } : { title, level },
    ),
    files: [...files.values()],
    ...(isNotebook(indexFile) ? { indexNotebook: true as const } : {}),
  };
}
