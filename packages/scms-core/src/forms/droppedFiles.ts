const SYSTEM_NAME = /^(\..*|~\$.*|__MACOSX|Thumbs\.db|desktop\.ini)$/i;

const GENERATED_FOLDER = /^_/;

const NUMBERED_COPY = /^(.*?)\s?\(\d+\)(\.[^./]+)$/;

export type PickedFile = Pick<File, 'name' | 'webkitRelativePath'> & { relativePath?: string };

type DroppedFile<T extends PickedFile> = { file: T; name: string };

function segmentsOf(file: PickedFile): string[] {
  const path = file.relativePath || file.webkitRelativePath || file.name;
  return path.replace(/^\.?\//, '').split('/');
}

function kept(segments: string[]): boolean {
  if (segments.some((segment) => SYSTEM_NAME.test(segment))) {
    return false;
  }
  return !segments.slice(0, -1).some((folder) => GENERATED_FOLDER.test(folder));
}

function insideOneFolder(paths: string[][]): boolean {
  const [first] = paths;
  return (
    first !== undefined &&
    paths.every((segments) => segments.length > 1 && segments[0] === first[0])
  );
}

function withoutNumberedCopies<T extends PickedFile>(files: DroppedFile<T>[]): DroppedFile<T>[] {
  const names = new Set(files.map(({ name }) => name));
  return files.filter(({ name }) => {
    const copy = name.match(NUMBERED_COPY);
    return !copy || !names.has(`${copy[1]}${copy[2]}`);
  });
}

export function droppedFiles<T extends PickedFile>(files: T[]): DroppedFile<T>[] {
  const found = files
    .map((file) => ({ file, segments: segmentsOf(file) }))
    .filter(({ segments }) => kept(segments));
  const shared = insideOneFolder(found.map(({ segments }) => segments));
  const named = found.map(({ file, segments }) => {
    if (shared) {
      return { file, name: segments.slice(1).join('/') };
    }
    return { file, name: segments.join('/') };
  });
  return withoutNumberedCopies(named);
}
