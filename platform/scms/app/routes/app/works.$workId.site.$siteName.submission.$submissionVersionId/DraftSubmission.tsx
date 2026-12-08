import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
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
import type { DraftLoaderData } from './draft.server';
import { DraftStep } from './DraftStep';
import { draftHref } from './draftHref';
import { LeaveDraftDialog } from './LeaveDraftDialog';
import { SubmitAddedFilesDialog } from './SubmitAddedFilesDialog';
import { useSaveOnLeave } from './useSaveOnLeave';
import { useUnsavedChangesWarning } from './useUnsavedChangesWarning';

const WORK_FIELD_SAVE_INTENTS = ['update-title', 'update-author-metadata'];

const FORM_ID = 'draft-submission-form';

const WIDE_STEPS = new Set<DraftFormStep['type']>(['files', 'checks', 'preview']);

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
  const workBasePath = `/app/works/${data.workId}`;
  const stepHref = (index: number) => draftHref(data, index);
  const { steps } = data.template;
  const lastStep = isLastStep(data.template, data.stepIndex);
  const submitUnavailable = lastStep ? data.template.submitUnavailable : undefined;
  const [stopped, setStopped] = useState(() =>
    stopsTheForm(steps[data.stepIndex], data.questionAnswers),
  );
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (actionData?.error) {
      setAsking(false);
    }
  }, [actionData]);
  const asksBeforeSubmit = lastStep && data.addedPaths.length > 0;
  const form = useRef<HTMLFormElement>(null);
  const leaving = useSaveOnLeave(form, stepHref(data.stepIndex));
  useUnsavedChangesWarning(form, data);
  const breadcrumbs = [
    { label: 'Works', href: '/app/works' },
    { label: workTitle, href: workBasePath },
    { label: data.siteTitle, isCurrentPage: true },
  ];

  return (
    <PageFrame wide breadcrumbs={breadcrumbs} className="pr-0 max-w-none">
      <Form
        id={FORM_ID}
        ref={form}
        method="post"
        action={stepHref(data.stepIndex)}
        className="mt-4"
      >
        <FormFrame
          title={steps[data.stepIndex].title}
          titleHidden={hasOwnHeading(data.template.steps[data.stepIndex])}
          wide={WIDE_STEPS.has(steps[data.stepIndex].type)}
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
                type={asksBeforeSubmit ? 'button' : 'submit'}
                onClick={asksBeforeSubmit ? () => setAsking(true) : undefined}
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
      <SubmitAddedFilesDialog
        open={asking}
        onOpenChange={setAsking}
        siteTitle={data.siteTitle}
        workTitle={workTitle}
        addedCount={data.addedPaths.length}
        formId={FORM_ID}
        busy={busyIntent === 'submit'}
      />
      <LeaveDraftDialog
        stepTitle={steps[data.stepIndex].title}
        error={leaving.error}
        onStay={leaving.stay}
        onLeave={leaving.leave}
      />
    </PageFrame>
  );
}
