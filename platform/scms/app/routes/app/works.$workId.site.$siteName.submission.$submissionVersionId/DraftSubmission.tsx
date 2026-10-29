import { Form, useActionData, useNavigation } from 'react-router';
import { CategorizeStep, FormFrame, PageFrame, ui, type FormTemplate } from '@curvenote/scms-core';
import type { DraftLoaderData } from './draft.server';

type DraftStepProps = {
  step: FormTemplate['steps'][number];
  data: DraftLoaderData;
};

function DraftStep({ step, data }: DraftStepProps) {
  switch (step.type) {
    case 'kind-and-collection':
      return (
        <CategorizeStep
          collections={data.collections}
          siteKinds={data.siteKinds}
          choice={data.choice}
          readOnly={data.revision}
        />
      );
    default: {
      const unknownType: never = step.type;
      throw new Error(`No form step renders ${unknownType}`);
    }
  }
}

type DraftSubmissionProps = {
  data: DraftLoaderData;
  workTitle: string;
};

export function DraftSubmission({ data, workTitle }: DraftSubmissionProps) {
  const actionData = useActionData<{ error?: string }>();
  const navigation = useNavigation();
  const busyIntent = navigation.formData?.get('intent');
  const workBasePath = `/app/works/${data.workId}`;
  const breadcrumbs = [
    { label: 'Works', href: '/app/works' },
    { label: workTitle, href: workBasePath },
    { label: data.siteTitle, isCurrentPage: true },
  ];

  return (
    <PageFrame
      breadcrumbs={breadcrumbs}
      title={`Submit to ${data.siteTitle}`}
      className="max-w-3xl"
    >
      <Form method="post" className="mt-4">
        <FormFrame
          title={data.template.title}
          steps={data.template.steps}
          currentStep={0}
          footer={
            <>
              {actionData?.error && (
                <p role="alert" className="w-full text-sm text-destructive">
                  {actionData.error}
                </p>
              )}
              <ui.Button
                type="submit"
                name="intent"
                value="finish-later"
                variant="link"
                disabled={navigation.state !== 'idle'}
              >
                Come back and finish this later
              </ui.Button>
              <ui.StatefulButton
                type="submit"
                name="intent"
                value="submit"
                busy={busyIntent === 'submit'}
                disabled={navigation.state !== 'idle'}
              >
                Submit
              </ui.StatefulButton>
            </>
          }
        >
          <DraftStep step={data.template.steps[0]} data={data} />
        </FormFrame>
      </Form>
    </PageFrame>
  );
}
