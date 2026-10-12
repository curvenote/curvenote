import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { afterAll, describe, expect, test } from 'vitest';
import { loadConfig, selectors, writeConfigs } from 'myst-cli';
import { Session } from '../session';
import { DEFAULT_SITE_TEMPLATE_URL } from '../utils/siteTemplate';
import { writeConfigsKeepingTemplate } from './writeConfigs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'write-configs-'));
afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

let counter = 0;
/** A folder with a config file, loaded into a session the way the CLI commands load it */
async function setup(template?: string) {
  const dir = path.join(root, `project-${counter++}`);
  fs.mkdirSync(dir);
  const site = template ? `  template: ${template}\n` : '';
  fs.writeFileSync(
    path.join(dir, 'curvenote.yml'),
    `version: 1\nproject:\n  title: Test\nsite:\n  title: Site\n${site}`,
  );
  const session = new Session();
  await loadConfig(session, dir);
  return { dir, session };
}
const readTemplate = (dir: string) =>
  (yaml.load(fs.readFileSync(path.join(dir, 'curvenote.yml'), 'utf-8')) as any).site.template;

describe('writeConfigsKeepingTemplate', () => {
  test('plain writeConfigs saves the resolved template, which is why the wrapper exists', async () => {
    const { dir, session } = await setup('curvenote@latest');
    expect(selectors.selectLocalSiteConfig(session.store.getState(), dir)?.template).toBe(
      DEFAULT_SITE_TEMPLATE_URL,
    );
    await writeConfigs(session, dir, { projectConfig: { title: 'Changed' } });
    expect(readTemplate(dir)).toBe(DEFAULT_SITE_TEMPLATE_URL);
  });

  test.each([['curvenote@latest'], ['curvenote@v2.3.1'], ['https://github.com/org/repo@v1']])(
    'keeps %s when another part of the config is written',
    async (template) => {
      const { dir, session } = await setup(template);
      await writeConfigsKeepingTemplate(session, dir, { projectConfig: { title: 'Changed' } });
      expect(readTemplate(dir)).toBe(template);
      const written = yaml.load(fs.readFileSync(path.join(dir, 'curvenote.yml'), 'utf-8')) as any;
      expect(written.project.title).toBe('Changed');
    },
  );

  test('does not turn a template it rejects into the default on disk', async () => {
    const { dir, session } = await setup('book-theme');
    await writeConfigsKeepingTemplate(session, dir, { projectConfig: { title: 'Changed' } });
    expect(readTemplate(dir)).toBe('book-theme');
  });

  test('writes the template of the site config it is given', async () => {
    const dir = path.join(root, `project-${counter++}`);
    fs.mkdirSync(dir);
    const session = new Session();
    await writeConfigsKeepingTemplate(session, dir, {
      siteConfig: { title: 'New', template: 'curvenote@latest' },
    });
    expect(readTemplate(dir)).toBe('curvenote@latest');
  });

  test('does not add a template to a file that has none', async () => {
    const { dir, session } = await setup();
    await writeConfigsKeepingTemplate(session, dir, { projectConfig: { title: 'Changed' } });
    const written = yaml.load(fs.readFileSync(path.join(dir, 'curvenote.yml'), 'utf-8')) as any;
    expect(written.project.title).toBe('Changed');
    expect(written.site.template).toBeUndefined();
    expect(written.site.title).toBe('Site');
  });
});
