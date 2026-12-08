import {
  canBeManuscript,
  FIGURE_NAME,
  FORMATS,
  MANUSCRIPT_NAME,
  mediaTypeOf,
  SUPPLEMENTARY_NAME,
  wordsOfName,
  type Looks,
  type RoleFile,
} from './fileFormats.js';
import { fileKind } from './files.js';
import { LEAVE_OUT_SLOT, type FileRole, type FilesStepConfig } from './schema.js';

type GuessedRole = FileRole | 'other';

const ROLES: Record<Looks, GuessedRole> = {
  document: 'supplementary',
  image: 'figure',
  table: 'supplementary',
  video: 'supplementary',
  data: 'supplementary',
  other: 'other',
};

type Described = { file: RoleFile; looks: Looks; words: string };

function looksOf(type: string): Looks {
  const format = Object.values(FORMATS).find((known) => known.type === type);
  if (format) {
    return format.looks;
  }
  const kind = fileKind(type);
  if (kind === 'file') {
    return 'other';
  }
  return kind;
}

function looksOfFile(file: RoleFile): Looks {
  const looks = looksOf(mediaTypeOf(file));
  if (looks !== 'other' || !file.type) {
    return looks;
  }
  return looksOf(mediaTypeOf({ ...file, type: '' }));
}

function described(file: RoleFile): Described {
  return { file, looks: looksOfFile(file), words: wordsOfName(file.name) };
}

function namedSupplementary({ words }: Described): boolean {
  return SUPPLEMENTARY_NAME.test(words);
}

function figurePdf(file: Described): boolean {
  if (mediaTypeOf(file.file) !== 'application/pdf' || namedSupplementary(file)) {
    return false;
  }
  return FIGURE_NAME.test(file.words) && !MANUSCRIPT_NAME.test(file.words);
}

function largest(files: Described[]): Described | undefined {
  let best: Described | undefined;
  for (const file of files) {
    if (!best || file.file.size > best.file.size) {
      best = file;
    }
  }
  return best;
}

function manuscriptOf(files: Described[]): Described | undefined {
  const documents = files.filter((file) => canBeManuscript(file.file));
  const unmarked = documents.filter((file) => !namedSupplementary(file) && !figurePdf(file));
  let candidates = documents;
  if (unmarked.length > 0) {
    candidates = unmarked;
  }
  const named = largest(candidates.filter(({ words }) => MANUSCRIPT_NAME.test(words)));
  return named ?? largest(candidates);
}

function guessOther(file: Described): GuessedRole {
  if (namedSupplementary(file)) {
    return 'supplementary';
  }
  if (figurePdf(file)) {
    return 'figure';
  }
  return ROLES[file.looks];
}

type GuessOptions = { manuscriptTaken: boolean };

export function guessFileRoles(
  files: RoleFile[],
  { manuscriptTaken }: GuessOptions,
): GuessedRole[] {
  const all = files.map(described);
  const manuscript = manuscriptTaken ? undefined : manuscriptOf(all);
  return all.map((file) => {
    if (file === manuscript) {
      return 'manuscript';
    }
    return guessOther(file);
  });
}

export function slotOfRole(step: FilesStepConfig, role: GuessedRole): string | undefined {
  if (role === 'other') {
    return LEAVE_OUT_SLOT;
  }
  return step.slots.find((slot) => slot.role === role)?.slot;
}
