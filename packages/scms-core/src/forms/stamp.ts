import type { Prisma } from '@curvenote/scms-db';
import { z } from 'zod';
import { filesAnswersSchema, type FilesAnswers } from './files.js';
import { questionAnswersSchema, type QuestionAnswers } from './questions.js';
import {
  LEAVE_OUT_SLOT,
  stepEntryIds,
  type FormTemplate,
  type QuestionsStepConfig,
  type StatementsStepConfig,
} from './schema.js';
import { acceptedStatementsSchema, type AcceptedStatements } from './statements.js';

const formTemplateStampSchema = z.object({
  template: z.string().min(1),
  version: z.number().int().positive(),
});

const resumeStepSchema = z.object({
  index: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  furthest: z.number().int().nonnegative().optional().catch(undefined),
});

const formMetadataSchema = formTemplateStampSchema.extend({
  files: filesAnswersSchema.optional().catch(undefined),
  questions: questionAnswersSchema.optional().catch(undefined),
  statements: acceptedStatementsSchema.optional().catch(undefined),
  resumeStep: resumeStepSchema.optional().catch(undefined),
});

export type FormTemplateStamp = z.infer<typeof formTemplateStampSchema>;

export type ResumeStep = z.infer<typeof resumeStepSchema>;

type VersionWithMetadata = { status: string; metadata?: unknown };

export function formTemplateStamp(template: FormTemplate): FormTemplateStamp {
  return { template: template.id, version: template.version };
}

function readFormMetadata(metadata: unknown) {
  const form = (metadata as { form?: unknown } | null | undefined)?.form;
  const result = formMetadataSchema.safeParse(form);
  if (!result.success) {
    return undefined;
  }
  return result.data;
}

export function readFormDraft(version: VersionWithMetadata): FormTemplateStamp | undefined {
  if (version.status !== 'DRAFT') {
    return undefined;
  }
  const form = readFormMetadata(version.metadata);
  if (!form) {
    return undefined;
  }
  return { template: form.template, version: form.version };
}

export function isFormDraft(version: VersionWithMetadata): boolean {
  return readFormDraft(version) !== undefined;
}

type FormMetadataPatch = Partial<Omit<z.infer<typeof formMetadataSchema>, 'template' | 'version'>>;

function withFormMetadata(metadata: unknown, patch: FormMetadataPatch): Prisma.InputJsonObject {
  const current = (metadata ?? {}) as Prisma.InputJsonObject;
  return { ...current, form: { ...(current.form as Prisma.InputJsonObject), ...patch } };
}

export function readFilesAnswers(metadata: unknown): FilesAnswers | undefined {
  return readFormMetadata(metadata)?.files;
}

export function withFilesAnswers(metadata: unknown, files: FilesAnswers): Prisma.InputJsonObject {
  return withFormMetadata(metadata, { files });
}

type FileEntries = Record<string, Prisma.InputJsonObject>;

function workSlotOf(slot: string, leftOutSlot: string): string {
  if (slot === LEAVE_OUT_SLOT) {
    return leftOutSlot;
  }
  return slot;
}

export function withAnswerSlots(
  metadata: unknown,
  answers: FilesAnswers,
  leftOutSlot: string,
): Prisma.InputJsonObject {
  const current = (metadata ?? {}) as Prisma.InputJsonObject;
  const files = { ...(current.files as FileEntries | undefined) };
  for (const [path, { slot }] of Object.entries(answers.files)) {
    if (slot && files[path]) {
      files[path] = { ...files[path], slot: workSlotOf(slot, leftOutSlot) };
    }
  }
  return { ...current, files };
}

export function readQuestionAnswers(metadata: unknown): QuestionAnswers {
  return readFormMetadata(metadata)?.questions ?? {};
}

export function readAcceptedStatements(metadata: unknown): AcceptedStatements {
  return readFormMetadata(metadata)?.statements ?? {};
}

export function readResumeStep(metadata: unknown): ResumeStep | undefined {
  return readFormMetadata(metadata)?.resumeStep;
}

export function withResumeStep(metadata: unknown, resumeStep: ResumeStep): Prisma.InputJsonObject {
  const saved = readResumeStep(metadata);
  const reached = saved?.version === resumeStep.version ? (saved.furthest ?? saved.index) : 0;
  const furthest = Math.max(reached, resumeStep.index);
  return withFormMetadata(metadata, { resumeStep: { ...resumeStep, furthest } });
}

type FormAnswers = { questions?: QuestionAnswers; statements?: AcceptedStatements };

export function withFormAnswers(metadata: unknown, entries: FormAnswers): Prisma.InputJsonObject {
  return withFormMetadata(metadata, entries);
}

export function withStepEntries(
  metadata: unknown,
  step: QuestionsStepConfig | StatementsStepConfig,
  entries: Record<string, string>,
): Prisma.InputJsonObject {
  const ids = stepEntryIds(step);
  const saved = readFormMetadata(metadata)?.[step.type] ?? {};
  const kept = Object.entries(saved).filter(([id]) => !ids.includes(id));
  return withFormAnswers(metadata, { [step.type]: { ...Object.fromEntries(kept), ...entries } });
}
