import { z } from 'zod';

const kindAndCollectionStepSchema = z.strictObject({
  type: z.literal('kind-and-collection'),
  title: z.string().min(1),
});

const formStepSchema = z.discriminatedUnion('type', [kindAndCollectionStepSchema]);

export const formTemplateSchema = z.strictObject({
  id: z.string().min(1),
  version: z.number().int().positive(),
  title: z.string().min(1),
  steps: z.array(formStepSchema).min(1),
});

export type FormTemplate = z.infer<typeof formTemplateSchema>;

export type FormTemplateRegistration = {
  templates: FormTemplate[];
  defaultTemplate?: string;
};
