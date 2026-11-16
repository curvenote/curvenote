import { useId } from 'react';
import { DOI_CONTENT_TYPE_LABELS, isDoiContentType, ui } from '@curvenote/scms-core';
import type { DoiContentType } from '@curvenote/scms-core';
import type { EnableKindOption } from '../../backend/deposit/readiness.server.js';
import type { AuthorAnswersControl } from './AuthorTypes.utils.js';
import { Blockers } from './Blockers.js';
import { describeDoiBlockers } from './RegisterDoi.utils.js';
import { RegistrationReview } from './RegistrationReview.js';

/** The admin's pick while the check still offers it; the only type when there is one. */
export function chosenType(
  options: EnableKindOption[],
  chosen: DoiContentType | null,
): DoiContentType | null {
  if (options.some((option) => option.contentType === chosen)) {
    return chosen;
  }
  if (options.length === 1) {
    return options[0].contentType;
  }
  return null;
}

export function canConfirmRegistration(
  options: EnableKindOption[],
  chosen: DoiContentType | null,
): boolean {
  return options.some(
    (option) => option.contentType === chosen && option.readiness.kind === 'ready',
  );
}

type KindNoteInput = {
  kindTitle: string;
  siteTitle: string;
  contentType: DoiContentType | null;
};

/** What registering does to the kind, naming the type once there is one. */
export function kindNote({ kindTitle, siteTitle, contentType }: KindNoteInput): string {
  const asType = contentType ? `, as ${DOI_CONTENT_TYPE_LABELS[contentType]},` : '';
  return `${kindTitle} doesn't get DOIs yet. Registering turns them on${asType} for every ${kindTitle} on ${siteTitle}.`;
}

type ChosenOptionProps = {
  option: EnableKindOption | undefined;
  authorAnswers: AuthorAnswersControl;
  /** The kind note, under Content type when no select shows it. */
  contentTypeNote?: string;
  resolvesTo: string;
  setupUrl?: string;
};

function ChosenOption({
  option,
  authorAnswers,
  contentTypeNote,
  resolvesTo,
  setupUrl,
}: ChosenOptionProps) {
  if (!option) {
    return (
      <p className="text-sm text-muted-foreground">
        Choose a type to see what Crossref will receive.
      </p>
    );
  }
  if (option.readiness.kind === 'blocked') {
    return <Blockers blockers={describeDoiBlockers(option.readiness.issues)} setupUrl={setupUrl} />;
  }
  return (
    <RegistrationReview
      prefix={option.readiness.prefix}
      summary={option.readiness.summary}
      warnings={option.readiness.warnings}
      resolvesTo={resolvesTo}
      contentTypeNote={contentTypeNote}
      authorAnswers={authorAnswers}
    />
  );
}

type EnableKindFieldsProps = {
  kindTitle: string;
  siteTitle: string;
  options: EnableKindOption[];
  chosen: DoiContentType | null;
  onChoose: (contentType: DoiContentType) => void;
  authorAnswers: AuthorAnswersControl;
  resolvesTo: string;
  /** DOI Registration page, linked from a blocked type's journal setup. */
  setupUrl?: string;
};

/** Register DOI for a kind without DOIs: the type, what Crossref receives, the kind change. */
export function EnableKindFields({
  kindTitle,
  siteTitle,
  options,
  chosen,
  onChoose,
  authorAnswers,
  resolvesTo,
  setupUrl,
}: EnableKindFieldsProps) {
  const selectId = useId();
  const note = kindNote({ kindTitle, siteTitle, contentType: chosen });
  const hasSelect = options.length > 1;
  return (
    <>
      {hasSelect && (
        <div className="space-y-2">
          <label htmlFor={selectId} className="block text-sm font-medium">
            Register {kindTitle} as
          </label>
          <ui.Select
            value={chosen ?? ''}
            onValueChange={(value) => {
              if (isDoiContentType(value)) {
                onChoose(value);
              }
            }}
          >
            <ui.SelectTrigger id={selectId} className="w-full">
              <ui.SelectValue placeholder="Select…" />
            </ui.SelectTrigger>
            <ui.SelectContent>
              {options.map((option) => (
                <ui.SelectItem key={option.contentType} value={option.contentType}>
                  {DOI_CONTENT_TYPE_LABELS[option.contentType]}
                </ui.SelectItem>
              ))}
            </ui.SelectContent>
          </ui.Select>
          <p className="text-sm text-muted-foreground">{note}</p>
        </div>
      )}
      <ChosenOption
        option={options.find((option) => option.contentType === chosen)}
        authorAnswers={authorAnswers}
        contentTypeNote={hasSelect ? undefined : note}
        resolvesTo={resolvesTo}
        setupUrl={setupUrl}
      />
    </>
  );
}
