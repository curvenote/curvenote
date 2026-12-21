import { useState } from 'react';
import { cn, ui } from '@curvenote/scms-core';
import { needsAnswer } from '../../backend/deposit/authorTypes.js';
import { AuthorTypeRow, SETTLED_BY, shownSplit } from './AuthorTypeRow.js';
import { authorsAwaitingAnswer } from './AuthorTypes.utils.js';
import type { AuthorAnswersControl, SummaryAuthor } from './AuthorTypes.utils.js';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@curvenote/design/accordion';

const FOLD = 'set';

type KeyedAuthor = { key: string; author: SummaryAuthor };

type RowsProps = AuthorAnswersControl & {
  authors: KeyedAuthor[];
  className: string;
};

function Rows({ authors, answers, onAnswer, className }: RowsProps) {
  return (
    <ul className={cn('divide-y', className)}>
      {authors.map(({ key, author }) => (
        <AuthorTypeRow key={key} author={author} answers={answers} onAnswer={onAnswer} />
      ))}
    </ul>
  );
}

function foldLabel(count: number, withQuestions: boolean): string {
  if (withQuestions) {
    if (count === 1) {
      return '1 more author is already set';
    }
    return `${count} more authors are already set`;
  }
  if (count === 1) {
    return '1 author is set';
  }
  return `All ${count} authors are set`;
}

function checkPrompt(count: number): string {
  if (count === 1) {
    return '1 author needs a quick check: is it a person or an organization?';
  }
  return `${count} authors need a quick check: is each one a person or an organization?`;
}

type HowSetProps = {
  authors: KeyedAuthor[];
};

function HowSet({ authors }: HowSetProps) {
  return (
    <span className="flex gap-1.5 ml-auto">
      {Object.entries(SETTLED_BY).map(([by, reason]) => {
        const count = authors.filter(({ author }) => author.decidedBy === by).length;
        if (count === 0) {
          return null;
        }
        return (
          <ui.Badge key={by} variant="secondary">
            {count} {reason}
          </ui.Badge>
        );
      })}
    </span>
  );
}

type SetAuthorsProps = AuthorAnswersControl & {
  authors: KeyedAuthor[];
  withQuestions: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function SetAuthors({ authors, withQuestions, open, onOpenChange, ...control }: SetAuthorsProps) {
  return (
    <Accordion
      type="single"
      collapsible
      value={open ? FOLD : ''}
      onValueChange={(value) => onOpenChange(value === FOLD)}
      className="rounded-md border"
    >
      <AccordionItem value={FOLD}>
        <AccordionTrigger className="px-3 py-2 font-normal hover:no-underline">
          <span>{foldLabel(authors.length, withQuestions)}</span>
          <HowSet authors={authors} />
        </AccordionTrigger>
        <AccordionContent className="pb-0">
          <Rows authors={authors} {...control} className="overflow-y-auto max-h-72 border-t" />
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

type AuthorTypesProps = AuthorAnswersControl & {
  authors: SummaryAuthor[];
};

/** The authors still to decide as rows; the ones already set folded below, in deposit order. */
export function AuthorTypes({ authors, answers, onAnswer }: AuthorTypesProps) {
  const [open, setOpen] = useState(false);
  if (authors.length === 0) {
    return <p className="text-sm text-muted-foreground">None</p>;
  }
  const keyed = authors.map((author, index) => ({ author, key: `${author.name}-${index}` }));
  const questions = keyed.filter(({ author }) => needsAnswer(author));
  const set = keyed.filter(({ author }) => !needsAnswer(author));
  const shown = open ? keyed : questions;
  const awaiting = authorsAwaitingAnswer(authors, answers).length;
  return (
    <div className="space-y-2">
      {awaiting > 0 && <p className="text-sm">{checkPrompt(awaiting)}</p>}
      {questions.length > 0 && (
        <Rows
          authors={questions}
          answers={answers}
          onAnswer={onAnswer}
          className="rounded-md border"
        />
      )}
      {set.length > 0 && (
        <SetAuthors
          authors={set}
          withQuestions={questions.length > 0}
          open={open}
          onOpenChange={setOpen}
          answers={answers}
          onAnswer={onAnswer}
        />
      )}
      {shown.some(({ author }) => shownSplit(author, answers)) && (
        <p className="text-sm text-muted-foreground">
          * Split on the last space. If a split is wrong, set the name parts in the source.
        </p>
      )}
    </div>
  );
}
