import {
  CategorizeStep,
  ChecksDigest,
  ChecksStep,
  FilesStep,
  filesRows,
  includedFilesCount,
  isNewWorkStep,
  QuestionsStep,
  StatementsStep,
  type DraftFormStep,
} from '@curvenote/scms-core';
import { ManuscriptUploadSection } from '../works.$workId.upload.$workVersionId/ManuscriptUploadSection';
import type { DraftLoaderData } from './draft.server';
import { DetailsStep } from './DetailsStep';
import { DraftAuthorEditor } from './DraftAuthorEditor';
import { DraftIntegrityChecks } from './DraftIntegrityChecks';
import { PreviewStep } from './PreviewStep';
import { UploadAnotherFile } from './UploadAnotherFile';

type DraftStepProps = {
  step: DraftFormStep;
  data: DraftLoaderData;
  readOnly?: boolean;
  stepHref: (index: number) => string;
  onStopChange?: (stopped: boolean) => void;
};

function newWorkUpload(data: DraftLoaderData) {
  if (!data.uploadDetails || !data.uploadConfig) {
    throw new Error('A new work step needs the upload details');
  }
  return { details: data.uploadDetails, uploadConfig: data.uploadConfig };
}

function previewTitle(step: DraftFormStep, data: DraftLoaderData): string {
  if (step.type !== 'files') {
    return step.title;
  }
  const included = includedFilesCount(filesRows(step, data.workFiles, data.filesAnswers));
  return `${step.title} · ${included} included`;
}

export function DraftStep({ step, data, readOnly, stepHref, onStopChange }: DraftStepProps) {
  switch (step.type) {
    case 'kind-and-collection':
      return (
        <CategorizeStep
          collections={data.collections}
          siteKinds={data.siteKinds}
          choice={data.choice}
          readOnly={readOnly || data.revision}
        />
      );
    case 'files': {
      const uploadDetails = readOnly ? undefined : data.uploadDetails;
      return (
        <FilesStep
          key={data.workFiles.map(({ path }) => path).join()}
          step={step}
          rows={filesRows(step, data.workFiles, data.filesAnswers)}
          certified={data.filesAnswers?.certified ?? false}
          readOnly={readOnly}
          uploadRow={uploadDetails && <UploadAnotherFile details={uploadDetails} />}
        />
      );
    }
    case 'questions':
      return (
        <QuestionsStep
          step={step}
          answers={data.questionAnswers}
          readOnly={readOnly}
          onStopChange={onStopChange}
        />
      );
    case 'statements':
      return <StatementsStep step={step} accepted={data.acceptedStatements} readOnly={readOnly} />;
    case 'checks': {
      const integrity = <DraftIntegrityChecks workVersionId={data.workVersionId} />;
      if (readOnly) {
        const fixHref = stepHref(data.template.steps.indexOf(step));
        return <ChecksDigest rows={data.checksRows} integrity={integrity} fixHref={fixHref} />;
      }
      if (!data.checksEditing) {
        return <ChecksStep rows={data.checksRows} integrity={integrity} />;
      }
      return (
        <ChecksStep
          rows={data.checksRows}
          integrity={integrity}
          editing={data.checksEditing}
          authorEditor={<DraftAuthorEditor initial={data.checksEditing.authorMetadata} />}
        />
      );
    }
    case 'preview': {
      const sections = data.template.steps.slice(0, -1).flatMap((earlier, earlierIndex) => {
        if (isNewWorkStep(earlier)) {
          return [];
        }
        return {
          title: previewTitle(earlier, data),
          href: stepHref(earlierIndex),
          content: <DraftStep step={earlier} data={data} readOnly stepHref={stepHref} />,
        };
      });
      return <PreviewStep workVersionId={data.workVersionId} sections={sections} />;
    }
    case 'upload':
      return <ManuscriptUploadSection {...newWorkUpload(data)} />;
    case 'details':
      return <DetailsStep details={newWorkUpload(data).details} />;
    default: {
      const unknownStep: never = step;
      throw new Error(`No form step renders ${JSON.stringify(unknownStep)}`);
    }
  }
}
