import { z } from 'zod';
import type { FormTemplate } from './schema.js';

const formTemplateStampSchema = z.object({
  template: z.string().min(1),
  version: z.number().int().positive(),
});

export type FormTemplateStamp = z.infer<typeof formTemplateStampSchema>;

type VersionWithMetadata = { status: string; metadata?: unknown };

export function formTemplateStamp(template: FormTemplate): FormTemplateStamp {
  return { template: template.id, version: template.version };
}

export function readFormDraft(version: VersionWithMetadata): FormTemplateStamp | undefined {
  if (version.status !== 'DRAFT') {
    return undefined;
  }
  const form = (version.metadata as { form?: unknown } | null | undefined)?.form;
  const result = formTemplateStampSchema.safeParse(form);
  return result.success ? result.data : undefined;
}

export function isFormDraft(version: VersionWithMetadata): boolean {
  return readFormDraft(version) !== undefined;
}
