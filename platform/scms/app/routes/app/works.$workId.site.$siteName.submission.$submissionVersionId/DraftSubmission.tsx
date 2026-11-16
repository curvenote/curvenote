import { useState } from 'react';
import { ArrowRight, Pencil } from 'lucide-react';
import { Form, Link, useActionData, useFetchers, useNavigation } from 'react-router';
import {
  FormFrame,
  hasOwnHeading,
  isLastStep,
  PageFrame,
  stoppedQuestion,
  ui,
  type DraftFormStep,
  type QuestionAnswers,
} from '@curvenote/scms-core';
import { useWorkVersion } from '../works.$workId/useWorkVersion';
import type { DraftLoaderData } from './draft.server';
import { DraftStep } from './DraftStep';
import { draftHref } from './draftHref';
import { SubmissionSiteHeader } from './SubmissionSiteHeader';
import { workVersionLabel } from './workVersionLabel';

const WORK_FIELD_SAVE_INTENTS = ['update-title', 'update-author-metadata'];

function stopsTheForm(step: DraftFormStep, answers: QuestionAnswers): boolean {
  return step.type === 'questions' && stoppedQuestion(step, answers) !== undefined;
}

type DraftSubmissionProps = {
  data: DraftLoaderData;
  workTitle: string;
};

export function DraftSubmission({ data, workTitle }: DraftSubmissionProps) {
  const actionData = useActionData<{ error?: string }>();
  const navigation = useNavigation();
  const busyIntent = navigation.formData?.get('intent');
  const busy = navigation.state !== 'idle';
  const savingWorkFields = useFetchers().some(
    (fetcher) =>
      fetcher.state !== 'idle' &&
      WORK_FIELD_SAVE_INTENTS.includes(String(fetcher.formData?.get('intent'))),
  );
  const { workVersion, versionNumber } = useWorkVersion(data.workVersionId);
  const workBasePath = `/app/works/${data.workId}`;
  const stepHref = (index: number) => draftHref(data, index);
  const { steps } = data.template;
  const lastStep = isLastStep(data.template, data.stepIndex);
  const submitUnavailable = lastStep ? data.template.submitUnavailable : undefined;
  const [stopped, setStopped] = useState(() =>
    stopsTheForm(steps[data.stepIndex], data.questionAnswers),
  );
  const breadcrumbs = [
    { label: 'Works', href: '/app/works' },
    { label: workTitle, href: workBasePath },
    { label: data.siteTitle, isCurrentPage: true },
  ];

  return (
    <PageFrame wide breadcrumbs={breadcrumbs} className="pr-0 max-w-none">
      <Form method="post" action={stepHref(data.stepIndex)} className="mt-4">
        <FormFrame
          title={data.template.title}
          header={
            <SubmissionSiteHeader
              status={
                <ui.Badge
                  variant="outline"
                  className="gap-1 text-amber-800 bg-amber-50 border-amber-400 border-dashed dark:text-amber-200 dark:bg-amber-950 dark:border-amber-700"
                >
                  <Pencil className="w-3 h-3" aria-hidden />
                  Draft
                </ui.Badge>
              }
              site={data.site}
              domain={data.domain}
              workVersionLabel={workVersionLabel({
                draft: workVersion?.draft,
                versionNumber,
                date: workVersion?.date_created,
              })}
            />
          }
          steps={steps}
          currentStep={data.stepIndex}
          titleHidden={hasOwnHeading(data.template.steps[data.stepIndex])}
          stepHref={stepHref}
          footer={
            <>
              {submitUnavailable && (
                <p className="w-full text-sm text-muted-foreground">{submitUnavailable}</p>
              )}
              {actionData?.error && (
                <p role="alert" className="w-full text-sm text-destructive">
                  {actionData.error}
                </p>
              )}
              <p className="mr-auto text-sm text-muted-foreground">
                Nothing reaches {data.siteTitle} until you submit.
              </p>
              {data.stepIndex > 0 && (
                <ui.Button variant="ghost" asChild>
                  <Link to={stepHref(data.stepIndex - 1)}>Back</Link>
                </ui.Button>
              )}
              <ui.Button
                type="submit"
                name="intent"
                value="finish-later"
                variant="outline"
                disabled={busy}
              >
                Save and close
              </ui.Button>
              <ui.StatefulButton
                type="submit"
                name="intent"
                value={lastStep ? 'submit' : 'next'}
                busy={busyIntent === (lastStep ? 'submit' : 'next')}
                disabled={busy || !!submitUnavailable || savingWorkFields || stopped}
              >
                {lastStep
                  ? `Submit to ${data.siteTitle}`
                  : `Next: ${steps[data.stepIndex + 1].title}`}
                <ArrowRight className="w-4 h-4" aria-hidden />
              </ui.StatefulButton>
            </>
          }
        >
          <DraftStep
            step={steps[data.stepIndex]}
            data={data}
            stepHref={stepHref}
            onStopChange={setStopped}
          />
        </FormFrame>
      </Form>
    </PageFrame>
  );
}
