import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import prettier from 'prettier';
import { formTemplateSchema } from '@curvenote/scms-core';

const templatesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/forms');

function exportName(name: string) {
  const camel = name.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());
  return `${camel}Template`;
}

for (const file of fs.readdirSync(templatesDir).filter((f) => f.endsWith('.yml'))) {
  const name = file.replace(/\.yml$/, '');
  const template = formTemplateSchema.parse(
    load(fs.readFileSync(path.join(templatesDir, file), 'utf8')),
  );
  const outFile = path.join(templatesDir, `${name}.generated.ts`);
  const source = [
    `// Generated from ${file} by scripts/generate-form-templates.ts. Do not edit.`,
    `import type { FormTemplate } from '@curvenote/scms-core';`,
    '',
    `export const ${exportName(name)}: FormTemplate = ${JSON.stringify(template)};`,
  ].join('\n');
  const options = await prettier.resolveConfig(outFile);
  fs.writeFileSync(outFile, await prettier.format(source, { ...options, filepath: outFile }));
  console.log(`Wrote ${path.relative(process.cwd(), outFile)}`);
}
