import { z } from 'zod';
import { FileUploadConfigSchema } from '../backend/uploads/schema.js';

export const LEAVE_OUT_SLOT = 'leave-out';

export const MANUSCRIPT_SLOT = 'manuscript';

const kindAndCollectionStepSchema = z.strictObject({
  type: z.literal('kind-and-collection'),
  title: z.string().min(1),
});

const previewStepSchema = z.strictObject({
  type: z.literal('preview'),
  title: z.string().min(1),
});

const FILE_ROLES = ['manuscript', 'figure', 'supplementary'] as const;

export type FileRole = (typeof FILE_ROLES)[number];

const filesSlotSchema = z
  .strictObject({
    ...FileUploadConfigSchema.pick({ slot: true, label: true, optional: true, multiple: true })
      .shape,
    role: z.enum(FILE_ROLES).optional(),
  })
  .refine(({ slot }) => slot !== LEAVE_OUT_SLOT, {
    message: `${LEAVE_OUT_SLOT} is the Do not send option every Files step adds`,
  });

type RoleSlot = { slot: string; role?: FileRole };

function manuscriptInItsSlot(slots: RoleSlot[]): boolean {
  return slots.every(({ slot, role }) => role !== 'manuscript' || slot === MANUSCRIPT_SLOT);
}

function rolesAreUnique(slots: RoleSlot[]): boolean {
  const roles = slots.flatMap(({ role }) => (role ? [role] : []));
  return new Set(roles).size === roles.length;
}

const filesStepSchema = z.strictObject({
  type: z.literal('files'),
  title: z.string().min(1),
  certification: z.string().min(1),
  labels: z.boolean().optional(),
  slots: z
    .array(filesSlotSchema)
    .min(1)
    .refine(rolesAreUnique, { message: 'Each role goes to one slot at most' })
    .refine(manuscriptInItsSlot, {
      message: `The manuscript role goes on the ${MANUSCRIPT_SLOT} slot, where the work keeps its manuscript`,
    }),
});

const questionOptionSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
  stop: z.string().min(1).optional(),
});

const questionSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string().min(1),
  display: z.enum(['radio', 'select']).optional(),
  options: z
    .array(questionOptionSchema)
    .min(2)
    .refine((options) => isUnique(options.map(({ id }) => id)), {
      message: 'A question can use each option id once',
    }),
});

const questionsStepSchema = z.strictObject({
  type: z.literal('questions'),
  title: z.string().min(1),
  questions: z.array(questionSchema).min(1),
});

const checksStepSchema = z.strictObject({
  type: z.literal('checks'),
  title: z.string().min(1),
  licenses: z
    .array(questionOptionSchema.omit({ stop: true }))
    .min(1)
    .optional(),
  noFunding: z.string().min(1).optional(),
  noCompetingInterests: z.string().min(1).optional(),
});

const statementsStepSchema = z.strictObject({
  type: z.literal('statements'),
  title: z.string().min(1),
  statements: z.array(z.strictObject({ id: z.string().min(1), text: z.string().min(1) })).min(1),
});

const formStepSchema = z.discriminatedUnion('type', [
  kindAndCollectionStepSchema,
  filesStepSchema,
  questionsStepSchema,
  statementsStepSchema,
  checksStepSchema,
  previewStepSchema,
]);

function isUnique(values: string[]): boolean {
  return new Set(values).size === values.length;
}

export function stepEntryIds(step: z.infer<typeof formStepSchema>): string[] {
  if (step.type === 'questions') {
    return step.questions.map(({ id }) => id);
  }
  if (step.type === 'statements') {
    return step.statements.map(({ id }) => id);
  }
  return [];
}

export const formTemplateSchema = z.strictObject({
  id: z.string().min(1),
  version: z.number().int().positive(),
  title: z.string().min(1),
  submitUnavailable: z.string().min(1).optional(),
  steps: z
    .array(formStepSchema)
    .min(1)
    .refine(
      (steps) =>
        steps.every((step, index) => step.type !== 'preview' || index === steps.length - 1),
      { message: 'A preview step can only be the last step' },
    )
    .refine((steps) => isUnique(steps.flatMap(stepEntryIds)), {
      message: 'Question and statement ids must be unique across the template',
    }),
});

export type FormTemplate = z.infer<typeof formTemplateSchema>;

export type FormStep = FormTemplate['steps'][number];

export type FilesStepConfig = Extract<FormStep, { type: 'files' }>;

export type QuestionsStepConfig = Extract<FormStep, { type: 'questions' }>;

export type StatementsStepConfig = Extract<FormStep, { type: 'statements' }>;

type ChecksStepConfig = Extract<FormStep, { type: 'checks' }>;

export type ChecksChoices = Pick<
  ChecksStepConfig,
  'licenses' | 'noFunding' | 'noCompetingInterests'
>;

export type FormTemplateRegistration = {
  templates: FormTemplate[];
  defaultTemplate?: string;
};
