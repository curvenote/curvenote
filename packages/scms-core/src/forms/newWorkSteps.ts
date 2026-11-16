import type { FilesStepConfig, FormStep, FormTemplate } from './schema.js';

export type NewWorkStep = { type: 'upload'; title: string } | { type: 'details'; title: string };

export type DraftFormStep = FormStep | NewWorkStep;

export type DraftForm = Omit<FormTemplate, 'steps'> & { steps: DraftFormStep[] };

export function isNewWorkStep(step: DraftFormStep): step is NewWorkStep {
  return step.type === 'upload' || step.type === 'details';
}

const NO_FILES_STEP = 'A form needs a Files step to start from an upload';

function isFilesStep(step: DraftFormStep): step is FilesStepConfig {
  return step.type === 'files';
}

function filesStepIndex(template: FormTemplate): number {
  return template.steps.findIndex(isFilesStep);
}

export function findFilesStep(form: DraftForm): FilesStepConfig | undefined {
  return form.steps.find(isFilesStep);
}

export function canStartFromUpload(template: FormTemplate): boolean {
  return filesStepIndex(template) !== -1;
}

export function withNewWorkSteps(template: FormTemplate): DraftForm {
  const filesIndex = filesStepIndex(template);
  if (filesIndex === -1) {
    throw new Error(NO_FILES_STEP);
  }
  const upload: NewWorkStep = { type: 'upload', title: 'Upload' };
  const details: NewWorkStep = { type: 'details', title: 'Details' };
  return {
    ...template,
    steps: [
      ...template.steps.slice(0, filesIndex),
      upload,
      template.steps[filesIndex],
      details,
      ...template.steps.slice(filesIndex + 1),
    ],
  };
}

export function stepAfterConfirm(template: FormTemplate): number {
  const filesIndex = filesStepIndex(template);
  if (filesIndex === -1) {
    throw new Error(NO_FILES_STEP);
  }
  return filesIndex + 1;
}
