import { useState } from 'react';
import { Link2, RefreshCw } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import type { DoiAuthorType, DoiContentType } from '@curvenote/scms-core';
import { authorsAwaitingAnswer, reviewedSummary, serializeAnswers } from './AuthorTypes.utils.js';
import type { AuthorAnswers } from './AuthorTypes.utils.js';
import { canConfirmRegistration, chosenType, EnableKindFields } from './EnableKindFields.js';
import { useRegisterDoiFetcher } from './RegisterDoiFetcher.js';
import type { RegistrableDoiReadiness } from './RegisterDoi.utils.js';
import { RegistrationReview } from './RegistrationReview.js';
import { SUBMISSION_DETAIL_FORM_ACTIONS } from './SubmissionDetails.utils.js';
import type { RegisterDoiDialogDetails } from './SubmissionDetails.utils.js';

type RegisterDoiFormProps = RegisterDoiDialogDetails & {
  readiness: RegistrableDoiReadiness;
};

/** Lives inside the sheet's content, so the chosen type resets whenever the sheet closes. */
export function RegisterDoiForm({
  readiness,
  siteTitle,
  resolvesTo,
  setupUrl,
}: RegisterDoiFormProps) {
  const fetcher = useRegisterDoiFetcher();
  const [picked, setPicked] = useState<DoiContentType | null>(null);
  const [answers, setAnswers] = useState<AuthorAnswers>({});
  const chosen = readiness.kind === 'enable_kind' ? chosenType(readiness.options, picked) : null;
  const submitting = fetcher.state !== 'idle';
  const authorAnswers = {
    answers,
    onAnswer: (name: string, type: DoiAuthorType) =>
      setAnswers((current) => ({ ...current, [name]: type })),
  };
  const awaiting = authorsAwaitingAnswer(
    reviewedSummary(readiness, chosen)?.authors ?? [],
    answers,
  );
  const canConfirm =
    (readiness.kind === 'ready' || canConfirmRegistration(readiness.options, chosen)) &&
    awaiting.length === 0;
  return (
    <>
      <ui.SheetBody>
        {readiness.kind === 'ready' ? (
          <RegistrationReview
            prefix={readiness.prefix}
            summary={readiness.summary}
            warnings={readiness.warnings}
            resolvesTo={resolvesTo}
            authorAnswers={authorAnswers}
          />
        ) : (
          <EnableKindFields
            kindTitle={readiness.kindTitle}
            siteTitle={siteTitle}
            options={readiness.options}
            chosen={chosen}
            onChoose={setPicked}
            authorAnswers={authorAnswers}
            resolvesTo={resolvesTo}
            setupUrl={setupUrl}
          />
        )}
      </ui.SheetBody>
      <ui.SheetActions>
        {awaiting.length > 0 && (
          <p className="self-center mr-auto text-sm text-muted-foreground">
            {awaiting.length === 1 ? '1 author' : `${awaiting.length} authors`} to answer
          </p>
        )}
        <ui.SheetClose asChild>
          <ui.Button variant="outline" disabled={submitting}>
            Cancel
          </ui.Button>
        </ui.SheetClose>
        <fetcher.Form method="post">
          <input
            type="hidden"
            name="formAction"
            value={SUBMISSION_DETAIL_FORM_ACTIONS.registerDoi}
          />
          {readiness.kind === 'ready' && (
            <input
              type="hidden"
              name="expected_content_type"
              value={readiness.summary.contentType}
            />
          )}
          {readiness.kind === 'enable_kind' && chosen && (
            <input type="hidden" name="content_type" value={chosen} />
          )}
          {Object.keys(answers).length > 0 && (
            <input type="hidden" name="author_types" value={serializeAnswers(answers)} />
          )}
          <ui.Button type="submit" disabled={submitting || !canConfirm}>
            {submitting ? 'Registering…' : 'Register DOI'}
          </ui.Button>
        </fetcher.Form>
      </ui.SheetActions>
    </>
  );
}

const TRIGGER_BUTTON = {
  row: { label: 'Register DOI', Icon: Link2, button: {} },
  header: { label: 'Register DOI', Icon: Link2, button: {} },
  retry: { label: 'Retry', Icon: RefreshCw, button: { variant: 'secondary', size: 'sm' } },
} as const;

type RegisterDoiDialogProps = RegisterDoiFormProps & {
  placement: keyof typeof TRIGGER_BUTTON;
};

/**
 * What Crossref will receive, and the Register action. The DOI row and the page header each render
 * their own; it closes by unmounting once the row shows the registration.
 */
export function RegisterDoiDialog({ placement, ...form }: RegisterDoiDialogProps) {
  const { label, Icon, button } = TRIGGER_BUTTON[placement];
  return (
    <ui.Sheet>
      <ui.SheetTrigger asChild>
        <ui.Button {...button}>
          <Icon aria-hidden />
          {label}
        </ui.Button>
      </ui.SheetTrigger>
      <ui.SheetContent className="sm:max-w-2xl">
        <ui.SheetHeader>
          <ui.SheetTitle>Register DOI</ui.SheetTitle>
          <ui.SheetDescription>
            Review the registration details before registering a DOI for this Work.
          </ui.SheetDescription>
        </ui.SheetHeader>
        <RegisterDoiForm {...form} />
      </ui.SheetContent>
    </ui.Sheet>
  );
}
