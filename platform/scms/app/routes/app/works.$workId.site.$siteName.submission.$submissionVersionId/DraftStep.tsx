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
import { Link } from 'react-router';
import type { DraftLoaderData } from './draft.server';
import { DetailsStep } from './DetailsStep';
import { DraftAuthorEditor } from './DraftAuthorEditor';
import { DraftIntegrityChecks } from './DraftIntegrityChecks';
import { filesDropTarget } from './filesDropTarget';
import { PreviewStep } from './PreviewStep';
import { useSavedKey } from './useSavedKey';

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

function workPageNote(note: string | undefined, workId: string) {
  if (!note) {
    return undefined;
  }
  return (
    <>
      {note}{' '}
      <Link to={`/app/works/${workId}`} className="underline">
        Open the work page
      </Link>
    </>
  );
}

function previewTitle(step: DraftFormStep, data: DraftLoaderData): string {
  if (step.type !== 'files') {
    return step.title;
  }
  const included = includedFilesCount(filesRows(step, data.workFiles, data.filesAnswers));
  return `${step.title} · ${included} included`;
}

export function DraftStep({ step, data, readOnly, stepHref, onStopChange }: DraftStepProps) {
  const savedKey = useSavedKey();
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
      const upload = readOnly ? undefined : filesDropTarget(data.uploadDetails, data.uploadConfig);
      return (
        <FilesStep
          step={step}
          rows={filesRows(step, data.workFiles, data.filesAnswers)}
          addedPaths={data.addedPaths}
          certified={data.filesAnswers?.certified ?? false}
          readOnly={readOnly}
          upload={upload}
          uploadNote={readOnly ? undefined : workPageNote(data.uploadNote, data.workId)}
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
      if (readOnly) {
        const fixHref = stepHref(data.template.steps.indexOf(step));
        return <ChecksDigest rows={data.checksRows} fixHref={fixHref} />;
      }
      const integrity = (
        <DraftIntegrityChecks workVersionId={data.workVersionId} siteTitle={data.siteTitle} />
      );
      if (!data.checksEditing) {
        return <ChecksStep rows={data.checksRows} integrity={integrity} />;
      }
      return (
        <ChecksStep
          key={savedKey}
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
    case 'details':
      return <DetailsStep details={newWorkUpload(data).details} />;
    default: {
      const unknownStep: never = step;
      throw new Error(`No form step renders ${JSON.stringify(unknownStep)}`);
    }
  }
}
