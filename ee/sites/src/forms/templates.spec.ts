// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import { formTemplateSchema } from '@curvenote/scms-core';

const templatesDir = path.dirname(fileURLToPath(import.meta.url));
const yamlFiles = fs.readdirSync(templatesDir).filter((file) => file.endsWith('.yml'));
const generatedModules = import.meta.glob<Record<string, unknown>>('./*.generated.ts', {
  eager: true,
});

describe('form template YAML files', () => {
  it('include the Curvenote article template', () => {
    expect(yamlFiles).toContain('curvenote-article.yml');
  });

  it.each(yamlFiles)('%s matches the form template schema', (file) => {
    const parsed = load(fs.readFileSync(path.join(templatesDir, file), 'utf8'));
    const result = formTemplateSchema.safeParse(parsed);
    expect(result.success, `${file}: ${result.error?.message}`).toBe(true);
  });

  it.each(yamlFiles)('%s matches its generated module', (file) => {
    const name = file.replace(/\.yml$/, '');
    const parsed = load(fs.readFileSync(path.join(templatesDir, file), 'utf8'));
    const generated = generatedModules[`./${name}.generated.ts`] ?? {};
    expect(
      Object.values(generated),
      `${name}.generated.ts is out of date; run bun run generate:form-templates`,
    ).toEqual([parsed]);
  });
});
