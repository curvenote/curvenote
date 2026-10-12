import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ISession } from '../../session/types.js';
import { DEFAULT_SITE_TEMPLATE_NAME } from '../../utils/siteTemplate.js';
import { getDefaultSiteConfig } from '../utils.js';
import { ensureCompliantSiteTemplate } from './utils.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'init-template-'));
afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const warn = vi.fn();
const session = {
  configFiles: ['curvenote.yml', 'myst.yml'],
  log: { warn, debug: vi.fn() },
} as unknown as ISession;

let folder: string;
let counter = 0;
beforeEach(() => {
  warn.mockClear();
  folder = path.join(root, `repo-${counter++}`);
  fs.mkdirSync(folder);
});

function writeConfig(content: string, name = 'curvenote.yml') {
  fs.writeFileSync(path.join(folder, name), content);
}
function readConfig(name = 'curvenote.yml') {
  return yaml.load(fs.readFileSync(path.join(folder, name), 'utf-8')) as Record<string, any>;
}

describe('getDefaultSiteConfig', () => {
  test('writes curvenote@latest as the template', () => {
    expect(getDefaultSiteConfig('My Site').template).toBe(DEFAULT_SITE_TEMPLATE_NAME);
  });
});

describe('ensureCompliantSiteTemplate', () => {
  test('adds the default when the config has no site section', () => {
    writeConfig('version: 1\nproject:\n  title: Test\n');
    ensureCompliantSiteTemplate(session, folder);
    expect(readConfig()).toEqual({
      version: 1,
      project: { title: 'Test' },
      site: { template: DEFAULT_SITE_TEMPLATE_NAME },
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('adds the default when the site section has no template', () => {
    writeConfig('version: 1\nsite:\n  title: Mine\n');
    ensureCompliantSiteTemplate(session, folder);
    expect(readConfig().site).toEqual({ title: 'Mine', template: DEFAULT_SITE_TEMPLATE_NAME });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('replaces a template name and warns', () => {
    writeConfig('version: 1\nsite:\n  template: book-theme\n  title: Mine\n');
    ensureCompliantSiteTemplate(session, folder);
    expect(readConfig().site).toEqual({ template: DEFAULT_SITE_TEMPLATE_NAME, title: 'Mine' });
    expect(warn.mock.calls[0][0]).toContain('Ignoring site.template "book-theme"');
  });

  test.each([
    ['https://github.com/org/theme@v1.0.0'],
    ['github.com/org/theme'],
    ['git@github.com:org/theme.git'],
  ])('leaves the repository reference %s as written', (value) => {
    const content = `version: 1\nsite:\n  template: ${value}\n`;
    writeConfig(content);
    ensureCompliantSiteTemplate(session, folder);
    expect(fs.readFileSync(path.join(folder, 'curvenote.yml'), 'utf-8')).toBe(content);
    expect(warn).not.toHaveBeenCalled();
  });

  test('leaves an allowed zip alone without rewriting the file', () => {
    const content =
      '# kept as is\nversion: 1\nsite:\n  template: https://github.com/org/theme/archive/refs/heads/main.zip\n';
    writeConfig(content);
    ensureCompliantSiteTemplate(session, folder);
    expect(fs.readFileSync(path.join(folder, 'curvenote.yml'), 'utf-8')).toBe(content);
    expect(warn).not.toHaveBeenCalled();
  });

  test.each([['curvenote'], ['curvenote@v2.3.1']])(
    'leaves the %s name alone without rewriting the file',
    (name) => {
      const content = `version: 1\nsite:\n  template: ${name}\n`;
      writeConfig(content);
      ensureCompliantSiteTemplate(session, folder);
      expect(fs.readFileSync(path.join(folder, 'curvenote.yml'), 'utf-8')).toBe(content);
      expect(warn).not.toHaveBeenCalled();
    },
  );

  test('keeps a local template path that exists in the repository folder', () => {
    fs.mkdirSync(path.join(folder, 'theme'));
    fs.writeFileSync(path.join(folder, 'theme', 'template.yml'), 'title: t\n');
    writeConfig('version: 1\nsite:\n  template: ./theme\n');
    ensureCompliantSiteTemplate(session, folder);
    expect(readConfig().site.template).toBe('./theme');
    expect(warn).not.toHaveBeenCalled();
  });

  test('works on a myst.yml', () => {
    writeConfig('version: 1\nproject:\n  title: Test\n', 'myst.yml');
    ensureCompliantSiteTemplate(session, folder);
    expect(readConfig('myst.yml').site.template).toBe(DEFAULT_SITE_TEMPLATE_NAME);
  });
});
