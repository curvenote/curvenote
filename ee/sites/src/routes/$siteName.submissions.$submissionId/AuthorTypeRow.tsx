import { useState } from 'react';
import {
  cn,
  DOI_AUTHOR_TYPE,
  DOI_AUTHOR_TYPE_LABELS,
  isDoiAuthorType,
  ui,
} from '@curvenote/scms-core';
import type { DoiAuthorType } from '@curvenote/scms-core';
import { needsAnswer } from '../../backend/deposit/authorTypes.js';
import type { NameSplit } from '../../backend/deposit/types.js';
import type { AuthorAnswers, AuthorAnswersControl, SummaryAuthor } from './AuthorTypes.utils.js';

export const SETTLED_BY = { source: 'Source', orcid: 'ORCID', site: 'Saved' } as const;

type Settled = { type: DoiAuthorType; reason: (typeof SETTLED_BY)[keyof typeof SETTLED_BY] };

function settled(author: SummaryAuthor): Settled | null {
  if (needsAnswer(author)) {
    return null;
  }
  return { type: author.type, reason: SETTLED_BY[author.decidedBy] };
}

/** A similar spelling's type is only a hint until someone picks, so nothing shows as picked. */
function shownType(author: SummaryAuthor, answers: AuthorAnswers): DoiAuthorType | null {
  if (author.decidedBy === 'similar') {
    return answers[author.name] ?? null;
  }
  return answers[author.name] ?? author.type;
}

/** Only a person's name is split; an organization goes to Crossref whole. */
export function shownSplit(author: SummaryAuthor, answers: AuthorAnswers): NameSplit | undefined {
  if (shownType(author, answers) !== DOI_AUTHOR_TYPE.PERSON) {
    return undefined;
  }
  return author.nameSplit;
}

const WITH_ARTICLE: Record<DoiAuthorType, string> = {
  PERSON: 'a Person',
  ORGANIZATION: 'an Organization',
};

type AuthorQuestionProps = {
  author: SummaryAuthor;
};

function AuthorQuestion({ author }: AuthorQuestionProps) {
  if (author.decidedBy === 'similar') {
    return (
      <span>
        Last time, “{author.savedAs}” was {WITH_ARTICLE[author.type]}.
      </span>
    );
  }
  return <span>Person or organization?</span>;
}

type SettledTypeProps = Settled & {
  onChange?: () => void;
};

function SettledType({ type, reason, onChange }: SettledTypeProps) {
  return (
    <span className="flex gap-2 items-center shrink-0">
      {DOI_AUTHOR_TYPE_LABELS[type]}
      <ui.Badge variant="secondary">{reason}</ui.Badge>
      {onChange && (
        <ui.Button type="button" variant="link" size="sm" className="p-0 h-auto" onClick={onChange}>
          Change
        </ui.Button>
      )}
    </span>
  );
}

function confirmedOrPicked(next: string, shown: string): string {
  if (next === '') {
    return shown;
  }
  return next;
}

const TOGGLE_ITEM = cn(
  'flex-none px-3 data-[state=on]:bg-primary data-[state=on]:hover:bg-primary! data-[state=on]:text-primary-foreground',
);

type TypeChoiceProps = {
  name: string;
  shown: DoiAuthorType | null;
  onAnswer: AuthorAnswersControl['onAnswer'];
};

function TypeChoice({ name, shown, onAnswer }: TypeChoiceProps) {
  const value = shown ?? '';
  return (
    <ui.ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={value}
      className="shrink-0"
      aria-label={`Register ${name} as`}
      onValueChange={(next) => {
        const type = confirmedOrPicked(next, value);
        if (isDoiAuthorType(type)) {
          onAnswer(name, type);
        }
      }}
    >
      <ui.ToggleGroupItem value="PERSON" className={TOGGLE_ITEM}>
        {DOI_AUTHOR_TYPE_LABELS.PERSON}
      </ui.ToggleGroupItem>
      <ui.ToggleGroupItem value="ORGANIZATION" className={TOGGLE_ITEM}>
        {DOI_AUTHOR_TYPE_LABELS.ORGANIZATION}
      </ui.ToggleGroupItem>
    </ui.ToggleGroup>
  );
}

type AuthorTypeRowProps = AuthorAnswersControl & {
  author: SummaryAuthor;
};

export function AuthorTypeRow({ author, answers, onAnswer }: AuthorTypeRowProps) {
  const [changing, setChanging] = useState(false);
  const answered = Boolean(answers[author.name]);
  const asking = needsAnswer(author) && !answered;
  const fixed = answered || changing ? null : settled(author);
  const split = shownSplit(author, answers);
  return (
    <li
      className={cn(
        'flex gap-3 justify-between items-center px-3 py-2 text-sm',
        asking && 'shadow-[inset_3px_0_0_var(--color-yellow-400)]',
      )}
    >
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="font-medium break-words">{author.name}</span>
        {asking && <AuthorQuestion author={author} />}
        {split && (
          <span className="text-muted-foreground">
            Sent as {split.family}, {split.given}
            <sup aria-hidden>*</sup>
          </span>
        )}
      </div>
      {fixed ? (
        <SettledType
          {...fixed}
          onChange={author.decidedBy === 'site' ? () => setChanging(true) : undefined}
        />
      ) : (
        <TypeChoice name={author.name} shown={shownType(author, answers)} onAnswer={onAnswer} />
      )}
    </li>
  );
}
