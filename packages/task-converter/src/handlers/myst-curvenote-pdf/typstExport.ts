/**
 * Point a MyST package at one Typst PDF export with the typst-plain template, so
 * `curvenote build manuscript.md --typst` writes exactly `exports/<filename>` and needs no
 * template from the network. Works on the job's own copy of the package.
 */

import { dump, load } from 'js-yaml';
import { TYPST_PLAIN_TEMPLATE } from '../docx-pandoc-myst-pdf/constants.js';

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Replace the manuscript's frontmatter `exports` with the one Typst PDF export, keeping every
 * other key and the body. A manuscript with no frontmatter gets one.
 */
export function withTypstPdfExport(markdown: string, exportPath: string): string {
  const match = markdown.match(FRONTMATTER);
  const frontmatter = match ? asRecord(load(match[1])) : {};
  const body = match ? markdown.slice(match[0].length) : markdown;
  const next = {
    ...frontmatter,
    exports: [{ format: 'typst', template: TYPST_PLAIN_TEMPLATE, output: exportPath }],
  };
  return `---\n${dump(next, { lineWidth: -1 })}---\n${body}`;
}

/**
 * Drop `project.exports` from myst.yml, so the build makes only the manuscript's export and
 * doesn't fetch the templates other exports name.
 */
export function withoutProjectExports(mystYml: string): string {
  const config = asRecord(load(mystYml));
  const project = asRecord(config.project);
  if (!('exports' in project)) return mystYml;
  const rest = { ...project };
  delete rest.exports;
  return dump({ ...config, project: rest }, { lineWidth: -1 });
}
