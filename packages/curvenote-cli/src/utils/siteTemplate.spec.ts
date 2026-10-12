import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import {
  DEFAULT_SITE_TEMPLATE_NAME,
  DEFAULT_SITE_TEMPLATE_URL,
  resolveSiteTemplate,
} from './siteTemplate';

const ZIP = 'https://github.com/org/repo/archive/refs/heads/main.zip';
const TAG_ZIP = 'https://github.com/org/repo/archive/refs/tags/v1.2.0.zip';
const REF_ZIP = 'https://github.com/org/repo/archive/v1.2.0.zip';

// Created at load time because `test.each` tables are built before `beforeAll` runs
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-template-'));
const themeDir = path.join(dir, 'my-theme');
fs.mkdirSync(themeDir);
fs.writeFileSync(path.join(themeDir, 'template.yml'), 'title: test\n');
fs.mkdirSync(path.join(dir, 'empty-folder'));

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('resolveSiteTemplate', () => {
  test.each([[undefined], [null], [''], ['   ']])('missing value %j uses the default', (value) => {
    expect(resolveSiteTemplate(value)).toEqual({
      template: DEFAULT_SITE_TEMPLATE_URL,
      status: 'missing',
    });
  });

  test('keeps a local folder that has a template.yml', () => {
    expect(resolveSiteTemplate(themeDir)).toEqual({ template: themeDir, status: 'kept' });
  });

  test('keeps a template.yml file path', () => {
    const file = path.join(themeDir, 'template.yml');
    expect(resolveSiteTemplate(file)).toEqual({ template: file, status: 'kept' });
  });

  test('resolves relative local paths from cwd', () => {
    expect(resolveSiteTemplate('./my-theme', { cwd: dir })).toEqual({
      template: './my-theme',
      status: 'kept',
    });
  });

  test.each([['./nope'], [path.join(dir, 'empty-folder')]])(
    'rejects a local path that is not a template: %s',
    (value) => {
      const result = resolveSiteTemplate(value, { cwd: dir });
      expect(result.status).toBe('rejected');
      expect(result.template).toBe(DEFAULT_SITE_TEMPLATE_URL);
    },
  );

  test.each([
    [ZIP],
    [TAG_ZIP],
    [DEFAULT_SITE_TEMPLATE_URL],
    ['https://github.com/org/repo/releases/download/v1/theme.zip'],
    ['github.com/org/repo/archive/refs/heads/main.zip'],
  ])('keeps a github zip: %s', (value) => {
    const result = resolveSiteTemplate(value);
    expect(result.status).toBe('kept');
    expect(result.template).toBe(value.startsWith('github.com') ? `https://${value}` : value);
  });

  test('the curvenote name is the default template', () => {
    expect(resolveSiteTemplate('curvenote')).toEqual({
      template: DEFAULT_SITE_TEMPLATE_URL,
      status: 'named',
    });
    expect(resolveSiteTemplate('  curvenote  ').status).toBe('named');
  });

  test('curvenote@latest is the default template, the same as the bare name and the init default', () => {
    expect(resolveSiteTemplate('curvenote@latest')).toEqual({
      template: DEFAULT_SITE_TEMPLATE_URL,
      status: 'named',
    });
    expect(resolveSiteTemplate(DEFAULT_SITE_TEMPLATE_NAME).template).toBe(
      DEFAULT_SITE_TEMPLATE_URL,
    );
    expect(DEFAULT_SITE_TEMPLATE_NAME).toBe('curvenote@latest');
  });

  test.each([
    ['curvenote@v2.3.1', 'https://github.com/curvenote-themes/curvenote/archive/v2.3.1.zip'],
    ['curvenote@main', 'https://github.com/curvenote-themes/curvenote/archive/main.zip'],
    [
      'curvenote@release/1.0',
      'https://github.com/curvenote-themes/curvenote/archive/release/1.0.zip',
    ],
  ])('the curvenote name takes a ref: %s', (value, expected) => {
    expect(resolveSiteTemplate(value)).toEqual({ template: expected, status: 'named' });
  });

  test('a local folder named curvenote that is a template wins over the name', () => {
    // Its own folder, so it does not leak into the other tests on a case-insensitive filesystem
    const own = fs.mkdtempSync(path.join(os.tmpdir(), 'site-template-named-'));
    try {
      fs.mkdirSync(path.join(own, 'curvenote'));
      fs.writeFileSync(path.join(own, 'curvenote', 'template.yml'), 'title: local\n');
      expect(resolveSiteTemplate('curvenote', { cwd: own })).toEqual({
        template: 'curvenote',
        status: 'kept',
      });
    } finally {
      fs.rmSync(own, { recursive: true, force: true });
    }
  });

  test.each([
    ['https://github.com/org/repo', ZIP],
    ['https://github.com/org/repo/', ZIP],
    ['https://github.com/org/repo.git', ZIP],
    ['github.com/org/repo', ZIP],
    ['git@github.com:org/repo.git', ZIP],
    ['git@github.com:org/repo', ZIP],
    [
      'https://github.com/org/my.repo-name_1',
      'https://github.com/org/my.repo-name_1/archive/refs/heads/main.zip',
    ],
  ])('converts a repository reference: %s', (value, expected) => {
    expect(resolveSiteTemplate(value)).toEqual({ template: expected, status: 'converted' });
  });

  test.each([
    ['https://github.com/org/repo@v1.2.0'],
    ['https://github.com/org/repo.git@v1.2.0'],
    ['github.com/org/repo@v1.2.0'],
    ['git@github.com:org/repo.git@v1.2.0'],
    ['git@github.com:org/repo@v1.2.0'],
  ])('converts a repository reference with a ref: %s', (value) => {
    expect(resolveSiteTemplate(value)).toEqual({ template: REF_ZIP, status: 'converted' });
  });

  test('converts a release page link to the tag zip', () => {
    expect(resolveSiteTemplate('https://github.com/org/repo/releases/tag/v1.2.0')).toEqual({
      template: TAG_ZIP,
      status: 'converted',
    });
  });

  test.each([
    ['https://github.com/org/repo@latest', 'https://github.com/org/repo/archive/latest.zip'],
    ['https://github.com/org/repo@main', 'https://github.com/org/repo/archive/main.zip'],
    [
      'https://github.com/org/repo@a29fdbca60b648c35edc915c35ac23226250db29',
      'https://github.com/org/repo/archive/a29fdbca60b648c35edc915c35ac23226250db29.zip',
    ],
    [
      'https://github.com/org/repo@release/1.0',
      'https://github.com/org/repo/archive/release/1.0.zip',
    ],
  ])('accepts a branch, commit or slashed ref: %s', (value, expected) => {
    expect(resolveSiteTemplate(value)).toEqual({ template: expected, status: 'converted' });
  });

  test.each([
    ['Curvenote'],
    ['CURVENOTE'],
    ['curvenote@'],
    ['curvenote@..'],
    ['curvenote@v1@v2'],
    ['curvenote/foo'],
    ['curvenote-theme'],
    ['curvenote@bad ref'],
    ['book-theme'],
    ['site/myst/book-theme'],
    ['myst/book-theme'],
    ['org/repo'],
    ['http://github.com/org/repo'],
    ['https://example.com/org/repo/archive/refs/heads/main.zip'],
    ['https://www.github.com/org/repo'],
    ['https://gitlab.com/org/repo'],
    ['https://github.com/org/repo/tree/main'],
    ['https://github.com/org/repo/blob/main/template.yml'],
    ['https://github.com/org/repo/archive/refs/heads/main.tar.gz'],
    ['https://github.com/org'],
    ['https://github.com/org/repo/releases/tag'],
    ['https://github.com/org/repo@..'],
    ['https://github.com/org/repo?ref=main'],
    ['https://user:pass@github.com/org/repo'],
    ['https://github.com:8080/org/repo'],
    ['git@gitlab.com:org/repo.git'],
    ['ssh://git@github.com/org/repo.git'],
    ['https://github.com/org/repo/releases/tag/%E0%A4%A'],
    ['not a url'],
    [42],
    [{ template: 'x' }],
  ])('rejects %j and uses the default', (value) => {
    const result = resolveSiteTemplate(value, { cwd: dir });
    expect(result.status).toBe('rejected');
    expect(result.template).toBe(DEFAULT_SITE_TEMPLATE_URL);
    expect(result.reason).toBeTruthy();
  });
});
