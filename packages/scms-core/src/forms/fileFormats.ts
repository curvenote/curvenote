import { isPreviewCandidate } from '../utils/manuscriptFormats.js';

export type Looks = 'document' | 'image' | 'table' | 'video' | 'data' | 'other';

type Format = { type: string; looks: Looks };

export type RoleFile = { name: string; type: string; size: number };

export const FORMATS: Record<string, Format> = {
  pdf: { type: 'application/pdf', looks: 'document' },
  doc: { type: 'application/msword', looks: 'document' },
  docx: {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    looks: 'document',
  },
  odt: { type: 'application/vnd.oasis.opendocument.text', looks: 'document' },
  tex: { type: 'application/x-tex', looks: 'document' },
  md: { type: 'text/markdown', looks: 'document' },
  png: { type: 'image/png', looks: 'image' },
  jpg: { type: 'image/jpeg', looks: 'image' },
  jpeg: { type: 'image/jpeg', looks: 'image' },
  gif: { type: 'image/gif', looks: 'image' },
  tif: { type: 'image/tiff', looks: 'image' },
  tiff: { type: 'image/tiff', looks: 'image' },
  svg: { type: 'image/svg+xml', looks: 'image' },
  eps: { type: 'application/postscript', looks: 'image' },
  ai: { type: 'application/postscript', looks: 'image' },
  csv: { type: 'text/csv', looks: 'table' },
  xls: { type: 'application/vnd.ms-excel', looks: 'table' },
  xlsx: {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    looks: 'table',
  },
  mp4: { type: 'video/mp4', looks: 'video' },
  mov: { type: 'video/quicktime', looks: 'video' },
  zip: { type: 'application/zip', looks: 'data' },
  json: { type: 'application/json', looks: 'data' },
  h5: { type: 'application/x-hdf5', looks: 'data' },
  ipynb: { type: 'application/x-ipynb+json', looks: 'data' },
};

type NamedFile = { name: string; type?: string };

export function mediaTypeOf(file: NamedFile): string {
  if (file.type) {
    return file.type;
  }
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return FORMATS[extension]?.type ?? '';
}

export function canBeManuscript(file: NamedFile): boolean {
  return isPreviewCandidate({ name: file.name, type: mediaTypeOf(file) });
}

const SUPPLEMENTARY_WORDS = [
  'supp',
  'supplement',
  'supplemental',
  'supplementary',
  'SI',
  'appendix',
];

const MANUSCRIPT_WORDS = ['manuscript', 'main', 'maintext', 'paper', 'article', 'ms', 'AAM'];

const FIGURE_WORDS = ['fig', 'figs', 'figure', 'figures'];

function wordsPattern(words: string[]): string {
  return `\\b(${words.join('|')})\\b`;
}

export const SUPPLEMENTARY_NAME = new RegExp(
  `${wordsPattern(SUPPLEMENTARY_WORDS)}|\\bsupplement|\\bfig(ure)?\\s*s\\d|^s\\d+$`,
  'i',
);

export const MANUSCRIPT_NAME = new RegExp(wordsPattern(MANUSCRIPT_WORDS), 'i');

export const FIGURE_NAME = new RegExp(`${wordsPattern(FIGURE_WORDS)}|\\bED\\s*\\d`, 'i');

export function wordsOfName(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z]{2,})(\d)/g, '$1 $2')
    .replace(/[_.-]+/g, ' ');
}
