import { WORK_VERSION_DOCX_MIME, workContainsMyst } from '@curvenote/scms-core';
import { asRecord, getVersionFiles } from './versionFiles';

/** A kind of content a work version holds, shown once however many files it has. */
export type WorkVersionContentKind =
  'myst' | 'pdf' | 'docx' | 'image' | 'video' | 'spreadsheet' | 'notebook' | 'zip' | 'other';

export type WorkVersionContentKindCount = { kind: WorkVersionContentKind; count: number };

/** Display order of the kinds. */
const KIND_ORDER: WorkVersionContentKind[] = [
  'myst',
  'pdf',
  'docx',
  'image',
  'video',
  'spreadsheet',
  'notebook',
  'zip',
  'other',
];

const SPREADSHEET_MIMES = new Set([
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.spreadsheet',
  'text/csv',
]);

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'tif', 'tiff'];

const VIDEO_EXTENSIONS = ['mp4', 'mov', 'avi', 'wmv', 'webm', 'mkv', 'm4v'];

const ZIP_MIMES = new Set(['application/zip', 'application/x-zip-compressed']);

function extension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1);
}

/** The kind of one `metadata.files` entry, by MIME type and then by file extension. */
export function fileKind(value: unknown): WorkVersionContentKind | null {
  const entry = asRecord(value);
  if (!entry) return null;
  const type = typeof entry.type === 'string' ? entry.type.toLowerCase() : '';
  const ext = extension(String(entry.name ?? entry.path ?? '').toLowerCase());
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (type === WORK_VERSION_DOCX_MIME || ext === 'docx') return 'docx';
  if (type === 'application/x-ipynb+json' || ext === 'ipynb') return 'notebook';
  if (SPREADSHEET_MIMES.has(type) || ['xls', 'xlsx', 'ods', 'csv'].includes(ext)) {
    return 'spreadsheet';
  }
  if (ZIP_MIMES.has(type) || ext === 'zip') return 'zip';
  if (type.startsWith('image/') || IMAGE_EXTENSIONS.includes(ext)) return 'image';
  if (type.startsWith('video/') || VIDEO_EXTENSIONS.includes(ext)) return 'video';
  return 'other';
}

/** Export formats of a web package whose kind the format alone decides. */
const EXPORT_FORMAT_KINDS: Record<string, WorkVersionContentKind> = {
  pdf: 'pdf',
  docx: 'docx',
  meca: 'zip',
};

/**
 * The kind of a file a web package exports: by its export format where that settles it (a MECA
 * archive is a zip, whatever its name), otherwise by its file name.
 */
export function exportKind(file: { filename: string; format?: string }): WorkVersionContentKind {
  return (
    EXPORT_FORMAT_KINDS[file.format?.toLowerCase() ?? ''] ??
    fileKind({ name: file.filename }) ??
    'other'
  );
}

/**
 * The kinds of content in a work version, for the icon group on the work details page:
 * a Curvenote web package when the version contains MyST, and the uploaded files in `metadata.files`
 * grouped by kind.
 */
export function getWorkVersionContentKinds(version: {
  cdn?: string | null;
  cdn_key?: string | null;
  contains?: string[] | null;
  metadata?: unknown;
}): WorkVersionContentKindCount[] {
  const counts = new Map<WorkVersionContentKind, number>();
  if (workContainsMyst(version)) counts.set('myst', 1);
  const files = getVersionFiles({ metadata: asRecord(version.metadata) });
  for (const value of Object.values(files)) {
    const kind = fileKind(value);
    if (kind) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return KIND_ORDER.filter((kind) => counts.has(kind)).map((kind) => ({
    kind,
    count: counts.get(kind)!,
  }));
}
