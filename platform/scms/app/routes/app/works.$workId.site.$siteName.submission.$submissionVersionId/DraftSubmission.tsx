import { Form, Link, useActionData, useNavigation } from 'react-router';
import { FormFrame, isLastStep, PageFrame, ui } from '@curvenote/scms-core';
import type { DraftLoaderData } from './draft.server';
import { DraftStep } from './DraftStep';
import { draftHref } from './draftHref';

type DraftSubmissionProps = {
  data: DraftLoaderData;
  workTitle: string;
};

export function DraftSubmission({ data, workTitle }: DraftSubmissionProps) {
  const actionData = useActionData<{ error?: string }>();
  const navigation = useNavigation();
  const busyIntent = navigation.formData?.get('intent');
  const busy = navigation.state !== 'idle';
  const workBasePath = `/app/works/${data.workId}`;
  const stepHref = (index: number) => draftHref(data, index);
  const { steps } = data.template;
  const lastStep = isLastStep(data.template, data.stepIndex);
  const submitUnavailable = lastStep ? data.template.submitUnavailable : undefined;
  const breadcrumbs = [
    { label: 'Works', href: '/app/works' },
    { label: workTitle, href: workBasePath },
    { label: data.siteTitle, isCurrentPage: true },
  ];

  return (
    <PageFrame breadcrumbs={breadcrumbs} title={`Submit to ${data.siteTitle}`}>
      <Form method="post" action={stepHref(data.stepIndex)} className="mt-4">
        <FormFrame
          title={data.template.title}
          steps={steps}
          currentStep={data.stepIndex}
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
              {data.stepIndex > 0 && (
                <ui.Button variant="outline" className="mr-auto" asChild>
                  <Link to={stepHref(data.stepIndex - 1)}>Back</Link>
                </ui.Button>
              )}
              <ui.Button
                type="submit"
                name="intent"
                value="finish-later"
                variant="link"
                disabled={busy}
              >
                Come back and finish this later
              </ui.Button>
              <ui.StatefulButton
                type="submit"
                name="intent"
                value={lastStep ? 'submit' : 'next'}
                busy={busyIntent === (lastStep ? 'submit' : 'next')}
                disabled={busy || !!submitUnavailable}
              >
                {lastStep ? 'Submit' : 'Next'}
              </ui.StatefulButton>
            </>
          }
        >
          <DraftStep step={steps[data.stepIndex]} data={data} stepHref={stepHref} />
        </FormFrame>
      </Form>
    </PageFrame>
  );
}
