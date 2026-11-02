import {
  CategorizeStep,
  FilesStep,
  filesRows,
  QuestionsStep,
  StatementsStep,
  type FormStep,
} from '@curvenote/scms-core';
import type { DraftLoaderData } from './draft.server';
import { PreviewStep } from './PreviewStep';

type DraftStepProps = {
  step: FormStep;
  data: DraftLoaderData;
  readOnly?: boolean;
  stepHref: (index: number) => string;
};

export function DraftStep({ step, data, readOnly, stepHref }: DraftStepProps) {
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
    case 'files':
      return (
        <FilesStep
          step={step}
          rows={filesRows(step, data.workFiles, data.filesAnswers)}
          certified={data.filesAnswers?.certified ?? false}
          readOnly={readOnly}
        />
      );
    case 'questions':
      return <QuestionsStep step={step} answers={data.questionAnswers} readOnly={readOnly} />;
    case 'statements':
      return <StatementsStep step={step} accepted={data.acceptedStatements} readOnly={readOnly} />;
    case 'preview': {
      const sections = data.template.steps.slice(0, -1).map((earlier, earlierIndex) => ({
        title: earlier.title,
        href: stepHref(earlierIndex),
        content: <DraftStep step={earlier} data={data} readOnly stepHref={stepHref} />,
      }));
      return <PreviewStep workVersionId={data.workVersionId} sections={sections} />;
    }
    default: {
      const unknownStep: never = step;
      throw new Error(`No form step renders ${JSON.stringify(unknownStep)}`);
    }
  }
}
